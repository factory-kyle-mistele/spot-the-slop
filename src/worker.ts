import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import { HttpServerRequest } from 'effect/http/HttpServerRequest';
import * as ServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';

import {
  AnswerRequest,
  AnswerResult,
  BoardView,
  JoinRequest,
  PlayerRequest,
  PlayerView,
  StartRequest,
} from './domain/Protocol.ts';
import GameRoom from './game-room.ts';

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

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const room = rooms.getByName('main');

        const route = ServerRequest.toURL(request).pipe(
          Option.map((url) => `${request.method} ${url.pathname}`),
          Option.getOrElse(() => ''),
        );

        switch (route) {
          case 'GET /ws':
            return yield* room.fetch(request);
          case 'POST /api/join':
            return yield* ServerRequest.schemaBodyJson(JoinRequest).pipe(
              Effect.flatMap((body) => room.join(body)),
              Effect.flatMap(respond(PlayerView)),
            );
          case 'POST /api/player':
            return yield* ServerRequest.schemaBodyJson(PlayerRequest).pipe(
              Effect.flatMap((body) => room.player(body)),
              Effect.flatMap(respond(PlayerView)),
            );
          case 'POST /api/answer':
            return yield* ServerRequest.schemaBodyJson(AnswerRequest).pipe(
              Effect.flatMap((body) => room.answer(body)),
              Effect.flatMap(respond(AnswerResult)),
            );
          case 'POST /api/start':
            return yield* ServerRequest.schemaBodyJson(StartRequest).pipe(
              Effect.flatMap((body) => room.start(body)),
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
