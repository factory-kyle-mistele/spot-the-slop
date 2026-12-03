import { assert, describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';

import type { CodeLines } from '../src/domain/Code.ts';
import { highlightedGood, highlightedSnippets } from '../src/domain/HighlightedSnippets.ts';
import {
  addPlayer,
  boardView,
  Card,
  dealCards,
  newGame,
  notSlopLines,
  playerView,
  ranking,
  recordAnswer,
  type GameState,
} from '../src/domain/Game.ts';
import { CardView, Choice, PlayerView, Source } from '../src/domain/Protocol.ts';
import { goodSnippets, snippets } from '../src/domain/Snippets.ts';

const slopCard = Card.cases.SlopCard.make({ snippetId: 'the-pyramid' });

const goodCard = Card.cases.GoodCard.make({ goodId: 'good-not-found-is-fine-anything-else-isn-t' });

const goodWhy = Arr.findFirst(
  goodSnippets,
  (snippet) => snippet.id === 'good-not-found-is-fine-anything-else-isn-t',
).pipe(Option.map((snippet) => snippet.why));

const snippetProject = (id: string) =>
  Arr.findFirst(snippets, (snippet) => snippet.id === id).pipe(
    Option.map((snippet) => snippet.project),
    Option.getOrNull,
  );

const goodProject = (id: string) =>
  Arr.findFirst(goodSnippets, (snippet) => snippet.id === id).pipe(
    Option.map((snippet) => snippet.project),
    Option.getOrNull,
  );

const pyramidWhy = Arr.findFirst(snippets, (snippet) => snippet.id === 'the-pyramid').pipe(
  Option.map((snippet) => snippet.why),
);

const pickCard = Card.cases.PickCard.make({ snippetId: 'the-pyramid', slopSide: 1 });

const slop = Choice.cases.Verdict.make({ verdict: 'slop' });

const keep = Choice.cases.Verdict.make({ verdict: 'keep' });

const swipeGame = newGame({ gameId: 'game-1', mode: 'swipe', now: 0 });

const withPlayer = (game: GameState, playerId: string, now: number) =>
  addPlayer(game, { playerId, name: playerId, cards: [slopCard, goodCard], now });

const summary = (view: PlayerView) =>
  PlayerView.match(view, {
    NotJoined: () => ['NotJoined'],
    Playing: ({ index, total, card }) => ['Playing', index, total, card._tag],
    Finished: ({ score, rank, players }) => ['Finished', score, rank, players],
  });

const answer = (game: GameState, playerId: string, index: number, choice: Choice, now: number) =>
  recordAnswer(game, { playerId, index, choice, now, roll: 0 });

describe('dealCards', () => {
  it.effect('deals each project about half real slop and half real good code, never our rewrite', () =>
    Effect.gen(function* () {
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards('swipe'), { concurrency: 1 });

      for (const deck of decks) {
        assert.strictEqual(deck.length, snippets.length);

        for (const project of new Set(Arr.map(snippets, (snippet) => snippet.project))) {
          const slopShown = Arr.filter(deck, (card) =>
            Card.match(card, {
              SlopCard: ({ snippetId }) => snippetProject(snippetId) === project,
              GoodCard: () => false,
              PickCard: () => false,
            }),
          ).length;

          const goodShown = Arr.filter(deck, (card) =>
            Card.match(card, {
              SlopCard: () => false,
              GoodCard: ({ goodId }) => goodProject(goodId) === project,
              PickCard: () => false,
            }),
          ).length;

          assert.isAtLeast(slopShown, 1, `${project} has no slop card`);
          assert.isAtLeast(goodShown, 1, `${project} has no good card`);
          assert.isAtMost(Math.abs(slopShown - goodShown), 1, `${project} is lopsided`);
        }
      }
    }),
  );

  it.effect('deals one pair per snippet in pick mode', () =>
    Effect.gen(function* () {
      const cards = yield* dealCards('pick');

      assert.strictEqual(cards.length, snippets.length);
      assert.isTrue(Arr.every(cards, Card.guards.PickCard));
      assert.deepStrictEqual(
        new Set(Arr.flatMap(cards, (card) => (Card.guards.PickCard(card) ? [card.snippetId] : []))).size,
        snippets.length,
      );
    }),
  );
});

describe('addPlayer', () => {
  it('keeps the progress of a player who joins again', () => {
    const answered = answer(withPlayer(swipeGame, 'ada', 1), 'ada', 0, slop, 2).pipe(Option.getOrThrow).game;
    const rejoined = addPlayer(answered, { playerId: 'ada', name: 'Ada again', cards: [], now: 3 });

    assert.deepStrictEqual(rejoined, answered);
  });
});

describe('recordAnswer', () => {
  it('scores a swipe verdict against the card', () => {
    const game = withPlayer(swipeGame, 'ada', 1);
    const first = answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow);
    const second = answer(first.game, 'ada', 1, slop, 3).pipe(Option.getOrThrow);

    assert.isTrue(first.correct);
    assert.isFalse(second.correct);
    assert.deepStrictEqual(boardView(second.game).standings[0], {
      id: 'ada',
      name: 'ada',
      score: 1,
      answered: 2,
      total: 2,
    });
  });

  it('scores a pick by the side the player kept', () => {
    const game = addPlayer(newGame({ gameId: 'game-2', mode: 'pick', now: 0 }), {
      playerId: 'ada',
      name: 'Ada',
      cards: [pickCard, pickCard],
      now: 1,
    });

    const keptFix = answer(game, 'ada', 0, Choice.cases.Kept.make({ side: 0 }), 2).pipe(Option.getOrThrow);
    const keptSlop = answer(keptFix.game, 'ada', 1, Choice.cases.Kept.make({ side: 1 }), 3).pipe(Option.getOrThrow);

    assert.isTrue(keptFix.correct);
    assert.isFalse(keptSlop.correct);
  });

  it('explains every slop card, and says what good code does well, after a "not slop" line when called slop', () => {
    const game = addPlayer(swipeGame, {
      playerId: 'ada',
      name: 'Ada',
      cards: [slopCard, goodCard, slopCard, goodCard],
      now: 1,
    });

    const calledSlop = answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow);
    const keptGood = answer(calledSlop.game, 'ada', 1, keep, 3).pipe(Option.getOrThrow);
    const keptSlop = answer(keptGood.game, 'ada', 2, keep, 4).pipe(Option.getOrThrow);
    const calledGoodSlop = answer(keptSlop.game, 'ada', 3, slop, 5).pipe(Option.getOrThrow);

    assert.deepStrictEqual(calledSlop.why, pyramidWhy);
    assert.isTrue(keptGood.correct);
    assert.deepStrictEqual(keptGood.why, goodWhy);
    assert.isFalse(keptSlop.correct);
    assert.deepStrictEqual(keptSlop.why, pyramidWhy);
    assert.isFalse(calledGoodSlop.correct);
    assert.deepStrictEqual(
      calledGoodSlop.why,
      Option.map(goodWhy, (why) => `${notSlopLines[0]} ${why}`),
    );
  });

  it('credits real slop and real good code to their project, and marks a pick pair as slop beside our rewrite', () => {
    const game = addPlayer(swipeGame, { playerId: 'ada', name: 'Ada', cards: [slopCard, goodCard], now: 1 });

    const pickGame = addPlayer(newGame({ gameId: 'game-4', mode: 'pick', now: 0 }), {
      playerId: 'ada',
      name: 'Ada',
      cards: [pickCard],
      now: 1,
    });

    const onSlop = answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow);
    const onGood = answer(onSlop.game, 'ada', 1, keep, 3).pipe(Option.getOrThrow);
    const onPick = answer(pickGame, 'ada', 0, Choice.cases.Kept.make({ side: 0 }), 2).pipe(Option.getOrThrow);

    assert.deepStrictEqual(onSlop.source, Option.some(Source.cases.Slop.make({ project: 't3code' })));
    assert.deepStrictEqual(onGood.source, Option.some(Source.cases.Good.make({ project: 't3code' })));
    assert.deepStrictEqual(onPick.source, Option.some(Source.cases.SlopAndRewrite.make({ project: 't3code' })));
  });

  it('explains every pick, right or wrong', () => {
    const game = addPlayer(newGame({ gameId: 'game-3', mode: 'pick', now: 0 }), {
      playerId: 'ada',
      name: 'Ada',
      cards: [pickCard, pickCard],
      now: 1,
    });

    const keptFix = answer(game, 'ada', 0, Choice.cases.Kept.make({ side: 0 }), 2).pipe(Option.getOrThrow);
    const keptSlop = answer(keptFix.game, 'ada', 1, Choice.cases.Kept.make({ side: 1 }), 3).pipe(Option.getOrThrow);

    assert.deepStrictEqual(
      keptFix.why,
      Option.some('Ternaries inside flatMap inside ternaries: callback hell rebuilt in Effect.'),
    );
    assert.deepStrictEqual(
      keptSlop.why,
      Option.some('Ternaries inside flatMap inside ternaries: callback hell rebuilt in Effect.'),
    );
  });

  it('ignores a repeated answer to the same card', () => {
    const game = answer(withPlayer(swipeGame, 'ada', 1), 'ada', 0, slop, 2).pipe(Option.getOrThrow).game;

    assert.isTrue(Option.isNone(answer(game, 'ada', 0, keep, 3)));
  });

  it('ignores an unknown player, a finished deck and a choice from the other mode', () => {
    const game = withPlayer(swipeGame, 'ada', 1);

    const done = answer(answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow).game, 'ada', 1, keep, 3).pipe(
      Option.getOrThrow,
    ).game;

    assert.isTrue(Option.isNone(answer(game, 'bob', 0, slop, 2)));
    assert.isTrue(Option.isNone(answer(done, 'ada', 2, slop, 4)));
    assert.isTrue(Option.isNone(answer(game, 'ada', 0, Choice.cases.Kept.make({ side: 0 }), 2)));
  });
});

describe('ranking', () => {
  it('ranks by score, then by who reached that score first', () => {
    const joined = withPlayer(withPlayer(withPlayer(swipeGame, 'ada', 1), 'bob', 2), 'cy', 3);
    const bobScores = answer(joined, 'bob', 0, slop, 10).pipe(Option.getOrThrow).game;
    const adaScores = answer(bobScores, 'ada', 0, slop, 20).pipe(Option.getOrThrow).game;

    assert.deepStrictEqual(
      Arr.map(ranking(adaScores), (player) => player.id),
      ['bob', 'ada', 'cy'],
    );
  });
});

describe('playerView', () => {
  it('walks a player from not joined, through the deck, to a finished rank', () => {
    const notJoined = playerView(swipeGame, 'ada');
    const game = withPlayer(withPlayer(swipeGame, 'bob', 1), 'ada', 2);
    const playing = playerView(game, 'ada');

    const done = answer(answer(game, 'ada', 0, slop, 3).pipe(Option.getOrThrow).game, 'ada', 1, keep, 4).pipe(
      Option.getOrThrow,
    ).game;

    const finished = playerView(done, 'ada');

    assert.isTrue(PlayerView.guards.NotJoined(notJoined));
    assert.deepStrictEqual(summary(playing), ['Playing', 0, 2, 'SwipeView']);
    assert.deepStrictEqual(summary(finished), ['Finished', 2, 1, 2]);
  });

  it('shows a pick card with the slop on the side the deck chose', () => {
    const game = addPlayer(newGame({ gameId: 'game-2', mode: 'pick', now: 0 }), {
      playerId: 'ada',
      name: 'Ada',
      cards: [pickCard],
      now: 1,
    });

    const view = playerView(game, 'ada');
    const { slop: slopCode, fixed: fixedCode } = highlightedSnippets['the-pyramid'];

    const options = PlayerView.match(view, {
      Playing: ({ card }) => CardView.match(card, { PickView: ({ options }) => options, SwipeView: () => [] }),
      NotJoined: () => [],
      Finished: () => [],
    });

    assert.deepStrictEqual(options, [fixedCode, slopCode]);
  });
});

describe('highlightedSnippets', () => {
  const text = (lines: CodeLines) =>
    Arr.join(
      Arr.map(lines, (line) =>
        Arr.join(
          Arr.map(line, (token) => token.content),
          '',
        ),
      ),
      '\n',
    );

  it('matches Snippets.ts (run `pnpm snippets` after editing it)', () => {
    for (const snippet of snippets) {
      assert.strictEqual(text(highlightedSnippets[snippet.id].slop), snippet.slop);
      assert.strictEqual(text(highlightedSnippets[snippet.id].fixed), snippet.fixed);
    }

    for (const snippet of goodSnippets) {
      assert.strictEqual(text(highlightedGood[snippet.id]), snippet.code);
    }

    assert.deepStrictEqual(
      Record.keys(highlightedSnippets),
      Arr.map(snippets, (snippet) => snippet.id),
    );
    assert.deepStrictEqual(
      Record.keys(highlightedGood),
      Arr.map(goodSnippets, (snippet) => snippet.id),
    );
  });
});
