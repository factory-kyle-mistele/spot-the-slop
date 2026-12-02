import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import {
  AnswerRequest,
  AnswerResult,
  BoardView,
  JoinRequest,
  PlayerRequest,
  PlayerView,
  StartRequest,
} from '../../../src/domain/Protocol.ts';
import { ApiUrl } from './ApiUrl.ts';

export class GameApiError extends Schema.TaggedError<GameApiError, { readonly brand: unique symbol }>()(
  'GameApiError',
  {
    operation: Schema.String,
    cause: Schema.Unknown,
  },
) {}

/** The game's HTTP API. */
export class GameApi extends Context.Service<GameApi>()('spot-the-slop/web/src/services/GameApi', {
  make: Effect.gen(function* () {
    const baseUrl = yield* ApiUrl;

    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.filterStatusOk,
      HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
    );

    const post =
      <Req, Res>(operation: string, request: Schema.Codec<Req, unknown>, response: Schema.Codec<Res, unknown>) =>
      (body: Req): Effect.Effect<Res, GameApiError> =>
        HttpClientRequest.post(`/api/${operation}`).pipe(
          HttpClientRequest.schemaBodyJson(request)(body),
          Effect.flatMap(client.execute),
          Effect.flatMap((res) => res.json),
          Effect.flatMap(Schema.decodeUnknownEffect(response)),
          Effect.mapError((cause) => GameApiError.make({ operation, cause })),
          Effect.withSpan(`game_api.${operation}`),
        );

    return {
      player: post('player', PlayerRequest, PlayerView),
      join: post('join', JoinRequest, PlayerView),
      answer: post('answer', AnswerRequest, AnswerResult),
      start: post('start', StartRequest, BoardView),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
