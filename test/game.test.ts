import { assert, describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';

import type { CodeLines } from '../src/domain/Code.ts';
import {
  addPlayer,
  boardView,
  Card,
  dealCards,
  deckGood,
  deckSlop,
  GameState,
  newGame,
  notSlopLines,
  playerView,
  ranking,
  recordAnswer,
} from '../src/domain/Game.ts';
import { highlightedGood, highlightedSlop } from '../src/domain/HighlightedSnippets.ts';
import { PlayerView, Source, type Project, type Verdict } from '../src/domain/Protocol.ts';
import { goodSnippets, slopSnippets } from '../src/domain/Snippets.ts';

const slopCard = Card.cases.SlopCard.make({ slopId: 'the-pyramid' });

const goodCard = Card.cases.GoodCard.make({ goodId: 'good-not-found-is-fine-anything-else-isn-t' });

const whyOf = (id: string) =>
  Arr.findFirst([...slopSnippets, ...goodSnippets], (snippet) => snippet.id === id).pipe(
    Option.map((snippet) => snippet.why),
    Option.getOrThrow,
  );

const game0 = newGame('game-1', 0);

const withPlayer = (game: GameState, playerId: string, now: number) =>
  addPlayer(game, { playerId, name: playerId, cards: [slopCard, goodCard], now });

const answer = (game: GameState, playerId: string, index: number, verdict: Verdict, now: number) =>
  recordAnswer(game, { playerId, index, verdict, now, roll: 0 }).pipe(Option.getOrThrow);

const summary = (view: PlayerView) =>
  PlayerView.match(view, {
    NotJoined: () => ['NotJoined'],
    Playing: ({ index, total }) => ['Playing', index, total],
    Finished: ({ score, rank, players }) => ['Finished', score, rank, players],
  });

interface CardInfo {
  readonly side: 'slop' | 'good';
  readonly project: Project;
}

const projectOfCard = (card: Card): CardInfo =>
  Card.match(card, {
    SlopCard: ({ slopId }): CardInfo => ({
      side: 'slop',
      project: Arr.findFirst(slopSnippets, (snippet) => snippet.id === slopId).pipe(Option.getOrThrow).project,
    }),
    GoodCard: ({ goodId }): CardInfo => ({
      side: 'good',
      project: Arr.findFirst(goodSnippets, (snippet) => snippet.id === goodId).pipe(Option.getOrThrow).project,
    }),
  });

const cardId = (card: Card) =>
  Card.match(card, {
    SlopCard: ({ slopId }) => slopId,
    GoodCard: ({ goodId }) => goodId,
  });

describe('dealCards', () => {
  it.effect('deals every player the same 20 cards, once each, from all 8 projects', () =>
    Effect.gen(function* () {
      const expected = Arr.sort([...deckSlop, ...deckGood], Order.String);
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards, { concurrency: 1 });

      for (const deck of decks) {
        const ids = Arr.map(deck, cardId);

        assert.strictEqual(deck.length, 20);
        assert.strictEqual(new Set(ids).size, 20);
        assert.deepStrictEqual(Arr.sort(ids, Order.String), expected);
        assert.deepStrictEqual(
          new Set(Arr.map(deck, (card) => projectOfCard(card).project)),
          new Set<Project>(['alchemy', 'executor', 'opencode', 't3code', 'distilled', 'humanlayer', 'warp', 'arnaldi']),
        );
      }

      assert.strictEqual(Arr.filter(decks[0] ?? [], Predicate.isTagged('SlopCard')).length, 11);
    }),
  );

  it.effect('shuffles the deck into a different order per player', () =>
    Effect.gen(function* () {
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards, { concurrency: 1 });
      const orders = new Set(Arr.map(decks, (deck) => Arr.join(Arr.map(deck, cardId), ',')));

      assert.isAbove(orders.size, 1);
    }),
  );

  it('names only cards that exist', () => {
    const known = new Set(Arr.map([...slopSnippets, ...goodSnippets], (snippet) => snippet.id));

    for (const id of [...deckSlop, ...deckGood]) {
      assert.isTrue(known.has(id), `${id} is not a snippet`);
    }
  });
});

describe('a game dealt before the 20-card deck', () => {
  it.effect('keeps its stored 27 cards, scores out of 27 and keeps playing', () =>
    Effect.gen(function* () {
      const oldCards = Arr.map(slopSnippets, (snippet) => Card.cases.SlopCard.make({ slopId: snippet.id }));
      const before = addPlayer(game0, { playerId: 'kyle', name: 'kyle', cards: oldCards, now: 1 });
      const stored = yield* Schema.encodeEffect(GameState)(before);
      const game = yield* Schema.decodeEffect(GameState)(stored);
      const played = answer(game, 'kyle', 0, 'slop', 2).game;
      const standing = boardView(played).standings[0];

      assert.strictEqual(oldCards.length, 27);
      assert.deepStrictEqual(summary(playerView(played, 'kyle')), ['Playing', 1, 27]);
      assert.strictEqual(standing?.total, 27);
      assert.strictEqual(standing?.score, 1);
    }),
  );
});

describe('addPlayer', () => {
  it('keeps the progress of a player who joins again', () => {
    const answered = answer(withPlayer(game0, 'ada', 1), 'ada', 0, 'slop', 2).game;
    const rejoined = addPlayer(answered, { playerId: 'ada', name: 'Ada again', cards: [], now: 3 });

    assert.deepStrictEqual(rejoined, answered);
  });
});

describe('recordAnswer', () => {
  it('scores slop as slop and good code as kino', () => {
    const first = answer(withPlayer(game0, 'ada', 1), 'ada', 0, 'slop', 2);
    const second = answer(first.game, 'ada', 1, 'slop', 3);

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

  it('explains slop, says what good code does well, and adds a "not slop" line when good code is called slop', () => {
    const game = addPlayer(game0, {
      playerId: 'ada',
      name: 'Ada',
      cards: [slopCard, goodCard, slopCard, goodCard],
      now: 1,
    });

    const calledSlop = answer(game, 'ada', 0, 'slop', 2);
    const calledKino = answer(calledSlop.game, 'ada', 1, 'kino', 3);
    const slopCalledKino = answer(calledKino.game, 'ada', 2, 'kino', 4);
    const goodCalledSlop = answer(slopCalledKino.game, 'ada', 3, 'slop', 5);

    assert.strictEqual(calledSlop.why, whyOf('the-pyramid'));
    assert.strictEqual(calledKino.why, whyOf('good-not-found-is-fine-anything-else-isn-t'));
    assert.isFalse(slopCalledKino.correct);
    assert.strictEqual(slopCalledKino.why, whyOf('the-pyramid'));
    assert.isFalse(goodCalledSlop.correct);
    assert.strictEqual(goodCalledSlop.why, `${notSlopLines[0]} ${whyOf('good-not-found-is-fine-anything-else-isn-t')}`);
  });

  it('credits real slop and real good code to their project', () => {
    const onSlop = answer(withPlayer(game0, 'ada', 1), 'ada', 0, 'slop', 2);
    const onGood = answer(onSlop.game, 'ada', 1, 'kino', 3);

    assert.deepStrictEqual(onSlop.source, Source.cases.Slop.make({ project: 't3code' }));
    assert.deepStrictEqual(onGood.source, Source.cases.Good.make({ project: 't3code' }));
  });

  it('ignores a repeated answer, an unknown player and a finished deck', () => {
    const game = withPlayer(game0, 'ada', 1);
    const once = answer(game, 'ada', 0, 'slop', 2).game;
    const done = answer(once, 'ada', 1, 'kino', 3).game;

    assert.isTrue(Option.isNone(recordAnswer(once, { playerId: 'ada', index: 0, verdict: 'kino', now: 3, roll: 0 })));
    assert.isTrue(Option.isNone(recordAnswer(game, { playerId: 'bob', index: 0, verdict: 'slop', now: 2, roll: 0 })));
    assert.isTrue(Option.isNone(recordAnswer(done, { playerId: 'ada', index: 2, verdict: 'slop', now: 4, roll: 0 })));
  });
});

describe('ranking', () => {
  it('ranks by score, then by who reached that score first', () => {
    const joined = withPlayer(withPlayer(withPlayer(game0, 'ada', 1), 'bob', 2), 'cy', 3);
    const bobScores = answer(joined, 'bob', 0, 'slop', 10).game;
    const adaScores = answer(bobScores, 'ada', 0, 'slop', 20).game;

    assert.deepStrictEqual(
      Arr.map(ranking(adaScores), (player) => player.id),
      ['bob', 'ada', 'cy'],
    );
  });
});

describe('playerView', () => {
  it('walks a player from not joined, through the deck, to a finished rank', () => {
    const notJoined = playerView(game0, 'ada');
    const game = withPlayer(withPlayer(game0, 'bob', 1), 'ada', 2);
    const playing = playerView(game, 'ada');
    const done = answer(answer(game, 'ada', 0, 'slop', 3).game, 'ada', 1, 'kino', 4).game;

    assert.isTrue(PlayerView.guards.NotJoined(notJoined));
    assert.deepStrictEqual(summary(playing), ['Playing', 0, 2]);
    assert.deepStrictEqual(summary(playerView(done, 'ada')), ['Finished', 2, 1, 2]);
  });
});

describe('highlighted snippets', () => {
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

  it('match Snippets.ts (run `pnpm snippets` after editing it)', () => {
    for (const snippet of slopSnippets) {
      assert.strictEqual(text(highlightedSlop[snippet.id]), snippet.code);
    }

    for (const snippet of goodSnippets) {
      assert.strictEqual(text(highlightedGood[snippet.id]), snippet.code);
    }

    assert.deepStrictEqual(
      Record.keys(highlightedSlop),
      Arr.map(slopSnippets, (snippet) => snippet.id),
    );
    assert.deepStrictEqual(
      Record.keys(highlightedGood),
      Arr.map(goodSnippets, (snippet) => snippet.id),
    );
  });
});
