import { assert, describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Record from 'effect/Record';

import { highlightedSnippets } from '../src/domain/HighlightedSnippets.ts';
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
import { snippets } from '../src/domain/Snippets.ts';

const slopCard = Card.cases.SwipeCard.make({ snippetId: 'the-pyramid', variant: 'slop' });

const fixedCard = Card.cases.SwipeCard.make({ snippetId: 'the-pyramid', variant: 'fixed' });

const pyramidWhy = Arr.findFirst(snippets, (snippet) => snippet.id === 'the-pyramid').pipe(
  Option.map((snippet) => snippet.why),
);

const pickCard = Card.cases.PickCard.make({ snippetId: 'the-pyramid', slopSide: 1 });

const slop = Choice.cases.Verdict.make({ verdict: 'slop' });

const keep = Choice.cases.Verdict.make({ verdict: 'keep' });

const swipeGame = newGame({ gameId: 'game-1', mode: 'swipe', now: 0 });

const withPlayer = (game: GameState, playerId: string, now: number) =>
  addPlayer(game, { playerId, name: playerId, cards: [slopCard, fixedCard], now });

const summary = (view: PlayerView) =>
  PlayerView.match(view, {
    NotJoined: () => ['NotJoined'],
    Playing: ({ index, total, card }) => ['Playing', index, total, card._tag],
    Finished: ({ score, rank, players }) => ['Finished', score, rank, players],
  });

const answer = (game: GameState, playerId: string, index: number, choice: Choice, now: number) =>
  recordAnswer(game, { playerId, index, choice, now, roll: 0 });

describe('dealCards', () => {
  it.effect('deals every snippet once in swipe mode, as its slop or its fix', () =>
    Effect.gen(function* () {
      const cards = yield* dealCards('swipe');

      assert.strictEqual(cards.length, snippets.length);
      assert.isTrue(Arr.every(cards, Card.guards.SwipeCard));

      const dealt = Arr.sort(
        Arr.map(cards, (card) => card.snippetId),
        Order.String,
      );

      assert.deepStrictEqual(
        dealt,
        Arr.sort(
          Arr.map(snippets, (snippet) => snippet.id),
          Order.String,
        ),
      );
    }),
  );

  it.effect('deals both slop and fixed swipe cards across games', () =>
    Effect.gen(function* () {
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards('swipe'), { concurrency: 1 });

      const variants = new Set(
        Arr.flatMap(decks, (deck) =>
          Arr.flatMap(deck, (card) => Card.match(card, { SwipeCard: ({ variant }) => [variant], PickCard: () => [] })),
        ),
      );

      assert.deepStrictEqual(variants, new Set(['slop', 'fixed']));
    }),
  );

  it.effect('never shows a one- or two-line fix on its own in swipe mode', () =>
    Effect.gen(function* () {
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards('swipe'), { concurrency: 1 });

      const shortFixesShown = Arr.flatMap(decks, (deck) =>
        Arr.filter(
          deck,
          (card) =>
            Card.guards.SwipeCard(card) &&
            card.variant === 'fixed' &&
            highlightedSnippets[card.snippetId].fixed.length < 3,
        ),
      );

      assert.deepStrictEqual(shortFixesShown, []);
    }),
  );

  it.effect('deals one pair per snippet in pick mode', () =>
    Effect.gen(function* () {
      const cards = yield* dealCards('pick');

      assert.strictEqual(cards.length, snippets.length);
      assert.isTrue(Arr.every(cards, Card.guards.PickCard));
      assert.deepStrictEqual(new Set(Arr.map(cards, (card) => card.snippetId)).size, snippets.length);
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

  it('explains every slop card, right or wrong, and a fixed card only when called slop', () => {
    const game = addPlayer(swipeGame, {
      playerId: 'ada',
      name: 'Ada',
      cards: [slopCard, fixedCard, slopCard, fixedCard],
      now: 1,
    });

    const calledSlop = answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow);
    const keptFixed = answer(calledSlop.game, 'ada', 1, keep, 3).pipe(Option.getOrThrow);
    const keptSlop = answer(keptFixed.game, 'ada', 2, keep, 4).pipe(Option.getOrThrow);
    const calledFixedSlop = answer(keptSlop.game, 'ada', 3, slop, 5).pipe(Option.getOrThrow);

    assert.deepStrictEqual(calledSlop.why, pyramidWhy);
    assert.deepStrictEqual(keptFixed.why, Option.none());
    assert.isFalse(keptSlop.correct);
    assert.deepStrictEqual(keptSlop.why, pyramidWhy);
    assert.isFalse(calledFixedSlop.correct);
    assert.deepStrictEqual(calledFixedSlop.why, Option.some(notSlopLines[0]));
  });

  it('credits real slop to its project and never credits our rewrite', () => {
    const game = addPlayer(swipeGame, { playerId: 'ada', name: 'Ada', cards: [slopCard, fixedCard], now: 1 });

    const onSlop = answer(game, 'ada', 0, slop, 2).pipe(Option.getOrThrow);
    const onRewrite = answer(onSlop.game, 'ada', 1, keep, 3).pipe(Option.getOrThrow);

    assert.deepStrictEqual(onSlop.source, Option.some(Source.cases.SlopFrom.make({ project: 't3code' })));
    assert.deepStrictEqual(onRewrite.source, Option.some(Source.cases.Rewrite.make({})));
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
  it('matches Snippets.ts (run `pnpm snippets` after editing it)', () => {
    for (const snippet of snippets) {
      const highlighted = highlightedSnippets[snippet.id];

      const text = (lines: typeof highlighted.slop) =>
        Arr.join(
          Arr.map(lines, (line) =>
            Arr.join(
              Arr.map(line, (token) => token.content),
              '',
            ),
          ),
          '\n',
        );

      assert.strictEqual(text(highlighted.slop), snippet.slop);
      assert.strictEqual(text(highlighted.fixed), snippet.fixed);
    }

    assert.deepStrictEqual(
      Record.keys(highlightedSnippets),
      Arr.map(snippets, (snippet) => snippet.id),
    );
  });
});
