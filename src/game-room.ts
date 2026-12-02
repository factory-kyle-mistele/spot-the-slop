import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Random from 'effect/Random';
import * as Schema from 'effect/Schema';

import { addPlayer, boardView, dealCards, GameState, newGame, playerView, recordAnswer } from './domain/Game.ts';
import {
  BoardViewJson,
  type AnswerRequest,
  type AnswerResult,
  type BoardView,
  type JoinRequest,
  type Mode,
  type PlayerRequest,
  type StartRequest,
} from './domain/Protocol.ts';

const gameKey = 'game';

/** One game. It owns the game state, scores every answer and pushes the board to every open WebSocket. */
export default class GameRoom extends Cloudflare.DurableObject<GameRoom>()(
  'GameRoom',
  Effect.succeed(
    Effect.gen(function* () {
      const state = yield* Cloudflare.DurableObjectState;

      const freshGame = Effect.fn('game_room.fresh_game')(function* (mode: Mode) {
        const now = yield* Clock.currentTimeMillis;
        const salt = yield* Random.nextIntBetween(0, 1_000_000);

        return newGame({ gameId: `${now.toString(36)}-${salt.toString(36)}`, mode, now });
      });

      // Encoding a GameState the room built itself cannot fail; a failure here is a bug.
      const saveGame = (game: GameState) =>
        Schema.encodeEffect(GameState)(game).pipe(
          Effect.orDie,
          Effect.flatMap((encoded) => state.storage.put(gameKey, encoded)),
        );

      const startGame = Effect.fn('game_room.start_game')(function* (mode: Mode) {
        const game = yield* freshGame(mode);

        yield* saveGame(game);

        return game;
      });

      const loadGame = Effect.gen(function* () {
        const stored = yield* state.storage.get(gameKey);

        if (stored === undefined) {
          return yield* startGame('swipe');
        }

        return yield* Schema.decodeUnknownEffect(GameState)(stored).pipe(
          Effect.catchTag('SchemaError', (cause) =>
            Effect.logError('stored game is unreadable; starting a new one', cause).pipe(
              Effect.andThen(startGame('swipe')),
            ),
          ),
        );
      }).pipe(Effect.withSpan('game_room.load_game'));

      const encodeBoard = (game: GameState) => Schema.encodeEffect(BoardViewJson)(boardView(game)).pipe(Effect.orDie);

      const broadcast = Effect.fn('game_room.broadcast')(function* (game: GameState) {
        const message = yield* encodeBoard(game);
        const sockets = yield* state.getWebSockets();

        yield* Effect.forEach(sockets, (socket) => socket.send(message), { concurrency: 16, discard: true });
      });

      return {
        fetch: Effect.gen(function* () {
          const game = yield* loadGame;
          const [response, socket] = yield* Cloudflare.upgrade();

          const board = yield* encodeBoard(game);

          yield* socket.send(board);

          return response;
        }).pipe(Effect.withSpan('game_room.connect')),

        join: Effect.fn('game_room.join')(function* (request: JoinRequest) {
          const game = yield* loadGame;
          const cards = yield* dealCards(game.mode);
          const now = yield* Clock.currentTimeMillis;
          const joined = addPlayer(game, { playerId: request.playerId, name: request.name, cards, now });

          if (joined !== game) {
            yield* saveGame(joined);
            yield* broadcast(joined);
          }

          return playerView(joined, request.playerId);
        }),

        player: Effect.fn('game_room.player')(function* (request: PlayerRequest) {
          const game = yield* loadGame;

          return playerView(game, request.playerId);
        }),

        answer: Effect.fn('game_room.answer')(function* (request: AnswerRequest) {
          const game = yield* loadGame;
          const now = yield* Clock.currentTimeMillis;
          const roll = yield* Random.next;

          const answered = recordAnswer(game, {
            playerId: request.playerId,
            index: request.index,
            choice: request.choice,
            now,
            roll,
          });

          if (Option.isNone(answered)) {
            const result: AnswerResult = {
              outcome: 'ignored',
              view: playerView(game, request.playerId),
              why: null,
              project: null,
            };

            return result;
          }

          yield* saveGame(answered.value.game);
          yield* broadcast(answered.value.game);

          const result: AnswerResult = {
            outcome: answered.value.correct ? 'correct' : 'wrong',
            view: playerView(answered.value.game, request.playerId),
            why: Option.getOrNull(answered.value.why),
            project: Option.getOrNull(answered.value.project),
          };

          return result;
        }),

        start: Effect.fn('game_room.start')(function* (request: StartRequest) {
          const game = yield* startGame(request.mode);

          yield* broadcast(game);

          return boardView(game);
        }),

        // Players and the leaderboard learn about the new game from its board, then reconnect to the new room.
        end: Effect.fn('game_room.end')(function* (next: BoardView) {
          const message = yield* Schema.encodeEffect(BoardViewJson)(next).pipe(Effect.orDie);
          const sockets = yield* state.getWebSockets();

          yield* Effect.forEach(
            sockets,
            (socket) => socket.send(message).pipe(Effect.andThen(socket.close(4000, 'A new game started'))),
            { concurrency: 16, discard: true },
          );
          yield* state.storage.deleteAll();
        }),
      };
    }),
  ),
) {}
