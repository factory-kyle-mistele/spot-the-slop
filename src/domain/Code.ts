import * as Schema from 'effect/Schema';

/** One highlighted run of text in a code block. */
export const Token = Schema.Struct({
  content: Schema.String,
  color: Schema.String,
});

export type Token = typeof Token.Type;

/** A highlighted code block: one array of tokens per line. */
export const CodeLines = Token.pipe(Schema.Array, Schema.Array);

export type CodeLines = typeof CodeLines.Type;
