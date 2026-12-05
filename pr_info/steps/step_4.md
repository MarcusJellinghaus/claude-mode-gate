# Step 4: path guards and redirect hints by mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 4 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

`checkPaths` takes the mode instead of `setUp`. In native mode it drops risky-file asks before ranking (so the `.mode-gate.json` ask cannot lose a tie), and a cannot-verify result is a deny. `redirectHint` has a native reason. `commands.ts` gets `modeOf`, the one reader of the mode.

For a session without a user file this is behaviour-neutral until step 5: `modeOf` gives native, which keeps the cannot-verify deny, and `gate.ts`'s `notSetUpDecision` still drops every guard ask.

## WHERE

- `plugin/hooks/guards.ts`, `plugin/hooks/commands.ts`, `plugin/hooks/register.ts`
- Tests: new `tests/guards-native.test.ts`; `tests/guards-fixtures.ts`, `tests/guards-verify.test.ts`, `tests/guards-hints.test.ts`, `tests/guards.test.ts`, `tests/guards-containment.test.ts` (replace `setUp: true` with `mode: "mod"`, `setUp: false` with `mode: "native"`), `tests/commands-live.test.ts` or `tests/commands-state.test.ts` for `modeOf`.

## WHAT

```ts
// commands.ts
/** The base mode a stored or fresh load runs in; a failed or pre-native load is mod, the stricter side. */
export function modeOf(result: LoadResult): BaseMode;

// guards.ts
export function checkPaths(input: {
  targets: readonly PathTarget[];
  asks: readonly PathHit[];
  ctx: GuardContext;
  mode: BaseMode;
}): PathHit | undefined;

export function redirectHint(
  command: string | undefined,
  userHints?: Readonly<Record<string, string>>,
  mode?: BaseMode,
): string | undefined;
```

- Native reason: `WHY_NATIVE = "an active profile's ask rule holds this Bash command"`; mod keeps `WHY`.

## HOW

- `commands.ts`: `import type { BaseMode, Profile, RuleSet } from "./policy"`.
- `guards.ts`: `import type { BaseMode, Call, Decision, GuardResult } from "./policy"`.
- `register.ts`: `pathGuard($, call, mode, config)` with `mode = modeOf(g.config)`; `guardList` passes it through (keep its `setUp` parameter for the assignment check until step 5); `depsFor` calls `redirectHint(command, hints, modeOf(gate.config))`.

## ALGORITHM

```text
keep(result) = mode == mod or result.kind == deny or result === PROJECT_FILE_ASK
rankTarget: hits = hitsOf(form, bases).filter(keep)   // before ranking
field asks (input.asks) and cannot-verify (rank 2) are always kept
best = highest rank, first on a tie
if best.rank == 2 and mode == native: kind = deny
```

## DATA

`modeOf`: `result.ok && result.base === "native" ? "native" : "mod"`. A stored result without `base` → `"mod"`.

## Tests (write first, `tests/guards-native.test.ts`)

- Native: a protected-path deny (`.claude/settings.json`, config file, log file) → deny.
- Native: risky paths (`package.json`, `scripts/x`, `.git/config`, `.claude/CLAUDE.md`, `.npmrc`) → undefined.
- Native: `.mode-gate.json` → the ask.
- Native: `move_file` from `scripts/x` to `.mode-gate.json` → the `.mode-gate.json` ask. Mod: an ask (either).
- Native: a cannot-verify spelling (`\\?\C:\x`, `C:x`) → deny; mod → ask.
- Native: a missing path field (field ask) → that ask.
- `redirectHint("cat x", {}, "native")` starts with the native reason; mod unchanged.
- `modeOf`: native ok → native; mod ok → mod; failed → mod; ok without `base` (cast) → mod.

## Checks and commit

`npm run format`, `npm run check` (95% coverage on `guards.ts` and `commands.ts`). No README/CHANGELOG change: only a `"base": "native"` file behaves differently (its risky-file asks drop while decisions still run in mod mode), and the `base` key stays undocumented until step 5 completes native mode.

Commit: `feat(guards): check paths and hints by base mode`
