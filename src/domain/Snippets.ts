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
    id: 'promise-effect-promise',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/mcp-auth/src/implementation/node-database.ts#L22-L76
    why: 'Wraps each Promise in an Effect, then runs it straight back.',
    slop: `init: () => Effect.runPromise(Effect.void),
// ...
commitTransaction: (connection) =>
  Effect.runPromise(
    Effect.promise(() => connection.executeQuery(CompiledQuery.raw("commit"))).pipe(
      Effect.asVoid,
    ),
  ),`,
    fixed: `init: async () => {},
// ...
commitTransaction: async (connection) => {
  await connection.executeQuery(CompiledQuery.raw("commit"));
},`,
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
    id: 'as-any-four-times-in-two-lines',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/domain/src/Story.ts#L814-L818
    why: 'Four `as any` casts on a value already narrowed to object.',
    slop: `const tag = typeof (value as any)._tag === "string" ? ((value as any)._tag as string) : undefined;
if (depth > 1) return tag ?? "{…}";
const fields = Object.keys(value)
  .filter((key) => key !== "_tag")
  .map((key) => \`\${key}: \${brief((value as any)[key], depth + 1)}\`);`,
    fixed: `const HasTag = Schema.Struct({ _tag: Schema.String });
// ...
const tag = Schema.is(HasTag)(value) ? value._tag : undefined;
// ...
const fields = Object.entries(value)
  .filter(([key]) => key !== "_tag")
  .map(([key, field]) => \`\${key}: \${brief(field, depth + 1)}\`);`,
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
    id: 'json-parse-as-typeof-checks',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/packages/apps-host/src/node/control-plane.ts#L601-L609
    why: 'JSON.parse, a cast and typeof checks: a hand-rolled schema.',
    slop: `try {
  const message = JSON.parse(text) as { readonly id?: unknown; readonly method?: unknown };
  return typeof message.method === "string" &&
    (typeof message.id === "string" || typeof message.id === "number")
    ? message.id
    : undefined;
} catch {
  return undefined;
}`,
    fixed: `const AwaitedRequest = Schema.fromJsonString(
  Schema.Struct({ id: Schema.Union([Schema.String, Schema.Number]), method: Schema.String }),
);
// ...
return Option.getOrUndefined(
  Option.map(Schema.decodeUnknownOption(AwaitedRequest)(text), (message) => message.id),
);`,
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
    id: 'narrows-with-in-then-casts-anyway',
    project: 'alchemy',
    // https://github.com/alchemy-run/alchemy/blob/9c58f00589c84d7e254e1232872f0c0cf94dfacc/packages/aws/src/StepFunctions/Asl/simulate.ts#L72-L82
    why: 'Narrows with `in`, then casts anyway. Twice.',
    slop: `const errorNameOf = (failure: unknown): string => {
  if (isFailStateFailure(failure)) return failure.error;
  if (
    typeof failure === "object" &&
    failure !== null &&
    "_tag" in failure &&
    typeof (failure as { _tag: unknown })._tag === "string"
  ) {
    return (failure as { _tag: string })._tag;
  }
  return "States.TaskFailed";`,
    fixed: `const HasTag = Schema.Struct({ _tag: Schema.String });
// ...
if (Schema.is(HasTag)(failure)) return failure._tag;`,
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
  ? yield* Schema.decodeUnknownEffect(ErrorBody)(bodyText).pipe(
      Effect.mapError(() => new ParseError({ message: \`Failed to parse error JSON body: \${errorBody(operation, bodyText)}\` })),
    )
  : {};`,
  },
  {
    id: 'nested-ternary-on-tag-inside-maperror',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/packages/source-control-github/src/server/GitHubCredentials.ts#L189-L200
    why: 'Nested ternary on _tag, plus instanceof, instead of Match.',
    slop: `Effect.mapError((error) =>
  error._tag === "VcsProcessSpawnError" &&
  error.cause instanceof PlatformError.PlatformError &&
  error.cause.reason._tag === "NotFound"
    ? new GitHubCliMissingError({ host })
    : // gh exits non-zero with "no oauth token" when it has no login for the host.
      error._tag === "VcsProcessExitError"
      ? new GitHubNotSignedInError({ host, ...(account === undefined ? {} : { account }) })
      : error._tag === "VcsProcessTimeoutError"
        ? new GitHubCliTimeoutError({ host, timeoutMs: error.timeoutMs, cause: error })
        : new GitHubCliFailedError({ host, cause: error }),
),`,
    fixed: `Effect.mapError((error) =>
  Match.value(error).pipe(
    Match.when(
      { _tag: "VcsProcessSpawnError", cause: { reason: { _tag: "NotFound" } } },
      () => new GitHubCliMissingError({ host }),
    ),
    Match.tag("VcsProcessExitError", () => new GitHubNotSignedInError({ host, ...(account === undefined ? {} : { account }) })),
    Match.tag("VcsProcessTimeoutError", (e) => new GitHubCliTimeoutError({ host, timeoutMs: e.timeoutMs, cause: e })),
    Match.orElse((cause) => new GitHubCliFailedError({ host, cause })),
  ),
),`,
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
    id: 'if-else-if-ladder-on-tag',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/packages/provider-acp/src/server/adapter.ts#L7783-L7797
    why: 'An if/else ladder on _tag where Match.tag exists.',
    slop: `if (event._tag === "ToolCallUpdated") {
  yield* emitTool(context, event.toolCall, undefined, event.rawPayload);
} else if (event._tag === "PlanUpdated") {
  yield* emitPlan(context, event.payload, update.sessionUpdate !== "plan");
} else if (event._tag === "NoticeReceived") {
  yield* emitNotice(context, event);
} else if (event._tag === "UnknownUpdate") {
  yield* emitTool(context, {
    // ...
  });
}`,
    fixed: `yield* Match.value(event).pipe(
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
);`,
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
    id: 'unwrapping-option-by-hand',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/apps/server/src/process/agentScope.ts#L191-L214
    why: 'Unwraps Option by checking _tag by hand.',
    slop: `]).pipe(Effect.map((result) => result._tag === "Some" && result.value.code === 0));
// ...
if (result._tag === "Some" && result.value.code === 0) return true;
yield* Effect.logWarning("Could not set resource limits on an agents slice", {
  slice,
  properties,
  stderr: result._tag === "Some" ? result.value.stderr.trim() : undefined,
});`,
    fixed: `]).pipe(Effect.map(Option.exists((result) => result.code === 0)));
// ...
if (Option.exists(result, (r) => r.code === 0)) return true;
yield* Effect.logWarning("Could not set resource limits on an agents slice", {
  slice,
  properties,
  stderr: Option.getOrUndefined(Option.map(result, (r) => r.stderr.trim())),
});`,
  },
  {
    id: 'a-generator-to-return-a-constant',
    project: 't3code',
    // https://github.com/pingdotgg/t3code/blob/d6923c86c686d0c6e5ee7bd07c02b255e8ebb04c/apps/server/src/workflows/Workflows.ts#L225-L239
    why: 'A generator and a tracing span just to return a constant.',
    slop: `list: Effect.fn("Workflows.list")(function* () {
  return yield* Effect.succeed<ReadonlyArray<WorkflowStore.WorkflowRun>>([]);
}),
about: Effect.fn("Workflows.about")(function* () {
  return yield* Effect.succeed({ runs: [], questions: [] });
}),
// ...
deliver: Effect.fn("Workflows.deliver")(function* () {
  return yield* Effect.succeed(Option.none<{ readonly runId: string }>());
}),`,
    fixed: `list: () => Effect.succeed<ReadonlyArray<WorkflowStore.WorkflowRun>>([]),
about: () => Effect.succeed({ runs: [], questions: [] }),
// ...
deliver: () => Effect.succeed(Option.none<{ readonly runId: string }>()),`,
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
    fixed: `function* (rawHttpBaseUrl: unknown): Effect.fn.Return<string, SshHttpBridgeError> {
  const baseUrl = yield* Schema.decodeUnknownEffect(Schema.URLFromString)(rawHttpBaseUrl).pipe(
    Effect.mapError((cause) => new SshHttpBridgeError({ message: "Invalid SSH forwarded http base URL.", cause })),
  );
  if (!isLoopbackHostname(baseUrl.hostname)) {
    return yield* new SshHttpBridgeError({ message: "SSH desktop bridge only supports loopback forwarded URLs." });
  }
  return baseUrl.toString();
},`,
  },
  {
    id: 'hand-rolled-sleep',
    project: 'executor',
    // https://github.com/UsefulSoftwareCo/executor/blob/dbebd7fea38bf46bbb5b0fd76e48a09913f2f31e/apps/hosted/cloud/src/infrastructure/workflows.ts#L54-L60
    why: 'Hand-rolled setTimeout sleep; Effect.sleep exists and works with TestClock.',
    slop: `const sleep =
  late === undefined
    ? call
    : Effect.andThen(
        Effect.promise(() => new Promise((settle) => setTimeout(settle, late))),
        call,
      );`,
    fixed: `const sleep = late === undefined ? call : Effect.andThen(Effect.sleep(late), call);`,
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
