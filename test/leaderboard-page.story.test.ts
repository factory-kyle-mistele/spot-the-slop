import { Locator, Scene } from '@effect/ui/testing';
import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { LeaderboardMessage, LeaderboardPageNoDeps } from '../web/src/pages/LeaderboardPage.ts';

describe('LeaderboardPage view', () => {
  it.effect('shows each score out of the cards dealt, not the cards answered', () =>
    Effect.gen(function* () {
      const scene = yield* Scene.make(LeaderboardPageNoDeps, { joinUrl: 'https://example.com/' });

      scene
        .subscription(
          'board',
          LeaderboardMessage.ReceivedBoard({
            board: {
              gameId: 'g1',
              standings: [
                { id: 'p1', name: 'Ada', score: 23, answered: 27, total: 27 },
                { id: 'p2', name: 'Bob', score: 3, answered: 5, total: 27 },
              ],
            },
          }),
        )
        .expect(Locator.text('23/27', { exact: true }))
        .toExist()
        .expect(Locator.text('3/27', { exact: true }))
        .toExist()
        .expect(Locator.text('3/5', { exact: true }))
        .toBeAbsent();
    }),
  );
});
