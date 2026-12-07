import { Locator, Scene } from '@effect/ui/testing';
import { assert, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { percentOf } from '../web/src/components/Score.ts';
import { LeaderboardMessage, LeaderboardPageNoDeps } from '../web/src/pages/LeaderboardPage.ts';

describe('percentOf', () => {
  it('rounds to a whole percent of the cards dealt', () => {
    assert.deepStrictEqual([percentOf(23, 27), percentOf(1, 27), percentOf(27, 27), percentOf(0, 0)], [85, 4, 100, 0]);
  });
});

describe('LeaderboardPage view', () => {
  it.effect('says it is connecting until the first board, then shows each score as a percent of the cards dealt', () =>
    Effect.gen(function* () {
      const scene = yield* Scene.make(LeaderboardPageNoDeps, { joinUrl: 'https://example.com/' });

      scene
        .expect(Locator.text('Connecting…'))
        .toExist()
        .expect(Locator.text('Waiting for players…'))
        .toBeAbsent()
        .expect(Locator.className('player-count'))
        .toBeAbsent()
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
        .expect(Locator.text('Connecting…'))
        .toBeAbsent()
        .expect(Locator.className('player-count'))
        .toHaveText('2 players')
        .expect(Locator.text('85%', { exact: true }))
        .toExist()
        .expect(Locator.text('11%', { exact: true }))
        .toExist()
        .expect(Locator.text('60%', { exact: true }))
        .toBeAbsent()
        .expect(Locator.text('/27'))
        .toBeAbsent();
    }),
  );
});
