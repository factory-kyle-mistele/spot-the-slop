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

import { AnswerResult, BoardView, PlayerView, Source, Verdict } from '../../../src/domain/Protocol.ts';
import { CodeBlock } from '../components/CodeBlock.ts';
import { AppRoute } from '../routes.ts';
import { ProjectBadge } from '../components/ProjectBadge.ts';
import { percentOf } from '../components/Score.ts';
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
  judged: Schema.NullOr(Verdict),
  feedback: Schema.NullOr(Feedback),
  /** Why slop is slop, or what good code does well. */
  why: Schema.NullOr(Schema.String),
  /** Whose code the judged card showed, named with the feedback. */
  source: Schema.NullOr(Source),
  /** Bumped when an answer fails to send, so a card that was swiped away comes back under a new key. */
  attempt: Schema.Int,
  error: Schema.NullOr(Schema.String),
});

export type PlayPageModel = typeof PlayPageModel.Type;

export const PlayPageMessage = UiSchema.TaggedEnum({
  /** `savedName` is the name this browser last joined with, or empty. */
  SucceededLoadPlayer: { playerId: Schema.String, view: PlayerView, savedName: Schema.String },
  FailedLoadPlayer: { reason: Schema.String },
  UpdatedName: { value: Schema.String },
  SubmittedJoinForm: {},
  SucceededJoinGame: { view: PlayerView },
  FailedJoinGame: { reason: Schema.String },
  Judged: { verdict: Verdict },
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
          const savedName = yield* identity.savedName;

          return { playerId, view, savedName };
        }).pipe(
          Effect.tapError((cause) => Effect.logWarning('loading the player failed', cause)),
          Effect.match({
            onSuccess: ({ playerId, view, savedName }) =>
              PlayPageMessage.SucceededLoadPlayer({ playerId, view, savedName }),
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
      const identity = yield* PlayerIdentity;

      // Not remembering the name only costs retyping it next game, so it never fails the join.
      const remember = (name: string) =>
        identity
          .rememberName(name)
          .pipe(Effect.catch((cause) => Effect.logWarning('remembering the name failed', cause)));

      return (request) =>
        api.join(request).pipe(
          Effect.tap(() => remember(request.name)),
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
  args: { playerId: Schema.String, index: Schema.Int, verdict: Verdict },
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

const shortcuts = [
  { key: 'ArrowLeft', message: PlayPageMessage.Judged({ verdict: 'slop' }) },
  { key: 'ArrowRight', message: PlayPageMessage.Judged({ verdict: 'kino' }) },
];

const PlayPageDef = Html.component({
  name: 'PlayPage',
  model: PlayPageModel,
  message: PlayPageMessage,
  restore: false,
});

/** No answers while one is on its way or the flash still covers the card. */
const isLocked = (model: PlayPageModel) => model.judged !== null || model.feedback !== null;

const judge = (verdict: Verdict) =>
  PlayPageDef.update(($) => {
    const { view, playerId } = $.model;

    if (view === null || !Predicate.isTagged(view, 'Playing') || playerId === null || isLocked($.model)) {
      return $.model;
    }

    return $.evolve({ judged: verdict, error: null }).run(SubmitAnswer.make({ playerId, index: view.index, verdict }));
  });

const JoinScreen = PlayPageDef.fragment((h, model: PlayPageModel) =>
  h.main.class('screen join').children(
    h.h1.class('title').children('Spot the Slop'),
    h.p.class('hint').children('Swipe left if the code is slop, right if it is kino.'),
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
  if (model.judged === null) {
    return undefined;
  }

  return model.judged === 'slop' ? 'exit-left' : 'exit-right';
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
        h.span.class('swipe-label kino').attr('aria-hidden', 'true').children('Kino →'),
        CodeBlock(h, code),
        h.span.class('swipe-label slop').attr('aria-hidden', 'true').children('← Slop'),
      ),
    h.div.class('verdicts').children(
      h.button
        .class('verdict slop')
        .disabled(isLocked(model))
        .on('click', PlayPageMessage.Judged({ verdict: 'slop' }))
        .children('← Slop'),
      h.button
        .class('verdict kino')
        .disabled(isLocked(model))
        .on('click', PlayPageMessage.Judged({ verdict: 'kino' }))
        .children('Kino →'),
    ),
  ),
);

type PlayerCode = Parameters<typeof CodeBlock>[1];

const SourceLine = <M>(h: Html.H<M>, source: Source) =>
  Source.match(source, {
    Slop: ({ project }) => ProjectBadge(h, project, 'slop from'),
    Good: ({ project }) => ProjectBadge(h, project, 'kino from'),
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

/** Where the player stands right now, from the live board. */
const liveRank = (model: PlayPageModel) => {
  const standings = model.board?.standings ?? [];

  return Arr.findFirstIndex(standings, (standing) => standing.id === model.playerId).pipe(
    Option.map((index) => ({ rank: index + 1, players: standings.length })),
  );
};

type Playing = typeof PlayerView.cases.Playing.Type;

const PlayingScreen = PlayPageDef.fragment((h, model: PlayPageModel, playing: Playing) => {
  const key = `${playing.gameId}-${playing.index}-${model.attempt}`;

  return h.main.class('screen playing').children(
    h.header
      .class('status')
      .children(
        h.span.class('progress').children(`Card ${playing.index + 1} of ${playing.total}`),
        h.span.class('score').children(`Score ${percentOf(playing.score, playing.total)}%`),
      ),
    SwipeCard(h, model, key, playing.code),
    model.error !== null && h.p.attr('role', 'alert').class('error').children(model.error),
    Option.match(liveRank(model), {
      onNone: () => null,
      onSome: ({ rank, players }) => h.footer.class('live-rank').children(`#${rank} of ${players}`),
    }),
    model.feedback !== null && FeedbackOverlay(h, model.feedback, model),
  );
});

type Finished = typeof PlayerView.cases.Finished.Type;

const FinishedScreen = PlayPageDef.fragment((h, model: PlayPageModel, finished: Finished) => {
  const { rank, players } = Option.getOrElse(liveRank(model), () => ({
    rank: finished.rank,
    players: finished.players,
  }));

  return h.main
    .class('screen finished')
    .children(
      h.h1.class('title').children('Done!'),
      h.p.class('big-score').children(`${percentOf(finished.score, finished.total)}%`),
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
    NotJoined: () => JoinScreen(h, model),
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
    // A browser back after a new game gets the join form with its old name filled in.
    SucceededLoadPlayer: ($, { playerId, view, savedName }) =>
      $.evolve({ playerId, view, error: null, name: (name) => (name === '' ? savedName : name) }),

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

    Judged: ($, { verdict }) => $.combine(judge(verdict)),

    SwipedCard: ($, { event }) => {
      if (!Predicate.isTagged(event, 'Dismissed')) {
        return $.model;
      }

      return $.combine(judge(event.direction === 'left' ? 'slop' : 'kino'));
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
    isPlaying(model) && !isLocked(model) && HtmlSubscription.shortcuts(shortcuts),
  ],

  view: playPageView,
});

const commands = Layer.mergeAll(LoadPlayer.layer, JoinGame.layer, SubmitAnswer.layer).pipe(
  Layer.provide([GameApi.layer, PlayerIdentity.layer]),
);

export const PlayPage = PlayPageNoDeps.pipe(Component.provide([commands, BoardFeed.layer]));
