import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Random from 'effect/Random';

const roomKey = 'room';

/** Knows which GameRoom holds the current game. Each new game gets a fresh room, created near whoever started it. */
export default class Lobby extends Cloudflare.DurableObject<Lobby>()(
  'Lobby',
  Effect.succeed(
    Effect.gen(function* () {
      const state = yield* Cloudflare.DurableObjectState;

      const openRoom = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const salt = yield* Random.nextIntBetween(0, 1_000_000);
        const room = `game-${now.toString(36)}-${salt.toString(36)}`;

        yield* state.storage.put(roomKey, room);

        return room;
      });

      const storedRoom = state.storage.get<string>(roomKey);

      return {
        currentRoom: Effect.fn('lobby.current_room')(function* () {
          const room = yield* storedRoom;

          return room ?? (yield* openRoom);
        }),

        nextRoom: Effect.fn('lobby.next_room')(function* () {
          const previous = yield* storedRoom;
          const room = yield* openRoom;

          return { previous: previous ?? null, room };
        }),
      };
    }),
  ),
) {}
