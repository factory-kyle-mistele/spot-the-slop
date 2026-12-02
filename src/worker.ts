import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import { HttpServerRequest } from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Str from 'effect/String';

import GameRoom from './game-room.ts';

export default Cloudflare.Worker(
  'Api',
  { main: import.meta.url },
  Effect.gen(function* () {
    const rooms = yield* GameRoom;

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;

        if (Str.startsWith('/ws')(request.url)) {
          return yield* rooms.getByName('main').fetch(request);
        }

        return HttpServerResponse.text('spot the slop');
      }),
    };
  }),
);
