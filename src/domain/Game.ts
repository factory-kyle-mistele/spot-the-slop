import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Random from 'effect/Random';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';

import { highlightedGood, highlightedSlop } from './HighlightedSnippets.ts';
import { PlayerView, Source, type BoardView, type Verdict } from './Protocol.ts';
import { goodSnippets, slopSnippets } from './Snippets.ts';

export const SlopId = Schema.Literals(Arr.map(slopSnippets, (snippet) => snippet.id));

export const GoodId = Schema.Literals(Arr.map(goodSnippets, (snippet) => snippet.id));

/** A card in a player's deck: a project's real slop or its real good code. The server keeps these; players only see the code. */
export const Card = Schema.TaggedUnion({
  SlopCard: { slopId: SlopId },
  GoodCard: { goodId: GoodId },
});

export type Card = typeof Card.Type;

export const Player = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  joinedAt: Schema.Finite,
  cards: Schema.Array(Card),
  answers: Schema.Array(Schema.Boolean),
  /** When the player last scored, so ties go to whoever got there first. */
  scoredAt: Schema.Finite,
});

export type Player = typeof Player.Type;

export const GameState = Schema.Struct({
  gameId: Schema.String,
  startedAt: Schema.Finite,
  players: Schema.Array(Player),
});

export type GameState = typeof GameState.Type;

export interface NewPlayer {
  readonly playerId: string;
  readonly name: string;
  readonly cards: ReadonlyArray<Card>;
  readonly now: number;
}

export interface Answer {
  readonly playerId: string;
  readonly index: number;
  readonly verdict: Verdict;
  readonly now: number;
  /** A random number in [0, 1), so the "not slop" line varies. */
  readonly roll: number;
}

export interface AnsweredGame {
  readonly game: GameState;
  readonly correct: boolean;
  /** Why slop is slop, or what good code does well. */
  readonly why: string;
  /** Whose code the card showed. */
  readonly source: Source;
}

export const newGame = (gameId: string, now: number): GameState => ({ gameId, startedAt: now, players: [] });

/** The slop every player judges. A typo in an id fails the type check. */
export const deckSlop = [
  'the-pyramid',
  'instanceof-ladder-inside-catch',
  'detecting-interruption-with-a-regex',
  're-wrapping-an-error-then-throw',
  'effect-promise-around-a-write-that-can-fail',
  'as-unknown-as-effect',
  'a-hand-written-tag-interface',
  'try-catch-inside-an-effect-generator',
  'a-four-deep-ternary-on-tag',
  'ten-non-null-assertions-in-one-triple-loop',
  'three-casts-that-do-nothing',
] as const satisfies ReadonlyArray<typeof SlopId.Type>;

/** The good code every player judges. A typo in an id fails the type check. */
export const deckGood = [
  'good-schema-at-the-provider-boundary',
  'good-not-found-is-fine-anything-else-isn-t',
  'good-lookup-failures-become-one-domain-error',
  'good-one-tagged-recovery-with-the-reason',
  'good-a-bounded-retry-schedule',
  'good-decode-at-the-boundary-log-first',
  'good-match-tags-over-error-reasons',
  'good-decode-the-response-body-with-a-schema',
  'good-a-retry-policy-that-gives-up',
] as const satisfies ReadonlyArray<typeof GoodId.Type>;

const deck: ReadonlyArray<Card> = Arr.appendAll(
  Arr.map(deckSlop, (slopId) => Card.cases.SlopCard.make({ slopId })),
  Arr.map(deckGood, (goodId) => Card.cases.GoodCard.make({ goodId })),
);

/**
 * Every player gets the same cards, so scores compare fairly, in their own order, so neighbors can't copy. Snippets
 * left out of the deck stay in Snippets.ts but are never dealt.
 */
export const dealCards = Random.shuffle(deck).pipe(Effect.withSpan('game.deal_cards'));

const findPlayer = (game: GameState, playerId: string) =>
  Arr.findFirst(game.players, (player) => player.id === playerId);

export const scoreOf = (player: Player) => Arr.filter(player.answers, (answer) => answer).length;

/** Adds a player. A player who already joined keeps their progress. */
export const addPlayer = (game: GameState, input: NewPlayer): GameState =>
  Option.match(findPlayer(game, input.playerId), {
    onSome: () => game,
    onNone: () => ({
      gameId: game.gameId,
      startedAt: game.startedAt,
      players: Arr.append(game.players, {
        id: input.playerId,
        name: input.name,
        joinedAt: input.now,
        cards: input.cards,
        answers: [],
        scoredAt: input.now,
      }),
    }),
  });

/** What a player hears after calling good code slop. One is picked at random each time. */
export const notSlopLines = [
  "That's not slop.",
  "That's pure kino.",
  'Kino, not slop.',
  'Nothing wrong with that one.',
  "That one's clean.",
  'Certified kino.',
] as const;

const slopById = Record.fromEntries(Arr.map(slopSnippets, (snippet) => [snippet.id, snippet] as const));

const goodById = Record.fromEntries(Arr.map(goodSnippets, (snippet) => [snippet.id, snippet] as const));

const notSlopLine = (roll: number) => notSlopLines[Math.floor(roll * notSlopLines.length) % notSlopLines.length];

/** How a card scores a verdict, what the reveal says, and whose code it was. */
const reveal = (card: Card, verdict: Verdict, roll: number) =>
  Card.match(card, {
    SlopCard: ({ slopId }) => {
      const { project, why } = slopById[slopId];

      return { correct: verdict === 'slop', why, source: Source.cases.Slop.make({ project }) };
    },
    GoodCard: ({ goodId }) => {
      const { project, why } = goodById[goodId];
      const correct = verdict === 'kino';

      return {
        correct,
        why: correct ? why : `${notSlopLine(roll)} ${why}`,
        source: Source.cases.Good.make({ project }),
      };
    },
  });

/**
 * Records an answer to the player's current card. Nothing is recorded for an unknown player, or an answer to any card
 * but the current one (a double tap, or a stale tab).
 */
export const recordAnswer = (game: GameState, input: Answer): Option.Option<AnsweredGame> =>
  Option.gen(function* () {
    const player = yield* findPlayer(game, input.playerId);

    if (input.index !== player.answers.length) {
      return yield* Option.none();
    }

    const card = yield* Arr.get(player.cards, input.index);
    const { correct, why, source } = reveal(card, input.verdict, input.roll);

    const answered: Player = {
      id: player.id,
      name: player.name,
      joinedAt: player.joinedAt,
      cards: player.cards,
      answers: Arr.append(player.answers, correct),
      scoredAt: correct ? input.now : player.scoredAt,
    };

    return {
      correct,
      why,
      source,
      game: {
        gameId: game.gameId,
        startedAt: game.startedAt,
        players: Arr.map(game.players, (each) => (each.id === player.id ? answered : each)),
      },
    };
  });

const byStanding = Order.combine(
  Order.mapInput(Order.flip(Order.Number), scoreOf),
  Order.combine(
    Order.mapInput(Order.Number, (player: Player) => player.scoredAt),
    Order.mapInput(Order.Number, (player: Player) => player.joinedAt),
  ),
);

/** Players by score, ties to whoever reached their score first. */
export const ranking = (game: GameState) => Arr.sort(game.players, byStanding);

const codeOf = (card: Card) =>
  Card.match(card, {
    SlopCard: ({ slopId }) => highlightedSlop[slopId],
    GoodCard: ({ goodId }) => highlightedGood[goodId],
  });

export const playerView = (game: GameState, playerId: string): PlayerView =>
  Option.match(findPlayer(game, playerId), {
    onNone: () => PlayerView.cases.NotJoined.make({ gameId: game.gameId }),
    onSome: (player) =>
      Option.match(Arr.get(player.cards, player.answers.length), {
        onSome: (card) =>
          PlayerView.cases.Playing.make({
            gameId: game.gameId,
            name: player.name,
            index: player.answers.length,
            total: player.cards.length,
            score: scoreOf(player),
            code: codeOf(card),
          }),
        onNone: () =>
          PlayerView.cases.Finished.make({
            gameId: game.gameId,
            name: player.name,
            score: scoreOf(player),
            total: player.cards.length,
            rank:
              Arr.findFirstIndex(ranking(game), (each) => each.id === player.id).pipe(Option.getOrElse(() => 0)) + 1,
            players: game.players.length,
          }),
      }),
  });

export const boardView = (game: GameState): BoardView => ({
  gameId: game.gameId,
  standings: Arr.map(ranking(game), (player) => ({
    id: player.id,
    name: player.name,
    score: scoreOf(player),
    answered: player.answers.length,
    total: player.cards.length,
  })),
});
