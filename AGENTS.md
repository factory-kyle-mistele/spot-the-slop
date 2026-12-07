# Spot the Slop

A live audience game for Kyle's Effect Days talk: players judge Effect snippets as slop or not on their phones.

## Commands

```sh
pnpm install     # also installs the git hooks (vp config)
pnpm check       # format check, lint (oxlint + anti-slop + @effect/tsgo + type check on tsrs), tests. Run before finishing any change.
pnpm check:full  # check plus the paid Jev rules and the integrity check
pnpm dev         # alchemy dev: Worker and Durable Object in local workerd, Vite dev server for the frontend
pnpm alchemy deploy --stage prod   # deploy to Cloudflare. Ask Kyle first.
pnpm alchemy destroy --stage prod  # tear down the prod stage. Ask Kyle first.
```

`pnpm deploy` and `pnpm destroy` are not this project's commands: `pnpm deploy` is pnpm's own workspace command and never
reaches Alchemy. Always run Alchemy through `pnpm alchemy`.

## Layout

- `alchemy.run.ts`: the Alchemy stack (Worker, Durable Object, Vite website).
- `src/`: Worker and Durable Object code, all Effect.
- `web/`: the frontend (Vite root), built with Effect UI (`@effect/ui`, `@effect/ui-kit`), pinned to a pkg.pr.new snapshot because it is not on npm yet.
- `test/`: tests (`@effect/vitest`).
- `tools/oxlint/anti-slop`, `tools/oxlint/oxlint-plugin-jev`: vendored lint rules from K-Mistele/anti-slop (see `UPSTREAM.md`). Lint and fmt skip them.

## Hooks and CI

- Pre-commit (`.vite-hooks/pre-commit`, `staged` in `vite.config.ts`): format and the free lint rules on staged files.
- Pre-push: `pnpm check` and `pnpm integrity`.
- CI (`.github/workflows/ci.yml`): `pnpm check` and `pnpm integrity`. No Jev rules in hooks or CI, since they cost money.
- Never bypass hooks with `--no-verify`.

## Rules

- Use the `effect-program-design` skill (`.factory/skills/`) for all Effect code.
- Lint treats every anti-slop and `@effect/tsgo` rule as an error. Fix the code; don't disable the rule.
- Import Effect modules as namespaces: `import * as Effect from 'effect/Effect'`.
- Every snippet's idiomatic version must be real Effect that type checks. Never invent APIs.
