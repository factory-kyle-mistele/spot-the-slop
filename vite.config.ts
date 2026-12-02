import * as Arr from 'effect/Array';
import * as Record from 'effect/Record';
import * as Struct from 'effect/Struct';

import { presets } from '@effect/tsgo/oxlint-presets';
import { defineConfig } from 'vite-plus';

import {
  effectJevPluginName,
  effectSourceJevRules,
  effectTestJevRules,
} from './tools/oxlint/anti-slop/jev/effect-rules.ts';
import { martinFowlerJevPluginName, martinFowlerJevRules } from './tools/oxlint/anti-slop/martinfowler/jev-rules.ts';

const ignorePatterns = [
  '.agent/**',
  '.agents/**',
  '.claude/**',
  '.codex/**',
  '.continue/**',
  '.cursor/**',
  '.factory/**',
  '.gemini/**',
  '.opencode/**',
  '.pi/**',
  '.roo/**',
  '.windsurf/**',
  '.alchemy/**',
  'tools/oxlint/anti-slop/**',
  'tools/oxlint/oxlint-plugin-jev/**',
];

const effectTsgoPresets = Record.values(presets);

const effectTsgoRules = Record.fromEntries(
  Arr.map(
    Arr.flatMap(effectTsgoPresets, (preset) => Struct.keys(preset.rules ?? {})),
    (rule) => [rule, 'error'] as const,
  ),
);

const testFiles = ['**/*.test.*', '**/*.spec.*', '**/test/**', '**/tests/**', '**/__tests__/**'];

// Jev rules ask a decision model about each file, so they cost money. `pnpm lint` strips the credentials and they
// skip; `pnpm lint:full` keeps them.
const effectSourceJev = Record.fromEntries(
  Arr.map(effectSourceJevRules, (rule) => [`${effectJevPluginName}/${rule.id}`, 'error'] as const),
);

const effectTestJev = Record.fromEntries(
  Arr.map(effectTestJevRules, (rule) => [`${effectJevPluginName}/${rule.id}`, 'error'] as const),
);

const martinFowlerJev = Record.fromEntries(
  Arr.map(martinFowlerJevRules, (rule) => [`${martinFowlerJevPluginName}/${rule.id}`, 'warn'] as const),
);

const off = (rules: Record.ReadonlyRecord<string, 'error' | 'warn'>) => Record.map(rules, () => 'off' as const);

export default defineConfig({
  staged: {
    // The commit hook runs the free rules only: without the decision-model keys, the Jev rules skip.
    '*': 'env -u TYPESAFE_API_KEY -u TYPESAFE_AI_API_KEY -u FACTORY_API_KEY -u AI_GATEWAY_API_KEY -u VERCEL_OIDC_TOKEN -u CI effect-tsgo --tsrs-lint vp check --fix',
  },
  fmt: {
    ignorePatterns,
    printWidth: 120,
    singleQuote: true,
  },
  lint: {
    extends: effectTsgoPresets,
    ignorePatterns,
    jsPlugins: [
      { name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
      { name: 'anti-slop', specifier: './tools/oxlint/anti-slop/index.ts' },
      { name: 'anti-slop-effect', specifier: './tools/oxlint/anti-slop/effect/index.ts' },
      { name: 'anti-slop-martinfowler', specifier: './tools/oxlint/anti-slop/martinfowler/index.ts' },
      { name: 'landmines', specifier: './tools/oxlint/anti-slop/plugins/landmines.ts' },
      { name: 'ai-guard', specifier: './tools/oxlint/anti-slop/plugins/ai-guard.ts' },
      { name: 'enfect', specifier: './tools/oxlint/anti-slop/plugins/enfect.ts' },
      { name: 'effect', specifier: './tools/oxlint/anti-slop/plugins/effect.ts' },
      { name: effectJevPluginName, specifier: './tools/oxlint/anti-slop/jev/plugin.ts' },
      { name: martinFowlerJevPluginName, specifier: './tools/oxlint/anti-slop/martinfowler/jev-plugin.ts' },
    ],
    options: { typeAware: true, typeCheck: true },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',

      ...effectTsgoRules,
      'effecttsgo/missing-pipeable-signature': 'off',
      // Alchemy's Worker and Durable Object handlers are typed on effect/http, which Effect marks unstable.
      'effecttsgo/unstable-api-usage': 'off',
      'effecttsgo/api-stability-leak': 'off',

      'oxc/no-accumulating-spread': 'error',
      complexity: ['warn', { max: 15 }],
      'typescript/no-non-null-assertion': 'error',

      'anti-slop/max-ternary-depth': ['error', { maxDepth: 2 }],
      'anti-slop/no-array-filter-map': 'error',
      'anti-slop/no-chained-type-assertions': 'error',
      'anti-slop/no-conditional-spread': 'error',
      'anti-slop/no-dev-env-branch': 'error',
      'anti-slop/no-disabled-type-assertion-rules': 'error',
      'anti-slop/no-instanceof': 'error',
      'anti-slop/no-known-value-widening': 'error',
      'anti-slop/no-module-mocking': 'error',
      'anti-slop/no-object-parameters': 'error',
      'anti-slop/no-reduce-accumulator-copy': 'error',
      'anti-slop/no-reflect-apply': 'error',
      'anti-slop/no-reflect-get': 'error',
      'anti-slop/no-reprovide-ambient-service': 'error',
      'anti-slop/no-runtime-typeof': 'error',
      'anti-slop/no-shape-in-symbol-names': 'error',
      'anti-slop/no-unknown-parameters': 'error',
      'anti-slop/no-unknown-returns': 'error',
      'anti-slop/no-unknown-type-aliases': 'error',
      'anti-slop/no-unsafe-dictionary-type': 'error',
      'anti-slop/no-widen-then-assert': 'error',
      'anti-slop/require-readable-spacing': 'error',
      'anti-slop/require-safety-comment-for-type-assertion': 'error',

      'landmines/strict-msw': 'error',
      'landmines/no-fixed-sleep': 'error',
      'landmines/no-unsignaled-poll': 'error',
      'landmines/no-flake-masking': 'error',

      'ai-guard/no-placeholder-implementation': 'error',
      'ai-guard/no-test-env-branch': 'error',
      'ai-guard/no-tautological-assertion': 'error',
      'ai-guard/no-assertionless-test': 'error',
      'ai-guard/no-undeclared-import': 'error',
      'ai-guard/no-silent-fallback': 'error',

      'anti-slop-effect/no-manual-effect-error-tag': 'error',
      'anti-slop-effect/no-manual-tag-comparison': 'error',
      'anti-slop-effect/no-manual-tagged-construction': 'error',
      'anti-slop-effect/no-manual-tagged-type': 'error',
      'anti-slop-effect/no-ordie-in-service-construction': 'error',
      'anti-slop-effect/no-service-constructor-imports': 'error',
      'anti-slop-effect/no-service-parameters': 'error',
      'anti-slop-effect/no-static-effect-service-forwarders': 'error',
      'anti-slop-effect/no-test-code-in-src': 'error',
      'anti-slop-effect/no-unbounded-retry': 'error',
      'anti-slop-effect/prefer-effect-match': 'error',
      'anti-slop-effect/prefer-tagged-error-handling': 'error',
      'anti-slop-effect/prefer-yield-service': 'error',
      'anti-slop-effect/require-cause-when-narrowing': 'error',
      'anti-slop-effect/require-operation-span': 'error',
      'anti-slop-effect/require-service-make-layer': 'error',
      'anti-slop-effect/stream-large-files': 'error',
      'anti-slop-effect/throw-in-effect-gen': 'error',

      'effect/noAliasTestLayer': 'error',
      'effect/noEagerAcquire': 'error',
      'effect/noManagedRuntimeInEffect': 'error',
      'effect/noPerCallCacheConstruction': 'error',
      'effect/noPointFreeLog': 'error',
      'effect/noRunCollectOnUnboundedStream': 'error',
      'effect/noSilentCatchAll': 'error',
      'effect/noUnboundedConcurrency': 'error',
      'effect/requireSuppressionReason': 'error',
      'effect/requireForceKillAfter': 'error',

      'enfect/effect-promise-vs-trypromise': 'error',
      'enfect/prefer-redacted-config': 'error',
      'enfect/avoid-option-getorthrow': 'error',
      'enfect/effect-run-in-body': 'error',
      'enfect/no-cause-in-http-response': 'error',
      'enfect/no-effect-ignore-then-as': 'error',
      'enfect/avoid-expect-in-if': 'error',
      'enfect/yield-in-for-loop': 'warn',
      'enfect/prefer-duration-constructors': 'error',
      'enfect/avoid-mutable-state': 'error',
      'enfect/prefer-option-over-null': 'error',

      // Smells are prompts to look, so they warn.
      'anti-slop-martinfowler/global-data': 'warn',
      'anti-slop-martinfowler/long-function': 'warn',
      'anti-slop-martinfowler/long-parameter-list': 'warn',
      'anti-slop-martinfowler/loops': 'warn',
      'anti-slop-martinfowler/mutable-data': 'warn',
      'anti-slop-martinfowler/mysterious-name': 'warn',
      'anti-slop-martinfowler/repeated-switches': 'warn',

      ...effectSourceJev,
      ...off(effectTestJev),
      ...martinFowlerJev,
    },
    overrides: [
      {
        // Tests throw inside Effect generators, run Effects, and fan out fixtures on purpose.
        files: testFiles,
        rules: {
          complexity: 'off',
          'anti-slop-effect/throw-in-effect-gen': 'off',
          'effect/noUnboundedConcurrency': 'off',
          'enfect/effect-promise-vs-trypromise': 'off',
          'enfect/avoid-option-getorthrow': 'off',
          'enfect/effect-run-in-body': 'off',
          ...off(effectSourceJev),
          ...off(martinFowlerJev),
          ...effectTestJev,
        },
      },
    ],
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
