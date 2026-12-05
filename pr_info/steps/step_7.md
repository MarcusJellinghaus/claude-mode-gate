# Step 7: no-file load with built-ins and start profiles

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 7 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

Without a user file the loader returns the built-in profiles, the project proposals and the `MODE_GATE_PROFILES` start profiles that name a built-in, through the same path as a file. `/gate-on` no longer refuses with "Not set up": built-in profiles switch on in native mode. `start()` already applies `startProfiles`.

## WHERE

- `plugin/hooks/config.ts`, `plugin/hooks/commands.ts`
- Tests: `tests/config-not-set-up.test.ts` (rows now expect built-ins, proposals, start profiles and the unknown-profile warning), `tests/config-start-profiles.test.ts`, `tests/config-native.test.ts`, `tests/config-hints.test.ts` (no-file rows), `tests/commands-gate-on.test.ts`, `tests/commands-state.test.ts`, `tests/commands-fixtures.ts` (`notSetUpResult` takes `profiles`, `proposals`, `startProfiles`); kit `plugin/tests/native.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

- `config.ts`: delete the `notSetUp(...)` early return and function. A missing default file sets `noFile = true` and the load continues: cross-layer findings, proposals, start profiles. `ResultParts` gains `setUp: boolean` (it has `base` since step 3); `buildResult` uses it, and `loadConfig` passes `base: "native"` for no file.
- `commands.ts`: delete `NOT_SET_UP` and the `if (notSetUp(result))` branch of `gateOn`.

## HOW

`loadConfig` keeps "an earlier error wins over no file": with an error the result is the failed one, as today. `MODE_GATE_CONFIG` naming a missing file stays an error.

## ALGORITHM

```text
read user file
missing && explicit MODE_GATE_CONFIG -> error (unchanged)
noFile = missing && !explicit
base = noFile ? "native" : (user.base ?? "mod")
... crossLayerFindings, loadProposals, parseStartProfiles (unchanged)
buildResult({ ..., setUp: !noFile, base })   // start names filtered against profiles, unknown -> warning
```

## DATA

No file, `MODE_GATE_PROFILES=git-write` → `{ ok: true, setUp: false, base: "native", config: { baseline: empty, profiles: { "git-write": ... }, proposals, redirectHints: {} }, configPath, logDir: "<root>/logs", startProfiles: ["git-write"], warnings: [] }`.

## Tests (write first)

- No file → built-in profiles, proposals from `.mode-gate.json`, `startProfiles` from built-in names; a name of a repo profile or an unknown name → the existing unknown-profile warning, nothing started.
- A repo-set `MODE_GATE_PROFILES` → ignored with the existing warning.
- `tests/config-hints.test.ts`: its no-file rows expect the `buildResult` shape (`setUp: false`, `base: "native"`, built-in profiles, proposals, `redirectHints: {}`, `logDir` `<root>/logs`) instead of the old `notSetUp` result.
- `/gate-on git-write` with no file → switched on; the effective set holds it (decide through `effectiveSet(effectiveInput(...))` allows `git add x` in native mode).
- `start()` with a no-file result applies its start profiles.
- Kit: no file, `MODE_GATE_PROFILES=git-write` → band `mode-gate: native + git-write`.

## Checks and commit

`npm run format`, `npm run check`. README: native mode has the built-ins and `MODE_GATE_PROFILES`; a start profile is not a baseline (unbound subagents and engine forks get only its deny and ask lists, `/gate-off all` switches it off). CHANGELOG: same.

Commit: `feat(config): load built-ins and start profiles without a user file`
