# Step 11: `/gate-setup` in native mode and the reload into mod mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 11 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

- No file: preview and `write` unchanged, plus a line that writing switches from native to baseline mode in every repo.
- Native file: preview and `add` refuse with how to switch (remove `"base": "native"`, then `/gate-setup add`); `write`'s "config exists" refusal says the same instead of pointing to `add` alone.
- `NOT_SET_UP` (add without a file) gets a native text.
- A `/gate-setup` reload switches active repo profiles off and revokes their subagent assignments and pending records.

## WHERE

- `plugin/hooks/setup.ts`, `plugin/hooks/commands.ts` (`replaceConfig`), `plugin/hooks/register.ts` (`reloadAfterWrite`)
- Tests: `tests/setup.test.ts`, `tests/fixtures/setup/inputs.ts` (a native-file load), `tests/commands-state.test.ts`; kit `plugin/tests/gate.test.ts` setup rows or `plugin/tests/native.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// setup.ts
const SWITCH_TO_BASELINE =
  "Writing this file switches mode-gate from native mode to baseline mode in every repo: Bash that no baseline or active-profile rule allows will ask.";
const nativeFile = (path: string): string =>
  `${path} sets "base": "native", which has no baseline. To switch, remove "base": "native", then run /gate-setup add.`;
const NOT_SET_UP = "No config yet (native mode): run /gate-setup write to create one.";

// commands.ts
/** Stores a fresh load after /gate-setup wrote the file; repo profiles, native-only, are switched off. */
export function replaceConfig(gate: GateState | undefined, config: LoadResult): LoadedGate;
```

## HOW

- `runSetup`, after the load-failed and read checks:
  - `isNative = load.setUp && load.base === "native"`
  - write with `load.setUp`: refusal `isNative ? nativeFile(path) : "A config exists at <path>: run /gate-setup add to merge into it."`
  - preview or add with `isNative`: refusal `nativeFile(path)`
- `notes()`: add `SWITCH_TO_BASELINE` when `ctx.mode === "write"` (no file; a native file never gets there).
- `replaceConfig`: drop `repoProfiles` and remove their names from `active`. The reload always ends in mod mode or a failed load (write creates a file without `base`; add is refused on a native file), so no mode comparison is needed.
- `register.ts` `reloadAfterWrite`: `transact($, (g) => { const after = replaceConfig(g, config); return { gate: g === undefined ? after : revoke(after, switchedOff(g, after)), message: "" }; })`.

## ALGORITHM

```text
replaceConfig(gate, config):
  base = gate ?? initial()
  repo = keys(base.repoProfiles ?? {})
  return { ...base without repoProfiles, config, active: base.active minus repo }
```

## DATA

`setup.ts` uses `load.base` (type `BaseMode`, imported as a type from `./policy`; do not name anything `Mode` there besides the existing local type).

## Tests (write first)

- No file preview: contains `SWITCH_TO_BASELINE`.
- Native file: preview and `add` refuse with `nativeFile`; `write` refuses with `nativeFile`, not the add-only text.
- `add` without a file → new `NOT_SET_UP` text.
- `replaceConfig` drops snapshots and their active names; other active names stay.
- Kit: native session with an active repo profile assigned to a subagent; `/gate-setup write` (no file before) → band `mode-gate: baseline + …` without the repo profile, and the subagent's assignment no longer lists it. Same after `add` on a file switched to mod by hand.

## Checks and commit

`npm run format`, `npm run check`. README and CHANGELOG: `/gate-setup` in native mode.

Commit: `feat(setup): handle native mode in /gate-setup`
