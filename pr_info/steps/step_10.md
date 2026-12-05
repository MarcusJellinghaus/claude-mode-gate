# Step 10: start profiles again after `/clear` in native mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 10 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

In native mode the `MODE_GATE_PROFILES` start profiles are active again after `/clear`, from the first config load after the reset, also after several `/clear`s in a row. The mode of the config loaded after the reset governs. Mod mode is unchanged. No new state field.

## Precondition

A started gate without a stored config exists only after `reset()`: `start()` without a config leaves `started: false`, and every other writer starts from `initial()`. If a test or code path shows another way to reach `started: true` without `config`, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- `plugin/hooks/commands.ts` (`withConfig`)
- Tests: `tests/commands-state.test.ts` (or `tests/commands-native.test.ts`); kit reset rows in `plugin/tests/native.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

```ts
/**
 * The lazy load: a stored config wins. A started gate without one has been reset (/clear), so a
 * native config switches its start profiles on again.
 */
export function withConfig(gate: GateState | undefined, config: LoadResult): LoadedGate;
```

## HOW

`loadedGate`, `/gate-on`, `/gate-off` and `/gate-status` already store the first load through `withConfig`, so nothing in `register.ts` changes.

## ALGORITHM

```text
if gate has config: return gate (same object)
base = gate ?? initial()
if base.started and modeOf(config) == native:
  active = base.active + config.startProfiles not already in it
return { ...base, config, active }
```

## DATA

After `/clear` and a native load with `startProfiles: ["git-write"]`: `active: ["git-write"]`.

## Tests (write first)

- `withConfig(reset(g), nativeWithStart)` → start profiles active.
- `reset(reset(g))` then load → active.
- `withConfig(reset(g), modWithStart)` → `active: []` (file switched to mod before the reload; and mod mode generally).
- `withConfig(initial-like unstarted gate, nativeWithStart)` → `active` unchanged (only `start()` applies them there).
- A loaded gate comes back as the same object.
- Kit: no file, `MODE_GATE_PROFILES=git-write`, `/clear` (`clear` input), then a tool call → band `mode-gate: native + git-write`; two `/clear`s with no call between → same.

## Checks and commit

`npm run format`, `npm run check`. README and CHANGELOG: start profiles return after `/clear` in native mode.

Commit: `feat(commands): reapply start profiles after /clear in native mode`
