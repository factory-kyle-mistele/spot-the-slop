import * as Schema from 'effect/Schema';

import { CodeLines } from './Code.ts';

// What the browser and the Worker say to each other. Nothing here reveals which snippet is slop.

export const Mode = Schema.Literals(['swipe', 'pick']);

export type Mode = typeof Mode.Type;

export const Side = Schema.Literals([0, 1]);

export type Side = typeof Side.Type;

export const Verdict = Schema.Literals(['slop', 'keep']);

export type Verdict = typeof Verdict.Type;

/** What a player answered: a verdict on one snippet, or which of two snippets they'd keep. */
export const Choice = Schema.TaggedUnion({
  Verdict: { verdict: Verdict },
  Kept: { side: Side },
});

export type Choice = typeof Choice.Type;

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

/** The open-source projects the snippets come from. */
export const Project = Schema.Literals(['alchemy', 'executor', 'opencode', 't3code', 'distilled', 'humanlayer']);

export type Project = typeof Project.Type;

/**
 * Whose code the judged card showed. Real slop and real good code name their project. Our idiomatic rewrites only
 * appear beside the slop they rewrite and never carry a project, so no project is credited with code we wrote.
 */
export const Source = Schema.TaggedUnion({
  Slop: { project: Project },
  Good: { project: Project },
  SlopAndRewrite: { project: Project },
});

export type Source = typeof Source.Type;

export const AnswerResult = Schema.Struct({
  outcome: AnswerOutcome,
  view: PlayerView,
  source: Schema.NullOr(Source),
  /** One short line on why the code was slop, when the card showed slop. */
  why: Schema.NullOr(Schema.String),
});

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
