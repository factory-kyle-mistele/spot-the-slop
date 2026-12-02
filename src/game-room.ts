import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';

export default class GameRoom extends Cloudflare.DurableObject<GameRoom>()(
  'GameRoom',
  Effect.succeed(
    Effect.succeed({
      fetch: Cloudflare.upgrade().pipe(Effect.map(([response]) => response)),
    }),
  ),
) {}
