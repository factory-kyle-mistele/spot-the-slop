import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import { HttpServerRequest } from 'effect/http/HttpServerRequest';
import * as ServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import {
  AnswerRequest,
  AnswerResult,
  BoardView,
  JoinRequest,
  PlayerRequest,
  PlayerView,
  StartRequest,
} from './domain/Protocol.ts';
import { locationHint, RequestWithOrigin } from './domain/Location.ts';
import GameRoom from './game-room.ts';
import Lobby from './lobby.ts';

// The site and the API are separate Workers, so browsers need CORS. The game holds nothing private.
const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  // Effect's HTTP client adds trace headers such as traceparent, so allow any header.
  'access-control-allow-headers': '*',
};

const respond =
  <A>(schema: Schema.Codec<A, unknown>) =>
  (value: A) =>
    HttpServerResponse.schemaJson(schema)(value).pipe(Effect.map(HttpServerResponse.setHeaders(corsHeaders)));

const notFound = HttpServerResponse.text('Not found', { status: 404, headers: corsHeaders });

export default Cloudflare.Worker(
  'Api',
  { main: import.meta.url },
  Effect.gen(function* () {
    const rooms = yield* GameRoom;
    const lobbies = yield* Lobby;

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const raw = yield* Cloudflare.Request;

        // A hint only counts when Cloudflare first creates an object, so it places new games near whoever starts them.
        const near = Schema.decodeUnknownOption(RequestWithOrigin)(raw).pipe(
          Option.flatMap(({ cf }) => locationHint(cf)),
          Option.match({ onNone: () => ({}), onSome: (hint) => ({ locationHint: hint }) }),
        );

        const lobby = lobbies.getByName('lobby', near);
        const currentRoom = lobby.currentRoom().pipe(Effect.map((name) => rooms.getByName(name)));

        // The old room hands its players the new board, then drops them and wipes its storage.
        const startNewGame = Effect.fn('api.start_new_game')(function* (body: StartRequest) {
          const { previous, room } = yield* lobby.nextRoom();
          const board = yield* rooms.getByName(room, near).start(body);

          if (previous !== null) {
            yield* rooms.getByName(previous).end(board);
          }

          return board;
        });

        const route = ServerRequest.toURL(request).pipe(
          Option.map((url) => `${request.method} ${url.pathname}`),
          Option.getOrElse(() => ''),
        );

        switch (route) {
          case 'GET /ws':
            return yield* currentRoom.pipe(Effect.flatMap((room) => room.fetch(request)));
          case 'POST /api/join':
            return yield* ServerRequest.schemaBodyJson(JoinRequest).pipe(
              Effect.flatMap((body) => currentRoom.pipe(Effect.flatMap((room) => room.join(body)))),
              Effect.flatMap(respond(PlayerView)),
            );
          case 'POST /api/player':
            return yield* ServerRequest.schemaBodyJson(PlayerRequest).pipe(
              Effect.flatMap((body) => currentRoom.pipe(Effect.flatMap((room) => room.player(body)))),
              Effect.flatMap(respond(PlayerView)),
            );
          case 'POST /api/answer':
            return yield* ServerRequest.schemaBodyJson(AnswerRequest).pipe(
              Effect.flatMap((body) => currentRoom.pipe(Effect.flatMap((room) => room.answer(body)))),
              Effect.flatMap(respond(AnswerResult)),
            );
          case 'POST /api/start':
            return yield* ServerRequest.schemaBodyJson(StartRequest).pipe(
              Effect.flatMap((body) => startNewGame(body)),
              Effect.flatMap(respond(BoardView)),
            );
          default:
            return request.method === 'OPTIONS'
              ? HttpServerResponse.empty({ status: 204, headers: corsHeaders })
              : notFound;
        }
      }).pipe(
        Effect.catchTag('SchemaError', (cause) =>
          Effect.logWarning('rejected a malformed request', cause).pipe(
            Effect.as(HttpServerResponse.text('Bad request', { status: 400, headers: corsHeaders })),
          ),
        ),
        Effect.catch((cause) =>
          Effect.logError('request failed', cause).pipe(
            Effect.as(HttpServerResponse.text('Server error', { status: 500, headers: corsHeaders })),
          ),
        ),
      ),
    };
  }),
);
