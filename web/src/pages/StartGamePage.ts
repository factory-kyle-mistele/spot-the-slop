import { Command, Component, Subscription, UiSchema } from '@effect/ui';
import { Html } from '@effect/ui/html';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { BoardView, Mode } from '../../../src/domain/Protocol.ts';
import { AppRoute } from '../routes.ts';
import { BoardFeed } from '../services/BoardFeed.ts';
import { GameApi } from '../services/GameApi.ts';

export const StartGameMessage = UiSchema.TaggedEnum({
  ClickedMode: { mode: Mode },
  ClickedStart: {},
  SucceededStartGame: { board: BoardView },
  FailedStartGame: { reason: Schema.String },
  ReceivedBoard: { board: BoardView },
});

export class StartGame extends Command.Service<StartGame>()('start/StartGame', {
  args: { mode: Mode },
  success: StartGameMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* GameApi;

      return (request) =>
        api.start(request).pipe(
          Effect.tapError((cause) => Effect.logWarning('starting a game failed', cause)),
          Effect.match({
            onSuccess: (board) => StartGameMessage.SucceededStartGame({ board }),
            onFailure: () => StartGameMessage.FailedStartGame({ reason: "Couldn't reach the game." }),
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
).pipe(Stream.map((board) => StartGameMessage.ReceivedBoard({ board })));

const modes: ReadonlyArray<{ readonly mode: Mode; readonly label: string; readonly description: string }> = [
  { mode: 'swipe', label: 'Swipe', description: 'One snippet at a time. Swipe left for slop, right to keep.' },
  { mode: 'pick', label: 'Pick', description: 'Both versions side by side. Tap the one to keep.' },
];

export const StartGamePage = Html.component({
  name: 'StartGamePage',
  model: Schema.Struct({
    mode: Mode,
    starting: Schema.Boolean,
    board: Schema.NullOr(BoardView),
    notice: Schema.NullOr(Schema.String),
  }),
  message: StartGameMessage,
  restore: false,
})
  .make({
    init: () => ({ mode: 'swipe' as const, starting: false, board: null, notice: null }),

    update: {
      ClickedMode: ($, { mode }) => $.evolve({ mode }),

      ClickedStart: ($) =>
        $.model.starting
          ? $.model
          : $.evolve({ starting: true, notice: null }).run(StartGame.make({ mode: $.model.mode })),

      SucceededStartGame: ($, { board }) =>
        $.evolve({ starting: false, board, notice: `Started a new ${board.mode} game.` }),

      FailedStartGame: ($, { reason }) => $.evolve({ starting: false, notice: reason }),

      ReceivedBoard: ($, { board }) => $.evolve({ board }),
    },

    subscriptions: () => [Subscription.make('board', boardUpdates)],

    view: (h, model) =>
      h.main.class('screen start').children(
        h.h1.class('title').children('Start a game'),
        model.board !== null &&
          h.p
            .class('current')
            .children(
              `Current game: ${model.board.mode}, ${model.board.standings.length} ${model.board.standings.length === 1 ? 'player' : 'players'}`,
            ),
        h.div
          .class('modes')
          .attr('role', 'radiogroup')
          .attr('aria-label', 'Mode')
          .children(
            Arr.map(modes, ({ mode, label, description }) =>
              h.button
                .class('mode', model.mode === mode && 'selected')
                .attrs({ role: 'radio', 'aria-checked': model.mode === mode ? 'true' : 'false' })
                .on('click', StartGameMessage.ClickedMode({ mode }))
                .children(h.strong(label), h.span(description)),
            ),
          ),
        h.button
          .class('primary')
          .disabled(model.starting)
          .on('click', StartGameMessage.ClickedStart())
          .children(model.starting ? 'Starting…' : 'Start new game'),
        h.p.class('hint').children('Starting a new game clears every player and score.'),
        model.notice !== null && h.p.attr('role', 'status').class('notice').children(model.notice),
        h.a.attr('href', AppRoute.Leaderboard.href()).class('link').children('Open the leaderboard'),
      ),
  })
  .pipe(Component.provide([StartGame.layer.pipe(Layer.provide(GameApi.layer)), BoardFeed.layer]));
