import type { Project } from './Protocol.ts';

/**
 * The game's content. Each entry is one example from real Effect code: the slop as written and an idiomatic fix.
 * After editing, run `pnpm snippets` to regenerate the highlighted copy the game serves.
 */
export interface Snippet {
  readonly id: string;
  /** The open-source project the slop comes from. */
  readonly project: Project;
  /** One short line on why the slop is slop, shown after a player judges a card that involved it. */
  readonly why: string;
  readonly slop: string;
  readonly fixed: string;
}

export const snippets = [
  {
    id: 'the-pyramid',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/packages/provider-core/src/server/managedProvider.ts#L707-L719
    why: 'Ternaries inside flatMap inside ternaries: callback hell rebuilt in Effect.',
    slop: `intervalElapsed && Duration.toMillis(Duration.fromInputUnsafe(refreshInterval)) > 0
  ? shouldRefreshOnInterval.pipe(
      Effect.flatMap((shouldRefresh) =>
        shouldRefresh
          ? Ref.set(recheckPendingRef, false).pipe(
              Effect.andThen(
                refreshSemaphore.withPermits(1)(refreshOnInterval(!recheckPending)),
              ),
            )
          : Effect.void,
      ),
    )
  : Effect.void,`,
    fixed: `Effect.gen(function* () {
  // ...
  const intervalElapsed = yield* Effect.raceFirst(/* ... */);
  if (!intervalElapsed || Duration.toMillis(Duration.fromInputUnsafe(refreshInterval)) <= 0) return;

  if (!(yield* shouldRefreshOnInterval)) return;

  yield* Ref.set(recheckPendingRef, false);
  yield* refreshSemaphore.withPermits(1)(refreshOnInterval(!recheckPending));
})`,
  },
  {
    id: 'detecting-interruption-with-a-regex',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/apps-next/src/internal/records.ts#L379-L389
    why: 'Greps a squashed Cause for "Interrupt" instead of Cause.hasInterrupts.',
    slop: `const isInterruption = (cause: Cause.Cause<unknown>) => {
  if (Cause.hasInterruptsOnly(cause)) return true;
  const error = Cause.squash(cause);
  return (
    typeof error === "object" &&
    error !== null &&
    /Interrupt/u.test(
      String((error as { readonly _tag?: unknown })._tag ?? (error as Error).name),
    )
  );
};`,
    fixed: `const isInterruption = (cause: Cause.Cause<unknown>) => Cause.hasInterrupts(cause);`,
  },
  {
    id: 'sniffing-its-own-error-class-with-reflect-get',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/infra/relay/src/environments/ManagedEndpointProvider.ts#L423-L471
    why: 'Sniffs its own tagged error with Reflect.get instead of Schema.is.',
    slop: `export class CloudflareApiPaused extends Schema.TaggedError<CloudflareApiPaused>()(
  "CloudflareApiPaused",
  { retryAfterMillis: Schema.Number },
) {
  // ...
  for (let current = cause, depth = 0; depth < 8; depth++) {
    if (typeof current !== "object" || current === null) return undefined;
    if ("_tag" in current && current._tag === "CloudflareApiPaused") {
      const retryAfterMillis: unknown = Reflect.get(current, "retryAfterMillis");
      return typeof retryAfterMillis === "number" ? retryAfterMillis : undefined;`,
    fixed: `if (Schema.is(CloudflareApiPaused)(current)) return current.retryAfterMillis;`,
  },
  {
    id: 're-wrapping-an-error-then-throw',
    project: 'opencode',
    // https://github.com/anomalyco/opencode/blob/81e5d488bcc24575cf27c8fd5754b70f598ff27b/packages/core/src/ripgrep/binary.ts#L137-L142
    why: "Re-wraps an error that's already an Error, then throws a defect.",
    slop: `const bytes = yield* HttpClientRequest.get(url).pipe(
  http.execute,
  Effect.flatMap((response) => response.arrayBuffer),
  Effect.mapError((cause) => (cause instanceof Error ? cause : new Error(String(cause)))),
)
if (bytes.byteLength === 0) throw new Error(\`failed to download ripgrep from \${url}\`)`,
    fixed: `const bytes = yield* HttpClientRequest.get(url).pipe(
  http.execute,
  Effect.flatMap((response) => response.arrayBuffer),
)
if (bytes.byteLength === 0) return yield* Effect.fail(new Error(\`failed to download ripgrep from \${url}\`))`,
  },
  {
    id: 'a-fake-error-object-then-any-to-retry-it',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/aws/src/Organizations/Account.ts#L416-L438
    why: 'A hand-built _tag object, then any to match it in retry.',
    slop: `if (!status?.State || status.State === "IN_PROGRESS") {
  return yield* Effect.fail({ _tag: "CreateAccountInProgress" as const });
}
// ...
}).pipe(
  Effect.retry({
    while: (error: any) => error?._tag === "CreateAccountInProgress",
    schedule: Schedule.max([Schedule.spaced("2 seconds"), Schedule.recurs(120)]),
  }),
);`,
    fixed: `class CreateAccountInProgress extends Data.TaggedError("CreateAccountInProgress") {}
// ...
if (!status?.State || status.State === "IN_PROGRESS") {
  return yield* new CreateAccountInProgress();
}
// ...
}).pipe(
  Effect.retry({
    while: Predicate.isTagged("CreateAccountInProgress"),
    schedule: Schedule.max([Schedule.spaced("2 seconds"), Schedule.recurs(120)]),
  }),
);`,
  },
  {
    id: 'hand-rolled-tagged-unions-then-mutable-extract',
    project: 'humanlayer',
    // https://github.com/humanlayer/fold/blob/4bd8c58c4c644ad43df573c156ecdf8bddedd04d/packages/fold-cli/src/tui/ModelSelectionState.ts#L19-L122
    why: 'Hand-written _tag unions, then Mutable<Extract<...>> to set one optional field.',
    slop: `export type ModelPickerState =
  // ...
  | { readonly _tag: 'reasoning'; readonly selection: StagedModelSelection }
  | { readonly _tag: 'mode'; readonly selection: StagedModelSelection; readonly reasoning?: ReasoningLevel }
// ...
case 'reasoning': {
  const next: Mutable<Extract<ModelPickerState, { readonly _tag: 'mode' }>> = {
    _tag: 'mode',
    selection: state.selection,
  }
  if (choice !== 'off') next.reasoning = toReasoningLevel(choice)
  return next
}`,
    fixed: `export type ModelPickerState = Data.TaggedEnum<{
  // ...
  reasoning: { readonly selection: StagedModelSelection }
  mode: { readonly selection: StagedModelSelection; readonly reasoning: Option.Option<ReasoningLevel> }
}>
export const ModelPickerState = Data.taggedEnum<ModelPickerState>()
// ...
case 'reasoning':
  return ModelPickerState.mode({
    selection: state.selection,
    reasoning: choice === 'off' ? Option.none() : Option.some(toReasoningLevel(choice)),
  })`,
  },
  {
    id: 'the-typeof-null-in-dance-twice',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/apps/server/src/orchestration-v2/Orchestrator.ts#L2464-L2476
    why: 'Four lines of typeof/null/in guards per question, written twice.',
    slop: `const handoffUnsupported =
  typeof cause === "object" &&
  cause !== null &&
  "_tag" in cause &&
  cause._tag === "CommandPolicyCapabilityUnsupportedError";
const failureCause =
  typeof cause === "object" &&
  cause !== null &&
  "_tag" in cause &&
  cause._tag === "OrchestratorDispatchError" &&
  "cause" in cause
    ? cause.cause
    : cause;`,
    fixed: `const handoffUnsupported = Schema.is(CommandPolicyCapabilityUnsupportedError)(cause);
const failureCause = Schema.is(OrchestratorDispatchError)(cause) ? (cause.cause ?? cause) : cause;`,
  },
  {
    id: 'as-unknown-as-effect',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/aws/src/ApiGateway/BindingHttp.ts#L45-L48
    why: "A double cast deletes a real requirement from the Effect's type.",
    slop: `if (globalThis.__ALCHEMY_RUNTIME__) return;
const { region } = yield* AWSEnvironment.current as unknown as Effect.Effect<{
  region: string;
}>;`,
    fixed: `const { region } = yield* AWSEnvironment.current; // AWSEnvironment now shows up in R`,
  },
  {
    id: 'try-catch-inside-an-effect-generator',
    project: 'distilled',
    // https://github.com/alchemy-run/distilled/blob/f0bcff8e57a4347fa0de39f2a8dac4dc8298cdf6/packages/aws/src/protocols/aws-json.ts#L179-L190
    why: 'A let, try/catch and a cast where a JSON schema works.',
    slop: `let body: Record<string, unknown> = {};
if (bodyText) {
  try {
    const parsed = JSON.parse(bodyText, (_, v) => (v === null ? undefined : v));
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return yield* new ParseError({
      message: \`Failed to parse error JSON body: \${errorBody(operation, bodyText)}\`,
    });
  }`,
    fixed: `const ErrorBody = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown), {
  reviver: (_, v) => (v === null ? undefined : v),
});
// ...
const body = bodyText
  ? yield* Schema.decodeEffect(ErrorBody)(bodyText).pipe(
      Effect.mapError((error) => new ParseError({ message: \`Failed to parse error JSON body: \${errorBody(operation, bodyText)} (\${error.message})\` })),
    )
  : {};`,
  },
  {
    id: 'typeof-and-reflect-get-to-read-tool-params',
    project: 'humanlayer',
    // https://github.com/humanlayer/fold/blob/4bd8c58c4c644ad43df573c156ecdf8bddedd04d/packages/fold-cli/src/tui/Subagents.ts#L24-L38
    why: 'typeof and Reflect.get to read params a schema could decode.',
    slop: `const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
const field = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined
// ...
const prompt = text(field(part.params, 'prompt')) ?? ''
return {
  description: text(field(part.params, 'description')) ?? prompt.replace(/\\s+/g, ' ').trim().slice(0, 60),
  prompt,
}`,
    fixed: `const SubagentParams = Schema.Struct({
  prompt: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
// ...
const params = Option.getOrUndefined(Schema.decodeUnknownOption(SubagentParams)(part.params))
const prompt = params?.prompt ?? ''
return {
  description: params?.description ?? prompt.replace(/\\s+/g, ' ').trim().slice(0, 60),
  prompt,
}`,
  },
  {
    id: 'empty-generator-then-three-or-ed-tag-checks',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/apps-next/src/RemoteMcp.ts#L1492-L1504
    why: 'A no-op generator, then three OR-ed _tag checks; catchTag takes arrays.',
    slop: `Effect.gen(function* () {
  return yield* remoteRead(uri);
}).pipe(
  Effect.catch((error) =>
    error._tag === "NoSession" ||
    error._tag === "NotLinked" ||
    error._tag === "NeedsReconnection"
      ? Effect.succeed(undefined)
      : Effect.fail(
          new McpSchema.InternalError({ message: failedText(label, \`read \${uri}\`, error) }),
        ),
  ),
),`,
    fixed: `remoteRead(uri).pipe(
  Effect.catchTag(["NoSession", "NotLinked", "NeedsReconnection"], () => Effect.succeed(undefined)),
  Effect.mapError((error) =>
    new McpSchema.InternalError({ message: failedText(label, \`read \${uri}\`, error) }),
  ),
),`,
  },
  {
    id: 'effect-promise-around-a-write-that-can-fail',
    project: 'opencode',
    // https://github.com/anomalyco/opencode/blob/81e5d488bcc24575cf27c8fd5754b70f598ff27b/packages/cli/src/commands/handlers/mcp/add.ts#L35-L68
    why: 'Effect.promise turns write failures into defects; ENOENT sniffed by hand.',
    slop: `yield* Effect.promise(() => write(configPath, input.name, server))
// ...
async function write(configPath: string, name: string, server: unknown) {
  const text = await readFile(configPath, "utf8").catch((error) => {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return "{}"
    throw error
  })
  const edits = modify(text, ["mcp", "servers", name], server, {
    formattingOptions: { tabSize: 2, insertSpaces: true },
  })
  await writeFile(configPath, applyEdits(text, edits))
}`,
    fixed: `const fs = yield* FileSystem.FileSystem
// ...
const text = yield* fs.readFileString(configPath).pipe(
  Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("{}")),
)
const edits = modify(text, ["mcp", "servers", input.name], server, {
  formattingOptions: { tabSize: 2, insertSpaces: true },
})
yield* fs.writeFileString(configPath, applyEdits(text, edits))`,
  },
  {
    id: 'if-else-if-ladder-on-tag',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/packages/provider-acp/src/server/adapter.ts#L7782-L7798
    why: 'An if/else ladder on _tag where Match.tag exists.',
    slop: `for (const event of parsed.events) {
  if (event._tag === "ToolCallUpdated") {
    yield* emitTool(context, event.toolCall, undefined, event.rawPayload);
  } else if (event._tag === "PlanUpdated") {
    yield* emitPlan(context, event.payload, update.sessionUpdate !== "plan");
  } else if (event._tag === "NoticeReceived") {
    yield* emitNotice(context, event);
  } else if (event._tag === "UnknownUpdate") {
    yield* emitTool(context, {
      // ...
    });
  }
}`,
    fixed: `yield* Effect.forEach(parsed.events, (event) =>
  Match.value(event).pipe(
    Match.tag("ToolCallUpdated", (e) => emitTool(context, e.toolCall, undefined, e.rawPayload)),
    Match.tag("PlanUpdated", (e) => emitPlan(context, e.payload, update.sessionUpdate !== "plan")),
    Match.tag("NoticeReceived", (e) => emitNotice(context, e)),
    Match.tag("UnknownUpdate", (e) =>
      emitTool(context, {
        toolCallId: \`\${context.nativeTurnId}:unsupported:\${e.updateType}\`,
        // ...
      }),
    ),
    Match.orElse(() => Effect.void),
  ), { discard: true });`,
  },
  {
    id: 'instanceof-ladder-inside-catch',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/apps-host/src/node/gateway.ts#L804-L816
    why: 'An instanceof ternary chain inside catch instead of catchTags.',
    slop: `const instructions = deployment.per_member
  ? (yield* toolsFor(deployment).pipe(
      Effect.catch((error) =>
        Effect.fail(
          error instanceof MemberListTooLarge
            ? tooLarge(deployment, error)
            : error instanceof ListingFailed
              ? listFailed(deployment, error)
              : error,
        ),
      ),
    )).instructions
  : deployment.instructions;`,
    fixed: `const instructions = deployment.per_member
  ? (yield* toolsFor(deployment).pipe(
      Effect.catchTags({
        MemberListTooLarge: (error) => Effect.fail(tooLarge(deployment, error)),
        ListingFailed: (error) => Effect.fail(listFailed(deployment, error)),
      }),
    )).instructions
  : deployment.instructions;`,
  },
  {
    id: 'a-hand-written-tag-interface',
    project: 'humanlayer',
    // https://github.com/humanlayer/effect-channels/blob/9439d09350991235210d491f81078508f5fb9462/examples/alchemy-cloudflare/src/AuthorAccess.ts#L20-L24
    why: 'Hand-writes a _tag: string interface instead of the schema-derived event types.',
    slop: `/** An issue or pull request event, with the person who caused it. */
export interface GitHubAuthoredEvent {
  readonly _tag: string
  readonly actor: GitHubParticipant
}`,
    fixed: `export type GitHubAuthoredEvent = GitHubIssueOpened | GitHubIssueEvent | GitHubPrOpened | GitHubPrEvent`,
  },
  {
    id: 'casting-request-json-to-a-hoped-for-shape',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/git/src/GitHubCompat.ts#L537-L542
    why: 'Casts request JSON to a hoped-for shape, then checks fields by hand.',
    slop: `const body = (yield* request.json.pipe(
  Effect.mapError(() => ({ _tag: "ValidationError" as const })),
)) as { title?: string; head?: string; base?: string; body?: string };
if (!body.title || !body.head || !body.base) {
  return yield* ghError(422, "Validation Failed: title, head and base are required");
}`,
    fixed: `class ValidationError extends Data.TaggedError("ValidationError")<{ readonly cause: unknown }> {}
const CreatePullBody = Schema.Struct({
  title: Schema.NonEmptyString,
  head: Schema.NonEmptyString,
  base: Schema.NonEmptyString,
  body: Schema.optional(Schema.String),
});
// ...
const body = yield* HttpServerRequest.schemaBodyJson(CreatePullBody).pipe(
  Effect.mapError((cause) => new ValidationError({ cause })),
);`,
  },
  {
    id: 'throw-inside-effect-try-for-validation',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/packages/ssh/src/tunnel.ts#L1471-L1482
    why: 'Throws exceptions inside Effect.try to fail with a typed error.',
    slop: `function* (rawHttpBaseUrl: unknown): Effect.fn.Return<string, SshHttpBridgeError> {
  return yield* Effect.try({
    try: () => {
      if (typeof rawHttpBaseUrl !== "string" || rawHttpBaseUrl.trim().length === 0) {
        throw new Error("Invalid SSH forwarded http base URL.");
      }
      const baseUrl = new URL(rawHttpBaseUrl);
      if (!isLoopbackHostname(baseUrl.hostname)) {
        throw new Error("SSH desktop bridge only supports loopback forwarded URLs.");
      }
      return baseUrl.toString();
    },`,
    fixed: `function* (rawHttpBaseUrl: string): Effect.fn.Return<string, SshHttpBridgeError> {
  const baseUrl = yield* Schema.decodeEffect(Schema.URLFromString)(rawHttpBaseUrl).pipe(
    Effect.mapError((cause) => new SshHttpBridgeError({ message: "Invalid SSH forwarded http base URL.", cause })),
  );

  if (!isLoopbackHostname(baseUrl.hostname)) {
    return yield* new SshHttpBridgeError({ message: "SSH desktop bridge only supports loopback forwarded URLs." });
  }

  return baseUrl.toString();
},`,
  },
  {
    id: 'throw-inside-effect-fn',
    project: 'opencode',
    // https://github.com/anomalyco/opencode/blob/81e5d488bcc24575cf27c8fd5754b70f598ff27b/packages/desktop/src/main/files/attachment-picker.ts#L67-L89
    why: 'throw inside Effect.fn is a defect, not a typed failure.',
    slop: `read: Effect.fn("DesktopFiles.readPickedFile")(function* (sender: number, token: string, path: string) {
  const claim = dispatch({ type: "read.requested", sender, token, path })

  if (claim?.type !== "read") throw rejection(claim)

  // ...
  if (settled?.type === "resolve" || (settled?.type === "reject" && settled.reason === "read-failed"))
    return yield* exit

  throw rejection(settled)
}),`,
    fixed: `read: Effect.fn("DesktopFiles.readPickedFile")(function* (sender: number, token: string, path: string) {
  const claim = dispatch({ type: "read.requested", sender, token, path })

  if (claim?.type !== "read") return yield* Effect.fail(rejection(claim))

  // ...
  if (settled?.type === "resolve" || (settled?.type === "reject" && settled.reason === "read-failed"))
    return yield* exit

  return yield* Effect.fail(rejection(settled))
}),`,
  },
  {
    id: 'matcheffect-that-just-re-fails',
    project: 'distilled',
    // https://github.com/alchemy-run/distilled/blob/f0bcff8e57a4347fa0de39f2a8dac4dc8298cdf6/packages/stripe/src/protocol.ts#L320-L325
    why: 'A matchEffect whose failure branch just re-fails is flatMap.',
    slop: `): Effect.Effect<unknown, DecodeError> =>
  Effect.matchEffect(response.text, {
    // A body read that fails (reset or abort mid-body) fails the call with
    // its \`HttpClientError\`.
    onFailure: (error) => Effect.fail(error),
    onSuccess: (read): Effect.Effect<unknown, DecodeError> => {
      // ...`,
    fixed: `): Effect.Effect<unknown, DecodeError> =>
  Effect.flatMap(response.text, (read): Effect.Effect<unknown, DecodeError> => {
    // ...`,
  },
  {
    id: 'ternary-on-tag-inside-maperror',
    project: 'opencode',
    // https://github.com/anomalyco/opencode/blob/81e5d488bcc24575cf27c8fd5754b70f598ff27b/packages/server/src/handlers/voice.ts#L34-L42
    why: 'A ternary on _tag inside mapError instead of catchTags.',
    slop: `const transport = yield* voice
  .session(request.payload)
  .pipe(
    Effect.mapError((error) =>
      error._tag === "Voice.InvalidRequestError"
        ? new InvalidRequestError({ message: error.message })
        : new ServiceUnavailableError({ message: error.message, service: error.service }),
    ),
  )`,
    fixed: `const transport = yield* voice.session(request.payload).pipe(
  Effect.catchTags({
    "Voice.InvalidRequestError": (error) => Effect.fail(new InvalidRequestError({ message: error.message })),
    "Voice.UnavailableError": (error) =>
      Effect.fail(new ServiceUnavailableError({ message: error.message, service: error.service })),
  }),
)`,
  },
  {
    id: 'maperror-that-throws-away-the-decode-error',
    project: 'humanlayer',
    // https://github.com/humanlayer/effect-channels/blob/9b7480304ca4bc04af64d5a2e15043a361ab9877/packages/slack/src/SlackWebhookProvider.ts#L56-L61
    why: 'Each mapError throws away the decode error that says what failed.',
    slop: `const jsonBody = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(bodyText).pipe(
  Effect.mapError(() => WebhookPayloadInvalidError.make({ reason: 'invalid_json' })),
)
const envelope = yield* Schema.decodeUnknownEffect(SlackWebhookEnvelope)(jsonBody).pipe(
  Effect.mapError(() => WebhookPayloadInvalidError.make({ reason: 'invalid_envelope' })),
)`,
    fixed: `// WebhookPayloadInvalidError gains \`cause: Schema.Defect()\`
const jsonBody = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(bodyText).pipe(
  Effect.mapError((cause) => WebhookPayloadInvalidError.make({ reason: 'invalid_json', cause })),
)
const envelope = yield* Schema.decodeUnknownEffect(SlackWebhookEnvelope)(jsonBody).pipe(
  Effect.mapError((cause) => WebhookPayloadInvalidError.make({ reason: 'invalid_envelope', cause })),
)`,
  },
  {
    id: 'json-parse-a-cast-then-array-isarray',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/prisma/src/Website/Artifact.ts#L196-L203
    why: 'Casts parsed JSON, then re-validates it with Array.isArray and typeof.',
    slop: `const text = yield* fs.readFileString(manifest);
const parsed = yield* Effect.try(() => JSON.parse(text) as { files?: unknown });
if (
  !Array.isArray(parsed.files) ||
  !parsed.files.every((file): file is string => typeof file === "string")
) {
  return yield* fail(\`Invalid Next.js trace manifest: \${manifest}\`);
}`,
    fixed: `const TraceManifest = Schema.fromJsonString(Schema.Struct({ files: Schema.Array(Schema.String) }));
// ...
const text = yield* fs.readFileString(manifest);
const parsed = yield* Schema.decodeEffect(TraceManifest)(text).pipe(
  Effect.catchTag("SchemaError", () => fail(\`Invalid Next.js trace manifest: \${manifest}\`)),
);`,
  },
  {
    id: 'squash-the-cause-then-instanceof',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/ui/src/implementation/dashboard/browser-approval.tsx#L41-L56
    why: 'Squashes the Cause, then instanceof-ladders errors it already knows.',
    slop: `const failureMessage = (cause: Cause.Cause<BrowserApprovalFailure>) => {
  const error = Cause.squash(cause);
  return error instanceof ToolRunApprovalRefused
    ? \`\${error.description} \${error.recovery.action}\`
    : error instanceof BrowserApprovalFailed
      ? Match.value(error.reason).pipe(
          Match.when("unauthorized", () => "Sign in again to review this request."),
          // ...
          Match.exhaustive,
        )
      : "Cannot load this request. Try again.";
};`,
    fixed: `const failureMessage = (cause: Cause.Cause<BrowserApprovalFailure>) =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => "Cannot load this request. Try again.",
    onSome: Match.valueTags({
      ToolRunApprovalRefused: (error) => \`\${error.description} \${error.recovery.action}\`,
      BrowserApprovalFailed: (error) =>
        Match.value(error.reason).pipe(
          Match.when("unauthorized", () => "Sign in again to review this request."),
          // ...
          Match.exhaustive,
        ),
    }),
  });`,
  },
] as const satisfies ReadonlyArray<Snippet>;

export type SnippetId = (typeof snippets)[number]['id'];
