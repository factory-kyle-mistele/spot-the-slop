import * as Schema from 'effect/Schema';

import { CodeLines } from './Code.ts';

// What the browser and the Worker say to each other. Nothing here reveals whether a card is slop.

export const Verdict = Schema.Literals(['slop', 'kino']);

export type Verdict = typeof Verdict.Type;

export const PlayerName = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(24));

export const PlayerId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64));

export const JoinRequest = Schema.Struct({ playerId: PlayerId, name: PlayerName });

export type JoinRequest = typeof JoinRequest.Type;

export const PlayerRequest = Schema.Struct({ playerId: PlayerId });

export type PlayerRequest = typeof PlayerRequest.Type;

export const AnswerRequest = Schema.Struct({ playerId: PlayerId, index: Schema.Int, verdict: Verdict });

export type AnswerRequest = typeof AnswerRequest.Type;

export const PlayerView = Schema.TaggedUnion({
  NotJoined: { gameId: Schema.String },
  Playing: {
    gameId: Schema.String,
    name: Schema.String,
    index: Schema.Int,
    total: Schema.Int,
    score: Schema.Int,
    code: CodeLines,
  },
  Finished: {
    gameId: Schema.String,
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

/** Where the code comes from: the open-source projects, plus Michael Arnaldi's own slop in Effect. */
export const Project = Schema.Literals([
  'alchemy',
  'executor',
  'opencode',
  't3code',
  'distilled',
  'humanlayer',
  'warp',
  'arnaldi',
]);

export type Project = typeof Project.Type;

/** Whose real code the judged card showed, and whether it was their slop or their good code. */
export const Source = Schema.TaggedUnion({
  Slop: { project: Project },
  Good: { project: Project },
});

export type Source = typeof Source.Type;

export const AnswerResult = Schema.Struct({
  outcome: AnswerOutcome,
  view: PlayerView,
  source: Schema.NullOr(Source),
  /** Why slop is slop, or what good code does well. */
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
  standings: Schema.Array(Standing),
});

export type BoardView = typeof BoardView.Type;

/** The board as the WebSocket sends it. */
export const BoardViewJson = Schema.fromJsonString(BoardView);
