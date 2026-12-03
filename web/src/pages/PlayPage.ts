import { Command, Subscription, UiSchema } from '@effect/ui';
import { Component } from '@effect/ui';
import { Mount } from '@effect/ui';
import { Swipe } from '@effect/ui-kit';
import { Html, HtmlSubscription } from '@effect/ui/html';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import {
  AnswerResult,
  BoardView,
  CardView,
  Choice,
  PlayerView,
  Source,
  type Mode,
  type Side,
  type Verdict,
} from '../../../src/domain/Protocol.ts';
import { CodeBlock } from '../components/CodeBlock.ts';
import { AppRoute } from '../routes.ts';
import { ProjectBadge } from '../components/ProjectBadge.ts';
import { BoardFeed } from '../services/BoardFeed.ts';
import { GameApi } from '../services/GameApi.ts';
import { PlayerIdentity } from '../services/PlayerIdentity.ts';

const Feedback = Schema.Literals(['correct', 'wrong']);

export const PlayPageModel = Schema.Struct({
  playerId: Schema.NullOr(Schema.String),
  view: Schema.NullOr(PlayerView),
  board: Schema.NullOr(BoardView),
  name: Schema.String,
  joining: Schema.Boolean,
  /** The answer on its way to the server, so a second tap or swipe can't answer the same card twice. */
  judged: Schema.NullOr(Choice),
  feedback: Schema.NullOr(Feedback),
  /** Why the code was slop, when the judged card showed slop. */
  why: Schema.NullOr(Schema.String),
  /** Whose code the judged card showed, named with the feedback. */
  source: Schema.NullOr(Source),
  /** Bumped when an answer fails to send, so a card that was swiped away comes back under a new key. */
  attempt: Schema.Int,
  error: Schema.NullOr(Schema.String),
});

export type PlayPageModel = typeof PlayPageModel.Type;

export const PlayPageMessage = UiSchema.TaggedEnum({
  SucceededLoadPlayer: { playerId: Schema.String, view: PlayerView },
  FailedLoadPlayer: { reason: Schema.String },
  UpdatedName: { value: Schema.String },
  SubmittedJoinForm: {},
  SucceededJoinGame: { view: PlayerView },
  FailedJoinGame: { reason: Schema.String },
  Judged: { choice: Choice },
  SwipedCard: { event: Swipe.Event },
  SucceededSubmitAnswer: { result: AnswerResult },
  FailedSubmitAnswer: { reason: Schema.String },
  ElapsedFeedback: {},
  ReceivedBoard: { board: BoardView },
});

export type PlayPageMessage = typeof PlayPageMessage.Type;

const unreachable = "Couldn't reach the game. Check your connection and try again.";

export class LoadPlayer extends Command.Service<LoadPlayer>()('play/LoadPlayer', { success: PlayPageMessage }) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const identity = yield* PlayerIdentity;
      const api = yield* GameApi;

      return () =>
        Effect.gen(function* () {
          const playerId = yield* identity.playerId;
          const view = yield* api.player({ playerId });

          return { playerId, view };
        }).pipe(
          Effect.tapError((cause) => Effect.logWarning('loading the player failed', cause)),
          Effect.match({
            onSuccess: ({ playerId, view }) => PlayPageMessage.SucceededLoadPlayer({ playerId, view }),
            onFailure: () => PlayPageMessage.FailedLoadPlayer({ reason: unreachable }),
          }),
        );
    }),
  );
}

export class JoinGame extends Command.Service<JoinGame>()('play/JoinGame', {
  args: { playerId: Schema.String, name: Schema.String },
  success: PlayPageMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* GameApi;

      return (request) =>
        api.join(request).pipe(
          Effect.tapError((cause) => Effect.logWarning('joining failed', cause)),
          Effect.match({
            onSuccess: (view) => PlayPageMessage.SucceededJoinGame({ view }),
            onFailure: () => PlayPageMessage.FailedJoinGame({ reason: unreachable }),
          }),
        );
    }),
  );
}

export class SubmitAnswer extends Command.Service<SubmitAnswer>()('play/SubmitAnswer', {
  args: { playerId: Schema.String, index: Schema.Int, choice: Choice },
  success: PlayPageMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* GameApi;

      return (request) =>
        api.answer(request).pipe(
          Effect.tapError((cause) => Effect.logWarning('sending an answer failed', cause)),
          Effect.match({
            onSuccess: (result) => PlayPageMessage.SucceededSubmitAnswer({ result }),
            onFailure: () => PlayPageMessage.FailedSubmitAnswer({ reason: unreachable }),
          }),
        );
    }),
  );
}

const boardUpdates = Stream.unwrap(
  Effect.gen(function* () {
    const feed = yield* BoardFeed;

    return feed.boards;
  }),
).pipe(Stream.map((board) => PlayPageMessage.ReceivedBoard({ board })));

const verdict = (value: Verdict) => Choice.cases.Verdict.make({ verdict: value });

const kept = (side: Side) => Choice.cases.Kept.make({ side });

const shortcutsFor = (mode: Mode) =>
  mode === 'swipe'
    ? [
        { key: 'ArrowLeft', message: PlayPageMessage.Judged({ choice: verdict('slop') }) },
        { key: 'ArrowRight', message: PlayPageMessage.Judged({ choice: verdict('keep') }) },
      ]
    : [
        { key: 'ArrowLeft', message: PlayPageMessage.Judged({ choice: kept(0) }) },
        { key: '1', message: PlayPageMessage.Judged({ choice: kept(0) }) },
        { key: 'ArrowRight', message: PlayPageMessage.Judged({ choice: kept(1) }) },
        { key: '2', message: PlayPageMessage.Judged({ choice: kept(1) }) },
      ];

const PlayPageDef = Html.component({
  name: 'PlayPage',
  model: PlayPageModel,
  message: PlayPageMessage,
  restore: false,
});

/** No answers while one is on its way or the flash still covers the card. */
const isLocked = (model: PlayPageModel) => model.judged !== null || model.feedback !== null;

const judge = (choice: Choice) =>
  PlayPageDef.update(($) => {
    const { view, playerId } = $.model;

    if (view === null || !Predicate.isTagged(view, 'Playing') || playerId === null || isLocked($.model)) {
      return $.model;
    }

    return $.evolve({ judged: choice, error: null }).run(SubmitAnswer.make({ playerId, index: view.index, choice }));
  });

const ModeHint = <M>(h: Html.H<M>, mode: Mode) =>
  h.p
    .class('hint')
    .children(
      mode === 'swipe'
        ? 'Swipe left if the code is slop, right if you would keep it.'
        : 'Two versions of the same code. Tap the one you would keep.',
    );

const JoinScreen = PlayPageDef.fragment((h, model: PlayPageModel, mode: Mode) =>
  h.main.class('screen join').children(
    h.h1.class('title').children('Spot the Slop'),
    ModeHint(h, mode),
    h.form
      .class('join-form')
      .attr('aria-label', 'Join the game')
      .on('submit', PlayPageMessage.SubmittedJoinForm())
      .children(
        h.input
          .attrs({
            'aria-label': 'Your name',
            placeholder: 'Your name',
            maxlength: '24',
            autocomplete: 'nickname',
          })
          .class('name-input')
          .value(model.name)
          .disabled(model.joining)
          .on('input', ({ value }) => PlayPageMessage.UpdatedName({ value })),
        h.button
          .attr('type', 'submit')
          .class('primary')
          .disabled(model.joining || Str.trim(model.name) === '')
          .children(model.joining ? 'Joining…' : 'Play'),
      ),
    model.error !== null && h.p.attr('role', 'alert').class('error').children(model.error),
  ),
);

const exitClass = (model: PlayPageModel) => {
  const judged = model.judged;

  if (judged === null || !Predicate.isTagged(judged, 'Verdict')) {
    return undefined;
  }

  return judged.verdict === 'slop' ? 'exit-left' : 'exit-right';
};

const SwipeCard = PlayPageDef.fragment((h, model: PlayPageModel, key: string, code: PlayerCode) =>
  h.div.class('swipe-area').children(
    h.div
      .key(key)
      .class('card swipe-card', exitClass(model))
      .attr('data-testid', 'swipe-card')
      .onMount(
        Swipe.TrackSwipe({ directions: isLocked(model) ? [] : ['left', 'right'], distance: 80 }).pipe(
          Mount.map((event) => PlayPageMessage.SwipedCard({ event })),
        ),
      )
      .children(
        h.span.class('swipe-label keep').attr('aria-hidden', 'true').children('Keep →'),
        CodeBlock(h, code),
        h.span.class('swipe-label slop').attr('aria-hidden', 'true').children('← Slop'),
      ),
    h.div.class('verdicts').children(
      h.button
        .class('verdict slop')
        .disabled(isLocked(model))
        .on('click', PlayPageMessage.Judged({ choice: verdict('slop') }))
        .children('← Slop'),
      h.button
        .class('verdict keep')
        .disabled(isLocked(model))
        .on('click', PlayPageMessage.Judged({ choice: verdict('keep') }))
        .children('Keep →'),
    ),
  ),
);

type PlayerCode = Parameters<typeof CodeBlock>[1];

const isKept = (model: PlayPageModel, side: Side) =>
  model.judged !== null && Predicate.isTagged(model.judged, 'Kept') && model.judged.side === side;

const PickCards = PlayPageDef.fragment(
  (h, model: PlayPageModel, key: string, options: readonly [PlayerCode, PlayerCode]) =>
    h.div
      .key(key)
      .class('pick-area')
      .children(
        Arr.map([0, 1] as const, (side) =>
          h.button
            .class('card pick-card', isKept(model, side) && 'picked')
            .attr('aria-label', side === 0 ? 'Keep version A' : 'Keep version B')
            .disabled(isLocked(model))
            .on('click', PlayPageMessage.Judged({ choice: kept(side) }))
            .children(h.span.class('pick-label').children(side === 0 ? 'A' : 'B'), CodeBlock(h, options[side])),
        ),
      ),
);

const SourceLine = <M>(h: Html.H<M>, source: Source) =>
  Source.match(source, {
    Slop: ({ project }) => ProjectBadge(h, project, 'slop from'),
    Good: ({ project }) => ProjectBadge(h, project, 'from'),
    SlopAndRewrite: ({ project }) =>
      h.span
        .class('sources')
        .children(
          ProjectBadge(h, project, 'slop from'),
          h.span.class('project rewrite').children('The other one is our idiomatic rewrite'),
        ),
  });

const FeedbackOverlay = <M>(h: Html.H<M>, feedback: typeof Feedback.Type, { why, source }: PlayPageModel) =>
  h.div
    .class('feedback', feedback, why !== null && 'has-why')
    .attr('role', 'status')
    .children(
      h.span.class('feedback-mark').children(feedback === 'correct' ? '✓' : '✗'),
      h.span.class('feedback-text').children(feedback === 'correct' ? 'Correct' : 'Wrong'),
      why !== null && h.span.class('feedback-why').children(why),
      source !== null && SourceLine(h, source),
    );

type Playing = typeof PlayerView.cases.Playing.Type;

const PlayingScreen = PlayPageDef.fragment((h, model: PlayPageModel, playing: Playing) => {
  const key = `${playing.gameId}-${playing.index}-${model.attempt}`;

  return h.main.class('screen playing', `mode-${playing.mode}`).children(
    h.header
      .class('status')
      .children(
        h.span.class('progress').children(`${playing.index + 1} / ${playing.total}`),
        h.span.class('score').children(`Score ${playing.score}`),
      ),
    CardView.match(playing.card, {
      SwipeView: ({ code }) => SwipeCard(h, model, key, code),
      PickView: ({ options }) => PickCards(h, model, key, options),
    }),
    model.error !== null && h.p.attr('role', 'alert').class('error').children(model.error),
    model.feedback !== null && FeedbackOverlay(h, model.feedback, model),
  );
});

type Finished = typeof PlayerView.cases.Finished.Type;

const liveRank = (model: PlayPageModel, finished: Finished) => {
  const standings = model.board?.standings ?? [];

  return Option.match(
    Arr.findFirstIndex(standings, (standing) => standing.id === model.playerId),
    {
      onNone: () => ({ rank: finished.rank, players: finished.players }),
      onSome: (index) => ({ rank: index + 1, players: standings.length }),
    },
  );
};

const FinishedScreen = PlayPageDef.fragment((h, model: PlayPageModel, finished: Finished) => {
  const { rank, players } = liveRank(model, finished);

  return h.main
    .class('screen finished')
    .children(
      h.h1.class('title').children('Done!'),
      h.p.class('big-score').children(`${finished.score} / ${finished.total}`),
      h.p.class('rank').children(`#${rank} of ${players}`),
      h.p
        .class('hint')
        .children(h.a.attr('href', AppRoute.Leaderboard.href()).class('link').children('Watch the leaderboard')),
    );
});

const playPageView = PlayPageDef.view((h, model) => {
  const view = model.view;

  if (view === null) {
    return h.main
      .class('screen loading')
      .children(
        model.error === null ? h.p('Loading…') : h.p.attr('role', 'alert').class('error').children(model.error),
      );
  }

  return PlayerView.match(view, {
    NotJoined: ({ mode }) => JoinScreen(h, model, mode),
    Playing: (playing) => PlayingScreen(h, model, playing),
    // The last answer gets its reveal too; the done screen waits until it fades.
    Finished: (finished) =>
      model.feedback === null
        ? FinishedScreen(h, model, finished)
        : h.main.class('screen playing').children(FeedbackOverlay(h, model.feedback, model)),
  });
});

const isPlaying = (model: PlayPageModel) => model.view !== null && Predicate.isTagged(model.view, 'Playing');

export const PlayPageNoDeps = PlayPageDef.make({
  init: ($) =>
    $.set({
      playerId: null,
      view: null,
      board: null,
      name: '',
      joining: false,
      judged: null,
      feedback: null,
      why: null,
      source: null,
      attempt: 0,
      error: null,
    }).run(LoadPlayer.make()),

  update: {
    SucceededLoadPlayer: ($, { playerId, view }) => $.evolve({ playerId, view, error: null }),

    FailedLoadPlayer: ($, { reason }) => $.evolve({ error: reason }),

    UpdatedName: ($, { value }) => $.evolve({ name: value }),

    SubmittedJoinForm: ($) => {
      const name = Str.trim($.model.name);
      const playerId = $.model.playerId;

      if ($.model.joining || name === '' || playerId === null) {
        return $.model;
      }

      return $.evolve({ joining: true, error: null }).run(JoinGame.make({ playerId, name }));
    },

    SucceededJoinGame: ($, { view }) => $.evolve({ view, joining: false }),

    FailedJoinGame: ($, { reason }) => $.evolve({ joining: false, error: reason }),

    Judged: ($, { choice }) => $.combine(judge(choice)),

    SwipedCard: ($, { event }) => {
      if (!Predicate.isTagged(event, 'Dismissed')) {
        return $.model;
      }

      return $.combine(judge(verdict(event.direction === 'left' ? 'slop' : 'keep')));
    },

    SucceededSubmitAnswer: ($, { result }) =>
      result.outcome === 'ignored'
        ? $.evolve({ view: result.view, judged: null })
        : // The next card goes up under the flash, so it is there when the flash fades.
          $.evolve({
            feedback: result.outcome,
            why: result.why,
            source: result.source,
            view: result.view,
            judged: null,
          }),

    FailedSubmitAnswer: ($, { reason }) => $.evolve({ judged: null, attempt: (attempt) => attempt + 1, error: reason }),

    ElapsedFeedback: ($) => $.evolve({ feedback: null, why: null }),

    ReceivedBoard: ($, { board }) => {
      const view = $.model.view;

      // A new game started: whatever this player had belongs to the old one, so ask the server where they stand now.
      if (view !== null && view.gameId !== board.gameId) {
        return $.evolve({ board, judged: null, feedback: null, why: null, joining: false }).run(LoadPlayer.make());
      }

      return $.evolve({ board });
    },
  },

  subscriptions: ({ model }) => [
    Subscription.make('board', boardUpdates),
    model.feedback !== null &&
      // A line to read needs longer on screen than a bare check mark.
      Subscription.make('feedback', [model.attempt, model.why !== null], ([, hasWhy]) =>
        Stream.fromEffect(
          Effect.sleep(hasWhy ? '2500 millis' : '900 millis').pipe(Effect.as(PlayPageMessage.ElapsedFeedback())),
        ),
      ),
    isPlaying(model) &&
      !isLocked(model) &&
      model.view !== null &&
      HtmlSubscription.shortcuts(shortcutsFor(model.view.mode)),
  ],

  view: playPageView,
});

const commands = Layer.mergeAll(LoadPlayer.layer, JoinGame.layer, SubmitAnswer.layer).pipe(
  Layer.provide([GameApi.layer, PlayerIdentity.layer]),
);

export const PlayPage = PlayPageNoDeps.pipe(Component.provide([commands, BoardFeed.layer]));
