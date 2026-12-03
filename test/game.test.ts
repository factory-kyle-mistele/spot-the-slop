import { assert, describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';

import type { CodeLines } from '../src/domain/Code.ts';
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

describe('dealCards', () => {
  it.effect('deals every project about half real slop and half real good code', () =>
    Effect.gen(function* () {
      const decks = yield* Effect.forEach(Arr.range(1, 20), () => dealCards, { concurrency: 1 });
      const projectsWithGood = new Set(Arr.map(goodSnippets, (snippet) => snippet.project));

      for (const deck of decks) {
        assert.strictEqual(deck.length, slopSnippets.length);

        const cards = Arr.map(deck, projectOfCard);

        for (const project of projectsWithGood) {
          const slop = Arr.filter(cards, (card) => card.project === project && card.side === 'slop').length;
          const good = Arr.filter(cards, (card) => card.project === project && card.side === 'good').length;

          assert.isAtLeast(slop, 1, `${project} has no slop card`);
          assert.isAtLeast(good, 1, `${project} has no good card`);
          assert.isAtMost(Math.abs(slop - good), 1, `${project} is lopsided`);
        }
      }
    }),
  );

  it.effect("deals every one of Michael Arnaldi's slop cards in every game", () =>
    Effect.gen(function* () {
      const arnaldi = Arr.filter(slopSnippets, (snippet) => snippet.project === 'arnaldi');
      const deck = yield* dealCards;

      assert.strictEqual(arnaldi.length, 2);
      assert.strictEqual(Arr.filter(Arr.map(deck, projectOfCard), (card) => card.project === 'arnaldi').length, 2);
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
