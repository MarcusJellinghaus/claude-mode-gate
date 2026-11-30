# Step 1: state type, start, reset and lazy-load transitions, and the module's gates

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) test-first. Use the mcp-workspace tools for every file and git operation (`.claude/CLAUDE.md`). Write the failing tests, then the code, then run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(commands): add gate state and start, reset and lazy-load transitions`.

## Preconditions

Each check below that fails means: write one line to `pr_info/.blocked.txt` naming it, and stop.

- `plugin/hooks/config.ts` exists, so #12 (the `plugin/` layout) has merged and this branch contains it.
- `plugin/hooks/baseline.ts` does not exist, and the `loadConfig` result type in `plugin/hooks/config.ts` carries a not-set-up signal (#56).
- The not-set-up result can be told apart from a valid config. If #56 modelled it differently, adapt; block only if it cannot be told apart.

## WHERE

- `plugin/hooks/config.ts`: add `export` to the `type LoadResult` declaration. This is a type-only change. `Issue` is exported in step 4, where `issueLine` first uses it, so knip reports no unused export in steps 1–3.
- New `plugin/hooks/commands.ts`.
- New `tests/commands-fixtures.ts` and `tests/commands-state.test.ts`.
- `vitest.config.ts`: add `plugin/hooks/commands.ts` to `coverage.include`.
- `stryker.config.json`: add `plugin/hooks/commands.ts` to `mutate`.
- `.dependency-cruiser.cjs`: two rules, following the data-file rules.
- `knip.json`: not needed. `npm run deadcode` passed without a `commands.ts` entry, so none was added.
- `docs/architecture/architecture.md`: a Modules row and a Rules bullet. `.claude/CLAUDE.md`: an "Architecture rules" bullet.

**Export rule (every step):** knip reports an export that only its own file uses, because `knip.json` does not set `ignoreExportsUsedInFile`. So every new export must have a named user outside its file in the same step: a test, a fixture, or another module. Keep everything else internal (the root `tsconfig.json` emits no declarations, so an exported function may use an internal type). `npm run deadcode` must then pass at every step.

## WHAT

```ts
import type { LoadResult } from "./config";

export interface GateState {
  config?: LoadResult;
  active: string[];
  started: boolean;
  headless?: boolean;
  logFailing?: boolean;
  seenIds?: string[];
  assignments?: Record<string, unknown>;
  pending?: Record<string, unknown>;
}
type LoadedGate = GateState & { config: LoadResult }; // internal: nothing outside commands.ts needs it

export function start(
  gate: GateState | undefined,
  config: LoadResult | undefined,
  headless: boolean,
): GateState;
export function reset(gate: GateState | undefined): GateState;
export function withConfig(gate: GateState | undefined, config: LoadResult): LoadedGate;
export function notSetUp(result: LoadResult): boolean; // the one reader of #56's signal
```

Users outside the file: `tests/commands-fixtures.ts` types its gate builders with `GateState`, and `tests/commands-state.test.ts` calls `start`, `reset`, `withConfig` and `notSetUp`.

`Issue` is not exported yet (step 4 exports it). The fixtures type their issue lists through `LoadResult`, for example `Extract<LoadResult, { ok: false }>["errors"]`.

## ALGORITHM

```text
start(g, config, headless):
  base = g ?? { active: [], started: false }
  if base.started or config is undefined: return { ...base, headless }
  return { ...base, config, active: [], started: true, headless }
reset(g): return { active: [], started: true, ...pick(g, "logFailing", "headless") }
withConfig(g, config): base = g ?? { active: [], started: false }; return base.config ? base : { ...base, config }
```

`pick` copies only the keys that are present, because `exactOptionalPropertyTypes` forbids an explicit `undefined`.

## DATA

- The initial state is `{ active: [], started: false }`.
- After the first start it is `{ config, active: [], started: true, headless }`, with no other keys.
- There is no session id and no project root field.

## Tests (`tests/commands-state.test.ts`, tables)

- A first start with `headless` true, and again with `headless` false, gives exactly the keys `config`, `active`, `started` and `headless`.
- A start with `config` undefined (a rejected load) sets only `headless`: `started` stays false and `config` stays unset.
- A start with `ok: false` or a not-set-up result still completes: `started` is true and `config` holds that result.
- A hot reload (`started` true) keeps `active`, `assignments` and `pending`, updates `headless`, and keeps the old `config`.
- `reset` from a full state (every field set) empties `active` and leaves out `config`, `assignments`, `pending` and `seenIds` (checked with `Object.keys`). It sets `started` to true and keeps `logFailing` and `headless`. `reset(undefined)` gives `{ active: [], started: true }`.
- `withConfig(undefined, c)` gives `{ active: [], started: false, config: c }`. It never changes `started`, and it never overwrites an existing `config` (the newer one wins).
- `notSetUp` is true for the not-set-up result and false for an ok and a failed result.
- An unset `headless` reads as false. Step 2's `mayToggle` rows own that case at the pure level (`sdk` with `headless` unset is allowed), and step 7 adds one kit test. This step only checks that nothing sets `headless` except `start`.

`tests/commands-fixtures.ts` provides:

- `okResult({ profiles?, proposals?, baseline?, warnings?, configPath? })`, `failedResult({ errors, warnings?, configPath? })` and `notSetUpResult({ warnings?, configPath? })`, each built as #56's shape requires;
- `gitWrite`, a `Profile` with the description `Commit and push with git` and the allow rules `Bash(git add *)`, `Bash(git commit *)`, `Bash(git checkout -b *)` and `Bash(git push)`, with `raw` set as `config.ts` sets it.
- an `okResult` default with a baseline of 3 allow, 1 ask and 1 deny rules and `configPath` `/home/me/.config/mode-gate/config.json`, which step 4's pinned fixture uses.

## Dependency-cruiser rules

```js
{ name: "commands-imports-only-policy-and-config", severity: "error",
  from: { path: "^plugin/hooks/commands\\.ts$" }, to: { pathNot: "^plugin/hooks/(policy|config)\\.ts$" } },
{ name: "commands-imports-only-types", severity: "error",
  from: { path: "^plugin/hooks/commands\\.ts$" }, to: { dependencyTypesNot: ["type-only"] } },
```

Copy the path style #12 left in `.dependency-cruiser.cjs`.

## Docs

The architecture rule text is: "`plugin/hooks/commands.ts` is pure: it imports only types from `policy.ts` and `config.ts`, and uses no `$`. It holds the `gate` state type, the transitions and the command texts."

## Checks

- `npm run test:coverage` reaches 95% on `commands.ts`, and still on the other listed modules.
- `npm run check` passes.
