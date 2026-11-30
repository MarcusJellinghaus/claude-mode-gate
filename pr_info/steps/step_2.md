# Step 2: `engines` in `plugin.json` and the `check:manifests` rule

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) only. Step 1's `scripts/claude-version.mjs` exists. TDD: extend `tests/check-manifests.test.ts` first and see it fail, then change `scripts/check-manifests.mjs` and `plugin.json`, then the docs. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit.

## WHERE

- `plugin/.claude-plugin/plugin.json`
- `scripts/check-manifests.mjs`
- `tests/check-manifests.test.ts`
- `README.md`, `CHANGELOG.md`, `docs/design.md` (Assumptions, the "Supported Claude Code version" line)

## WHAT

- `plugin.json`: add `"engines": { "claude-code": ">=2.1.326" }`.
- `check-manifests.mjs`:
  - `Manifest` typedef gains `engines?: unknown, devDependencies?: unknown`.
  - New `function engineProblems({ plugin, pkg })` returning `string[]`, added to `findManifestProblems`.
  - `const ENGINES_HONOURED = "2.1.323";` (the first version that honours `engines`).

## HOW

- Import `atLeast` and `floorOf` from `./claude-version.mjs`, and `pinnedVersion` from `./lay-types.mjs` (cast `pkg` to its parameter type in JSDoc).
- When `pkg` is `undefined` (it failed to load and is reported already), skip the pin comparison.

## ALGORITHM

```text
floor = floorOf(plugin?.engines)
if floor undefined → [MALFORMED]
problems = []
if !atLeast(floor, ENGINES_HONOURED) → push TOO_LOW
if pkg defined: pin = pinnedVersion(pkg); if pin undefined or !atLeast(pin, floor) → push ABOVE_PIN
return problems
```

## DATA

Messages:

- MALFORMED: `plugin.json: "engines" must set "claude-code" to ">=<major>.<minor>.<patch>"`
- TOO_LOW: `plugin.json: Claude Code floor ${floor} is below 2.1.323, the first version that honours "engines"`
- ABOVE_PIN: `plugin.json: Claude Code floor ${floor} is above the version pinned in package.json (${shown(pin)})`

## Tests (`tests/check-manifests.test.ts`)

- `valid()` gains `plugin.engines = { "claude-code": ">=2.1.326" }` and `pkg.devDependencies = { "@anthropic-ai/claude-code": "2.1.332" }`; the existing tests keep passing.
- New rows: engines missing; `claude-code` missing; malformed (`>=2.1`, `>=2.1.326 <3.0.0`, `>=2.1.326 || >=3.0.0`, `2.1.326`) → MALFORMED. Floor `2.1.322` → TOO_LOW; floor `2.1.323` passes. Floor above the pin (`>=2.1.333`) → ABOVE_PIN; floor equal to the pin passes; no pin in `pkg` → ABOVE_PIN with `(none)`.

## Docs

- `README.md`: one line under the status paragraph: `Requires Claude Code 2.1.326 or newer.`
- `CHANGELOG.md` (Unreleased): `plugin.json` declares the supported Claude Code range, `>=2.1.326` with no upper bound; `check:manifests` fails when it is missing, not `>=<major>.<minor>.<patch>`, below 2.1.323 or above the `package.json` pin.
- `docs/design.md`, Assumptions: replace "Supported Claude Code version: exactly the version pinned in `package.json` …" with: the supported versions are 2.1.326 and newer, declared as `engines["claude-code"]` in `plugin.json` (honoured from 2.1.323; no upper bound, which would switch the mod off at every update); the pin in `package.json` is the version the repo's gates run on. Keep the spike sentence.

## Commit

`feat(manifest): declare a Claude Code floor in plugin.json and check it`
Paths: `plugin/.claude-plugin/plugin.json`, `scripts/check-manifests.mjs`, `tests/check-manifests.test.ts`, `README.md`, `CHANGELOG.md`, `docs/design.md`.
