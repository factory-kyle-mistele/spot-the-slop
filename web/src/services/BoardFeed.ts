import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';
import * as Socket from 'effect/socket/Socket';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import { BoardViewJson } from '../../../src/domain/Protocol.ts';
import { ApiUrl } from './ApiUrl.ts';

const decodeBoard = Schema.decodeUnknownEffect(BoardViewJson);

/** The live board: the Worker sends it on connect and after every change. */
export class BoardFeed extends Context.Service<BoardFeed>()('spot-the-slop/web/src/services/BoardFeed', {
  make: Effect.gen(function* () {
    const apiUrl = yield* ApiUrl;
    const url = `${Str.replace(/^http/, 'ws')(apiUrl)}/ws`;
    const constructor = yield* Socket.WebSocketConstructor;

    const connect = Stream.unwrap(
      Effect.gen(function* () {
        const socket = yield* Socket.makeWebSocket(url);
        const reader = yield* socket.reader;

        return Stream.fromEffect(reader.pull).pipe(Stream.forever, Stream.flattenIterable);
      }),
    ).pipe(
      Stream.mapEffect((frame) => decodeBoard(frame)),
      // Each game lives in its own room. The old room sends the new game's board, then this connection ends so the feed reconnects to the new room.
      Stream.zipWithPrevious,
      Stream.takeUntil(([previous, board]) => Option.exists(previous, (last) => last.gameId !== board.gameId)),
      Stream.map(([, board]) => board),
      Stream.provideService(Socket.WebSocketConstructor, constructor),
    );

    // A phone that sleeps or changes network drops the socket, so it reconnects for as long as the page is open.
    const boards = connect.pipe(
      Stream.retry(Schedule.min([Schedule.exponential('500 millis'), Schedule.spaced('5 seconds')])),
      Stream.forever,
      Stream.orDie,
    );

    return { boards };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
