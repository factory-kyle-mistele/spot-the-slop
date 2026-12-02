import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Random from 'effect/Random';
import * as Schema from 'effect/Schema';

import { CodeLines } from './Code.ts';
import { highlightedSnippets } from './HighlightedSnippets.ts';
import { snippets } from './Snippets.ts';

export const Mode = Schema.Literals(['swipe', 'pick']);

export type Mode = typeof Mode.Type;

export const SnippetId = Schema.Literals(Arr.map(snippets, (snippet) => snippet.id));

export const Variant = Schema.Literals(['slop', 'fixed']);

export const Side = Schema.Literals([0, 1]);

export type Side = typeof Side.Type;

/** A card in a player's deck. The server keeps these; players only see the code. */
export const Card = Schema.TaggedUnion({
  SwipeCard: { snippetId: SnippetId, variant: Variant },
  PickCard: { snippetId: SnippetId, slopSide: Side },
});

export type Card = typeof Card.Type;

/** What a player answered: a verdict on one snippet, or which of two snippets they'd keep. */
export const Choice = Schema.TaggedUnion({
  Verdict: { verdict: Schema.Literals(['slop', 'keep']) },
  Kept: { side: Side },
});

export type Choice = typeof Choice.Type;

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

export const PlayerName = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(24));

export const PlayerId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64));

export const JoinRequest = Schema.Struct({ playerId: PlayerId, name: PlayerName });

export type JoinRequest = typeof JoinRequest.Type;

export const PlayerRequest = Schema.Struct({ playerId: PlayerId });

export type PlayerRequest = typeof PlayerRequest.Type;

export const AnswerRequest = Schema.Struct({ playerId: PlayerId, index: Schema.Int, choice: Choice });

export type AnswerRequest = typeof AnswerRequest.Type;

export const StartRequest = Schema.Struct({ mode: Mode });

export type StartRequest = typeof StartRequest.Type;

export const CardView = Schema.TaggedUnion({
  SwipeView: { code: CodeLines },
  PickView: { options: Schema.Tuple([CodeLines, CodeLines]) },
});

export type CardView = typeof CardView.Type;

export const PlayerView = Schema.TaggedUnion({
  NotJoined: { gameId: Schema.String, mode: Mode },
  Playing: {
    gameId: Schema.String,
    mode: Mode,
    name: Schema.String,
    index: Schema.Int,
    total: Schema.Int,
    score: Schema.Int,
    card: CardView,
  },
  Finished: {
    gameId: Schema.String,
    mode: Mode,
    name: Schema.String,
    score: Schema.Int,
    total: Schema.Int,
    rank: Schema.Int,
    players: Schema.Int,
  },
});

export type PlayerView = typeof PlayerView.Type;

export const AnswerOutcome = Schema.Literals(['correct', 'wrong', 'ignored']);

export type AnswerOutcome = typeof AnswerOutcome.Type;

export const AnswerResult = Schema.Struct({ outcome: AnswerOutcome, view: PlayerView });

export type AnswerResult = typeof AnswerResult.Type;

export const Standing = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  score: Schema.Int,
  answered: Schema.Int,
  total: Schema.Int,
});

export type Standing = typeof Standing.Type;

export const BoardView = Schema.Struct({
  gameId: Schema.String,
  mode: Mode,
  standings: Schema.Array(Standing),
});

export type BoardView = typeof BoardView.Type;

/** The board as the WebSocket sends it. */
export const BoardViewJson = Schema.fromJsonString(BoardView);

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
}

export interface AnsweredGame {
  readonly game: GameState;
  readonly correct: boolean;
}

export const newGame = (input: NewGame): GameState => ({
  gameId: input.gameId,
  mode: input.mode,
  startedAt: input.now,
  players: [],
});

/** A shuffled deck: both versions of every snippet in swipe mode, one pair per snippet in pick mode. */
export const dealCards = Effect.fn('game.deal_cards')(function* (mode: Mode): Effect.fn.Return<ReadonlyArray<Card>> {
  if (mode === 'swipe') {
    return yield* Random.shuffle(
      Arr.flatMap(snippets, (snippet) => [
        Card.cases.SwipeCard.make({ snippetId: snippet.id, variant: 'slop' }),
        Card.cases.SwipeCard.make({ snippetId: snippet.id, variant: 'fixed' }),
      ]),
    );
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
    SwipeCard: (swipe) =>
      Choice.match(choice, {
        Verdict: ({ verdict }) => Option.some((verdict === 'slop') === (swipe.variant === 'slop')),
        Kept: () => Option.none(),
      }),
    PickCard: (pick) =>
      Choice.match(choice, {
        Verdict: () => Option.none(),
        Kept: ({ side }) => Option.some(side !== pick.slopSide),
      }),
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
    SwipeCard: ({ snippetId, variant }) =>
      CardView.cases.SwipeView.make({ code: highlightedSnippets[snippetId][variant] }),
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
