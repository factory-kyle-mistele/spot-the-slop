import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Random from 'effect/Random';
import * as Schema from 'effect/Schema';

import { highlightedGood, highlightedSnippets } from './HighlightedSnippets.ts';
import { CardView, Choice, Mode, PlayerView, Side, Source, type BoardView, type Project } from './Protocol.ts';
import { goodSnippets, snippets, type GoodId } from './Snippets.ts';

export const SnippetId = Schema.Literals(Arr.map(snippets, (snippet) => snippet.id));

export const GoodIdSchema = Schema.Literals(Arr.map(goodSnippets, (snippet) => snippet.id));

/** A card in a player's deck. The server keeps these; players only see the code. */
export const Card = Schema.TaggedUnion({
  SlopCard: { snippetId: SnippetId },
  GoodCard: { goodId: GoodIdSchema },
  PickCard: { snippetId: SnippetId, slopSide: Side },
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
  mode: Mode,
  startedAt: Schema.Finite,
  players: Schema.Array(Player),
});

export type GameState = typeof GameState.Type;

export interface NewGame {
  readonly gameId: string;
  readonly mode: Mode;
  readonly now: number;
}

export interface NewPlayer {
  readonly playerId: string;
  readonly name: string;
  readonly cards: ReadonlyArray<Card>;
  readonly now: number;
}

export interface Answer {
  readonly playerId: string;
  readonly index: number;
  readonly choice: Choice;
  readonly now: number;
  /** A random number in [0, 1), so the "not slop" line varies. */
  readonly roll: number;
}

export interface AnsweredGame {
  readonly game: GameState;
  readonly correct: boolean;
  /** The line shown with the result: why slop is slop, or what good code does well. */
  readonly why: Option.Option<string>;
  /** Whose code the card showed. */
  readonly source: Option.Option<Source>;
}

export const newGame = (input: NewGame): GameState => ({
  gameId: input.gameId,
  mode: input.mode,
  startedAt: input.now,
  players: [],
});

const goodOf = (goodId: GoodId) => Arr.findFirst(goodSnippets, (snippet) => snippet.id === goodId);

const projects = Arr.dedupe(Arr.map(snippets, (snippet) => snippet.project));

/**
 * One project's share of a swipe deck: as many cards as it has slop, about half its slop and half its real good code,
 * so every project shows up on both sides in every game.
 */
const dealProject = Effect.fn('game.deal_project')(function* (project: Project) {
  const slop = yield* Random.shuffle(Arr.filter(snippets, (snippet) => snippet.project === project));
  const good = yield* Random.shuffle(Arr.filter(goodSnippets, (snippet) => snippet.project === project));
  const extraSlop = yield* Random.nextBoolean;
  const slopCount = extraSlop ? Math.ceil(slop.length / 2) : Math.floor(slop.length / 2);
  const goodCount = Math.min(good.length, slop.length - slopCount);

  return Arr.appendAll(
    Arr.map(Arr.take(slop, slopCount), (snippet) => Card.cases.SlopCard.make({ snippetId: snippet.id })),
    Arr.map(Arr.take(good, goodCount), (snippet) => Card.cases.GoodCard.make({ goodId: snippet.id })),
  );
});

/**
 * A shuffled deck. A swipe card is either a project's real slop or its real good code, never our rewrite; a pick card
 * shows a slop original beside our rewrite, on random sides.
 */
export const dealCards = Effect.fn('game.deal_cards')(function* (mode: Mode): Effect.fn.Return<ReadonlyArray<Card>> {
  if (mode === 'swipe') {
    const shares = yield* Effect.forEach(projects, dealProject, { concurrency: 1 });

    return yield* Random.shuffle(Arr.flatten(shares));
  }

  const order = yield* Random.shuffle(snippets);

  return yield* Effect.forEach(
    order,
    (snippet) =>
      Random.nextBoolean.pipe(
        Effect.map((slopFirst) => Card.cases.PickCard.make({ snippetId: snippet.id, slopSide: slopFirst ? 0 : 1 })),
      ),
    { concurrency: 1 },
  );
});

const findPlayer = (game: GameState, playerId: string) =>
  Arr.findFirst(game.players, (player) => player.id === playerId);

export const scoreOf = (player: Player) => Arr.filter(player.answers, (answer) => answer).length;

const isFinished = (player: Player) => player.answers.length >= player.cards.length;

/** Adds a player. A player who already joined keeps their progress. */
export const addPlayer = (game: GameState, input: NewPlayer): GameState =>
  Option.match(findPlayer(game, input.playerId), {
    onSome: () => game,
    onNone: () => ({
      gameId: game.gameId,
      mode: game.mode,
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

const judge = (card: Card, choice: Choice): Option.Option<boolean> =>
  Card.match(card, {
    SlopCard: () =>
      Choice.match(choice, {
        Verdict: ({ verdict }) => Option.some(verdict === 'slop'),
        Kept: () => Option.none(),
      }),
    GoodCard: () =>
      Choice.match(choice, {
        Verdict: ({ verdict }) => Option.some(verdict !== 'slop'),
        Kept: () => Option.none(),
      }),
    PickCard: (pick) =>
      Choice.match(choice, {
        Verdict: () => Option.none(),
        Kept: ({ side }) => Option.some(side !== pick.slopSide),
      }),
  });

const snippetOf = (snippetId: typeof SnippetId.Type) => Arr.findFirst(snippets, (snippet) => snippet.id === snippetId);

const whyOf = (snippetId: typeof SnippetId.Type) => snippetOf(snippetId).pipe(Option.map((snippet) => snippet.why));

/** Real code names its project. A pick pair shows a project's real slop beside our rewrite, and says which is which. */
const sourceOf = (card: Card): Option.Option<Source> =>
  Card.match(card, {
    SlopCard: ({ snippetId }) =>
      snippetOf(snippetId).pipe(Option.map(({ project }) => Source.cases.Slop.make({ project }))),
    GoodCard: ({ goodId }) => goodOf(goodId).pipe(Option.map(({ project }) => Source.cases.Good.make({ project }))),
    PickCard: ({ snippetId }) =>
      snippetOf(snippetId).pipe(Option.map(({ project }) => Source.cases.SlopAndRewrite.make({ project }))),
  });

/** What a player hears after calling clean code slop. One is picked at random each time. */
export const notSlopLines = [
  "That's not slop.",
  "That's pure kino.",
  'Kino, not slop.',
  'Nothing wrong with that one.',
  "That one's clean.",
  'Certified kino.',
] as const;

/**
 * The line shown after an answer. Slop always explains its slop, and every pick pair has slop in it. Good code says
 * what it does well, after a "not slop" line when it was called slop.
 */
const answerReason = (card: Card, correct: boolean, roll: number): Option.Option<string> =>
  Card.match(card, {
    SlopCard: ({ snippetId }) => whyOf(snippetId),
    GoodCard: ({ goodId }) => {
      const why = goodOf(goodId).pipe(Option.map((snippet) => snippet.why));

      if (correct) {
        return why;
      }

      return Option.zipWith(
        Arr.get(notSlopLines, Math.floor(roll * notSlopLines.length)),
        why,
        (line, good) => `${line} ${good}`,
      );
    },
    PickCard: ({ snippetId }) => whyOf(snippetId),
  });

/**
 * Records an answer to the player's current card. Nothing is recorded for an unknown player, an answer to any card
 * but the current one (a double tap, or a stale tab), or a choice from the other mode.
 */
export const recordAnswer = (game: GameState, input: Answer): Option.Option<AnsweredGame> =>
  Option.gen(function* () {
    const player = yield* findPlayer(game, input.playerId);

    if (input.index !== player.answers.length) {
      return yield* Option.none();
    }

    const card = yield* Arr.get(player.cards, input.index);
    const correct = yield* judge(card, input.choice);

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
      why: answerReason(card, correct, input.roll),
      source: sourceOf(card),
      game: {
        gameId: game.gameId,
        mode: game.mode,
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

const cardView = (card: Card): CardView =>
  Card.match(card, {
    SlopCard: ({ snippetId }) => CardView.cases.SwipeView.make({ code: highlightedSnippets[snippetId].slop }),
    GoodCard: ({ goodId }) => CardView.cases.SwipeView.make({ code: highlightedGood[goodId] }),
    PickCard: ({ snippetId, slopSide }) => {
      const { slop, fixed } = highlightedSnippets[snippetId];

      return CardView.cases.PickView.make({ options: slopSide === 0 ? [slop, fixed] : [fixed, slop] });
    },
  });

export const playerView = (game: GameState, playerId: string): PlayerView =>
  Option.match(findPlayer(game, playerId), {
    onNone: () => PlayerView.cases.NotJoined.make({ gameId: game.gameId, mode: game.mode }),
    onSome: (player) =>
      Option.match(
        Option.filter(Arr.get(player.cards, player.answers.length), () => !isFinished(player)),
        {
          onSome: (card) =>
            PlayerView.cases.Playing.make({
              gameId: game.gameId,
              mode: game.mode,
              name: player.name,
              index: player.answers.length,
              total: player.cards.length,
              score: scoreOf(player),
              card: cardView(card),
            }),
          onNone: () =>
            PlayerView.cases.Finished.make({
              gameId: game.gameId,
              mode: game.mode,
              name: player.name,
              score: scoreOf(player),
              total: player.cards.length,
              rank:
                Arr.findFirstIndex(ranking(game), (each) => each.id === player.id).pipe(Option.getOrElse(() => 0)) + 1,
              players: game.players.length,
            }),
        },
      ),
  });

export const boardView = (game: GameState): BoardView => ({
  gameId: game.gameId,
  mode: game.mode,
  standings: Arr.map(ranking(game), (player) => ({
    id: player.id,
    name: player.name,
    score: scoreOf(player),
    answered: player.answers.length,
    total: player.cards.length,
  })),
});
