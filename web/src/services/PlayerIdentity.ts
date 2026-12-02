import * as Context from 'effect/Context';
import * as SecureRandom from 'effect/crypto/SecureRandom';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';

const playerIdKey = 'spot-the-slop/player-id';

/** This browser's player id, made once and kept in storage so a refresh resumes the game. */
export class PlayerIdentity extends Context.Service<PlayerIdentity>()('spot-the-slop/web/src/services/PlayerIdentity', {
  make: Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore;
    const random = yield* SecureRandom.SecureRandom;

    const playerId = Effect.gen(function* () {
      const stored = yield* store.get(playerIdKey);

      if (stored !== undefined) {
        return stored;
      }

      const fresh = yield* random.uuidV4();

      yield* store.set(playerIdKey, fresh);

      return fresh;
    }).pipe(Effect.withSpan('player_identity.player_id'));

    return { playerId };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
