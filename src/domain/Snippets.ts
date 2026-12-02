/**
 * The game's content. Each entry is one example from real Effect code: the slop as written and an idiomatic fix.
 * After editing, run `pnpm snippets` to regenerate the highlighted copy the game serves.
 */
export interface Snippet {
  readonly id: string;
  readonly slop: string;
  readonly fixed: string;
}

export const snippets = [
  {
    id: 'unbounded-retry',
    slop: `Effect.retry({
  while: (e: any) => e._tag === "LimitExceededException",
  schedule: Schedule.exponential(1000),
})`,
    fixed: `Effect.retry({
  while: (e) => e._tag === "LimitExceededException",
  schedule: Schedule.max([Schedule.exponential("1 second"), Schedule.recurs(8)]),
})`,
  },
  {
    id: 'throw-in-effect-fn',
    slop: `const completeConfiguration = Effect.fn(function* (functionName: string, arn?: string) {
  if (!arn) {
    throw new Error(\`Lambda function \${functionName} did not return its ARN.\`);
  }
  return arn;
});`,
    fixed: `class VersionHashesMissing extends Data.TaggedError("VersionHashesMissing")<{
  readonly functionName: string;
}> {}

const completeConfiguration = Effect.fn(function* (functionName: string, arn?: string) {
  if (!arn) {
    return yield* new VersionHashesMissing({ functionName });
  }
  return arn;
});`,
  },
  {
    id: 'promise-that-rejects',
    slop: `const bytes = yield* Effect.promise(() =>
  fs.readFile(target).then((buf) => new Uint8Array(buf)),
);`,
    fixed: `const bytes = yield* Effect.tryPromise({
  try: () => fs.readFile(target).then((buf) => new Uint8Array(buf)),
  catch: () => new FileMissingError({ artifactID: id, path: requested }),
});`,
  },
  {
    id: 'silent-catch-all',
    slop: `storeRunPayload.pipe(
  Effect.asVoid,
  Effect.catchCause(() => Effect.void),
);`,
    fixed: `storeRunPayload.pipe(
  Effect.asVoid,
  Effect.ignore({ log: "Warn", message: "storing workflow run payload failed" }),
);`,
  },
  {
    id: 'manual-tag-sniffing',
    slop: `const tagOf = (error: unknown) => (error as { readonly _tag?: unknown } | null)?._tag;
const notToday = (error: unknown) =>
  tagOf(error) === "AppNotDeployed" || tagOf(error) === "VersionNotFound";`,
    fixed: `const notToday = (error: unknown) =>
  Predicate.isTagged(error, "AppNotDeployed") || Predicate.isTagged(error, "VersionNotFound");`,
  },
  {
    id: 'hand-built-failure',
    slop: `if (summary.StreamStatus !== "ACTIVE") {
  return yield* Effect.fail({ _tag: "StreamNotActive" as const });
}`,
    fixed: `class StreamNotActive extends Data.TaggedError("StreamNotActive") {}

if (summary.StreamStatus !== "ACTIVE") {
  return yield* new StreamNotActive();
}`,
  },
  {
    id: 'plain-string-secrets',
    slop: `const BitbucketConfig = Config.all({
  accessToken: Config.String("BITBUCKET_ACCESS_TOKEN").pipe(Config.option),
  apiToken: Config.String("BITBUCKET_API_TOKEN").pipe(Config.option),
});`,
    fixed: `const BitbucketConfig = Config.all({
  accessToken: Config.Redacted("BITBUCKET_ACCESS_TOKEN").pipe(Config.option),
  apiToken: Config.Redacted("BITBUCKET_API_TOKEN").pipe(Config.option),
});`,
  },
  {
    id: 'map-error-drops-cause',
    slop: `const json = yield* Schema.encodeEffect(JsonText)(value).pipe(
  Effect.mapError(() => new StorageError()),
);`,
    fixed: `const json = yield* Schema.encodeEffect(JsonText)(value).pipe(
  Effect.tapError((cause) => Effect.logError("encoding declaration value failed", cause)),
  Effect.mapError(() => new StorageError()),
);`,
  },
  {
    id: 'unbounded-fan-out',
    slop: `const prepared = yield* Effect.forEach(
  files,
  (relativePath) => fs.readFile(path.join(root, relativePath)),
  { concurrency: "unbounded" },
);`,
    fixed: `const prepared = yield* Effect.forEach(
  files,
  (relativePath) => fs.readFile(path.join(root, relativePath)),
  { concurrency: 16 },
);`,
  },
  {
    id: 'bare-number-duration',
    slop: `yield* dynamodb.updateTable(request).pipe(
  Effect.timeout(1000),
);`,
    fixed: `yield* dynamodb.updateTable(request).pipe(
  Effect.timeout("1 second"),
);`,
  },
] as const satisfies ReadonlyArray<Snippet>;

export type SnippetId = (typeof snippets)[number]['id'];
