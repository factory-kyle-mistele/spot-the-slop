import { Swipe } from '@effect/ui-kit';
import { Locator, Scene, Story } from '@effect/ui/testing';
import { assert, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { PlayerView, Source } from '../src/domain/Protocol.ts';
import { JoinGame, LoadPlayer, PlayPageMessage, PlayPageNoDeps, SubmitAnswer } from '../web/src/pages/PlayPage.ts';

const notJoined = PlayerView.cases.NotJoined.make({ gameId: 'g1' });

const playing = (index: number) =>
  PlayerView.cases.Playing.make({
    gameId: 'g1',
    name: 'Ada',
    index,
    total: 20,
    score: 0,
    code: [],
  });

const [, cancelledSwipe, dismissedSwipe] = Swipe.Event.members;

const cancelled = cancelledSwipe.make({});

const swipedLeft = dismissedSwipe.make({ direction: 'left' });

const board = (gameId: string) => ({ gameId, standings: [] });

/** A story of a player who has joined and sees their first card. */
const joined = Effect.gen(function* () {
  const story = yield* Story.make(PlayPageNoDeps, {});

  story
    .expectExact(LoadPlayer)
    .resolve(LoadPlayer, PlayPageMessage.SucceededLoadPlayer({ playerId: 'p1', view: playing(0), savedName: '' }));

  return story;
});

describe('PlayPage', () => {
  it.effect('joins with the trimmed name', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(PlayPageNoDeps, {});

      story
        .expectExact(LoadPlayer)
        .resolve(LoadPlayer, PlayPageMessage.SucceededLoadPlayer({ playerId: 'p1', view: notJoined, savedName: '' }))
        .send(PlayPageMessage.UpdatedName({ value: '  Ada ' }))
        .send(PlayPageMessage.SubmittedJoinForm())
        .expectExact(JoinGame);

      assert.deepStrictEqual(story.pending[0]?.command.args, { playerId: 'p1', name: 'Ada' });

      story.resolve(JoinGame, PlayPageMessage.SucceededJoinGame({ view: playing(0) }));

      assert.deepStrictEqual(story.model.view, playing(0));
    }),
  );

  it.effect('sends one answer per card, however many times it is judged', () =>
    Effect.gen(function* () {
      const story = yield* joined;

      story
        .send(PlayPageMessage.Judged({ verdict: 'slop' }))
        .expectExact(SubmitAnswer)
        .keepPending(SubmitAnswer)
        .send(PlayPageMessage.Judged({ verdict: 'slop' }));

      assert.strictEqual(story.pending.length, 1);
      assert.deepStrictEqual(story.pending[0]?.command.args, { playerId: 'p1', index: 0, verdict: 'slop' });

      story.resolve(
        SubmitAnswer,
        PlayPageMessage.SucceededSubmitAnswer({
          result: {
            outcome: 'correct',
            view: playing(1),
            why: null,
            source: Source.cases.Slop.make({ project: 'alchemy' }),
          },
        }),
      );
    }),
  );

  it.effect('shows the next card under the flash and takes no answer until the flash ends', () =>
    Effect.gen(function* () {
      const story = yield* joined;

      story.send(PlayPageMessage.Judged({ verdict: 'slop' })).resolve(
        SubmitAnswer,
        PlayPageMessage.SucceededSubmitAnswer({
          result: {
            outcome: 'wrong',
            view: playing(1),
            why: 'Retries forever, with no cap.',
            source: Source.cases.Slop.make({ project: 'alchemy' }),
          },
        }),
      );

      assert.strictEqual(story.model.feedback, 'wrong');
      assert.strictEqual(story.model.why, 'Retries forever, with no cap.');
      assert.deepStrictEqual(story.model.view, playing(1));
      assert.include(story.subscriptions, 'feedback:0,true');

      story.send(PlayPageMessage.Judged({ verdict: 'slop' })).expectNone();
      story.send(PlayPageMessage.ElapsedFeedback());

      assert.strictEqual(story.model.feedback, null);
      assert.strictEqual(story.model.why, null);

      story.send(PlayPageMessage.Judged({ verdict: 'slop' })).expectExact(SubmitAnswer);

      assert.deepStrictEqual(story.pending[0]?.command.args, { playerId: 'p1', index: 1, verdict: 'slop' });

      story.resolve(
        SubmitAnswer,
        PlayPageMessage.SucceededSubmitAnswer({
          result: {
            outcome: 'correct',
            view: playing(2),
            why: null,
            source: Source.cases.Slop.make({ project: 'alchemy' }),
          },
        }),
      );
      story.send(PlayPageMessage.ElapsedFeedback());
    }),
  );

  it.effect('answers slop on a swipe to the left and nothing on a cancelled swipe', () =>
    Effect.gen(function* () {
      const story = yield* joined;

      story.send(PlayPageMessage.SwipedCard({ event: cancelled })).expectNone();
      story.send(PlayPageMessage.SwipedCard({ event: swipedLeft })).expectExact(SubmitAnswer);

      assert.deepStrictEqual(story.pending[0]?.command.args, { playerId: 'p1', index: 0, verdict: 'slop' });

      story.resolve(
        SubmitAnswer,
        PlayPageMessage.SucceededSubmitAnswer({
          result: {
            outcome: 'correct',
            view: playing(1),
            why: null,
            source: Source.cases.Slop.make({ project: 'alchemy' }),
          },
        }),
      );
    }),
  );

  it.effect('asks a new browser for a name, with nothing filled in', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(PlayPageNoDeps, {});

      story
        .expectExact(LoadPlayer)
        .resolve(LoadPlayer, PlayPageMessage.SucceededLoadPlayer({ playerId: 'p1', view: notJoined, savedName: '' }));

      assert.strictEqual(story.model.view?._tag, 'NotJoined');
      assert.strictEqual(story.model.name, '');
    }),
  );

  it.effect('asks the server again when a new game starts, and fills in the old name', () =>
    Effect.gen(function* () {
      const story = yield* joined;

      story.send(PlayPageMessage.ReceivedBoard({ board: board('g1') })).expectNone();
      story
        .send(PlayPageMessage.ReceivedBoard({ board: board('g2') }))
        .expectExact(LoadPlayer)
        .resolve(
          LoadPlayer,
          PlayPageMessage.SucceededLoadPlayer({
            playerId: 'p1',
            view: PlayerView.cases.NotJoined.make({ gameId: 'g2' }),
            savedName: 'Ada',
          }),
        );

      assert.strictEqual(story.model.view?._tag, 'NotJoined');
      assert.strictEqual(story.model.name, 'Ada');
    }),
  );
});

describe('PlayPage view', () => {
  it.effect('reveals the last answer before the done screen', () =>
    Effect.gen(function* () {
      const lastCard = PlayerView.cases.Playing.make({
        gameId: 'g1',
        name: 'Ada',
        index: 0,
        total: 1,
        score: 0,
        code: [],
      });

      const finished = PlayerView.cases.Finished.make({
        gameId: 'g1',
        name: 'Ada',
        score: 0,
        total: 1,
        rank: 1,
        players: 1,
      });

      const scene = yield* Scene.make(PlayPageNoDeps, {});

      scene
        .expectExact(LoadPlayer)
        .resolve(LoadPlayer, PlayPageMessage.SucceededLoadPlayer({ playerId: 'p1', view: lastCard, savedName: '' }))
        .expectMount(Swipe.TrackSwipe({ directions: ['left', 'right'], distance: 80 }))
        .click(Locator.and(Locator.tag('button'), Locator.text('← Slop', { exact: true })))
        .expectExact(SubmitAnswer)
        .resolve(
          SubmitAnswer,
          PlayPageMessage.SucceededSubmitAnswer({
            result: {
              outcome: 'wrong',
              view: finished,
              why: 'Casts twice to dodge the types.',
              source: Source.cases.Slop.make({ project: 'alchemy' }),
            },
          }),
        )
        .expect(Locator.text('Wrong'))
        .toExist()
        .expect(Locator.text('Done!'))
        .toBeAbsent()
        .subscription('feedback:0,true', PlayPageMessage.ElapsedFeedback())
        .expect(Locator.text('Wrong'))
        .toBeAbsent()
        .expect(Locator.text('Done!'))
        .toExist()
        .expect(Locator.className('big-score'))
        .toHaveText('0%')
        .expect(Locator.text('0/1'))
        .toBeAbsent();
    }),
  );

  it.effect('shows the score as a percent of the cards dealt, and the live rank, while playing', () =>
    Effect.gen(function* () {
      const scene = yield* Scene.make(PlayPageNoDeps, {});

      scene
        .expectExact(LoadPlayer)
        .resolve(LoadPlayer, PlayPageMessage.SucceededLoadPlayer({ playerId: 'p1', view: playing(0), savedName: '' }))
        .expectMount(Swipe.TrackSwipe({ directions: ['left', 'right'], distance: 80 }))
        .expect(Locator.className('progress'))
        .toHaveText('Card 1 of 20')
        .expect(Locator.className('score'))
        .toHaveText('Score 0%')
        .expect(Locator.className('live-rank'))
        .toBeAbsent()
        .subscription(
          'board',
          PlayPageMessage.ReceivedBoard({
            board: {
              gameId: 'g1',
              standings: [
                { id: 'p2', name: 'Bob', score: 3, answered: 3, total: 20 },
                { id: 'p1', name: 'Ada', score: 1, answered: 1, total: 20 },
                { id: 'p3', name: 'Cy', score: 0, answered: 1, total: 20 },
              ],
            },
          }),
        )
        .expect(Locator.className('live-rank'))
        .toHaveText('#2 of 3');
    }),
  );
});
