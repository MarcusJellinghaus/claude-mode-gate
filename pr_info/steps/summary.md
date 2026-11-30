# Summary: session state and /gate-on, /gate-off, /gate-status, /gate-check (#6)

Issue #6 (Draft 04 of the plan in #16). This adds the per-session `gate` state and the four commands that switch profiles and show the state. The logic sits in a new pure module, `plugin/hooks/commands.ts`. `plugin/hooks/register.ts` stays thin wiring.

## Preconditions (checked in step 1)

- #12 (Draft 10) has merged: the plugin lives in `plugin/` (`plugin/hooks/`, `plugin/types/`, `plugin/tests/`), and `npm run plugin:test` exists.
- #56 has merged: `plugin/hooks/baseline.ts` is gone and the `loadConfig` result carries a not-set-up signal.
- This branch is rebased onto that `main`.

All paths below assume #12's layout.

## Architectural and design changes

### New pure module `plugin/hooks/commands.ts`

- It owns the `GateState` type, the shape of `$.state` key `gate` for plugin `mode-gate`.
- It imports only types from `policy.ts` and `config.ts`. It uses no `$` and does no I/O, and a new dependency-cruiser rule enforces this.
- Every transition is a pure `gate → { gate, message }` function, so the tests are tables:
  - `start(gate, config | undefined, headless)` covers all three `session.start` paths: a full start, a hot reload (headless only) and a rejected load or the `.catch` path (headless only).
  - `reset(gate)` builds the state from a whitelist: `{ active: [], started: true }` plus the kept `logFailing` and `headless`. Every other key is absent by construction.
  - `withConfig(gate, config)` is the lazy load. It sets `config` only while it is absent and never touches `started`.
  - `gateOn` and `gateOff` take the gate, the raw `args` and `origin.kind` as a plain `string`. On any error they return `active` unchanged.
- Text functions: `statusText(gate)` and `checkReport(result)`. `checkReport` returns `{ text, exitCode }`.
- Export rule: a symbol is exported only in the step that gives it a user outside `commands.ts` (step 1 states the rule), so `npm run deadcode` passes at every step. `LoadedGate`, `Report` and the helpers stay internal, and `Outcome` is exported in step 7.
- Shared helpers:
  - `parseNames` splits on whitespace and drops duplicates.
  - `mayToggle(kind, headless)` is the origin allowlist.
  - `findProfile` is the only lookup, via `Object.hasOwn`.
  - `notSetUp(result)` is the one place that reads #56's signal.
  - `line(label, names)` returns nothing for an empty list, so empty lines drop out.
  - `issueLine` renders error and warning lines.
  - `failureText(command)` is the `.catch` text.

### Thin wiring in `plugin/hooks/register.ts`

Two helpers and six hooks.

- **`loadDeps($)`** builds `LoadDeps` from these sources:
  - five literal `$.env.get` calls;
  - `untrustedEnv` from the `env` key of the project and local settings (all five names when a read rejects);
  - an `$.fs` reader (`exists`, then `read`);
  - `cwd` from `$.session.root()`.
- **`transact($, step)`** is the only writer of `gate`. It calls `update($, GATE_REF, fn)`, where `fn` runs `step` on the value it is handed and the message comes from the last call. `update` is the module's first runtime import from `claude-code`. Only `register.ts` imports it.
- **`session.start`** registers the four commands (`immediate: true`), loads the config with a rejection caught, then calls `transact(start)` and returns `next(e)`. Its `.catch` writes `headless` through `transact` and returns `next(e)`.
- **`session.end`** calls `transact(reset)`, then returns `next(e)`. It reads no files.
- **`command.run` for `gate-on`, `gate-off` and `gate-status`:**
  - Each handler loads the config, then makes one `transact` with `transition(withConfig(g, loaded))`.
  - Loading on every call removes the "is it loaded?" branch. `withConfig` never overwrites a stored config, so edits still apply only after a reset.
  - Each `.catch` returns `{ text }` and changes nothing.
- **`command.run` for `gate-check`** returns `checkReport(await loadConfig(...))` and writes no state. Its `.catch` returns `{ text, exitCode: 1 }`.

### Contracts and docs

- `plugin/types/index.d.ts` declares `PluginState["mode-gate"].gate`. The engine requires a self-contained contract (no import), so the file holds a `ModeGate`-prefixed copy of `GateState` and the types it carries; the originals in `commands.ts`, `config.ts` and `policy.ts` stay the ones code imports. `plugin/.claude-plugin/plugin.json` names the file in `"types"`. A one-line `expectTypeOf` test, enforced by `npm run typecheck`, asserts that the declared type equals `GateState`, so a copy that drifts or degrades to `any` fails the build (`skipLibCheck` stays on, so nothing else checks the contract).
- `docs/design.md` gets these updates:
  - the `update` write rule and the `$.session.root()` sentence;
  - the return shape of `commands.ts` (the new `gate` plus a message);
  - the origin allowlist;
  - the Events row for `session.start`;
  - the Draft 04 "Impact on the drafts" row;
  - the `session.start` `.catch` exception in Failure and Security model;
  - the known limits for Draft 13's `SECURITY.md`;
  - the contract copy in the TypeScript bullet.
- `docs/mods-api-notes.md` claim 10 gets the contract findings of the 2026-11-30 probes (step 9).
- `.claude/CLAUDE.md` and `docs/architecture/architecture.md` get the contract-copy rule (step 6).

## Simplifications chosen (all requirements kept)

- One `transact` helper writes for every hook, and one `start` function covers every `session.start` path.
- `reset` keeps fields by whitelist.
- Command handlers always load the config. That costs one file read per user command, which is negligible.
- `/gate-check` writes no state.
- One kit harness (`plugin/tests/harness.ts`) answers the `$` calls the kit leaves to tests.
- The vitest tables live in fixtures files, split per command, as the `config-*.test.ts` files do. That keeps each file under the 600-line limit.

## Files

Created:

- `plugin/hooks/commands.ts`
- `tests/commands-fixtures.ts` (builders: `LoadResult` ok, failed and not set up; the `git-write` profile with Draft 09's rules)
- `tests/commands-state.test.ts`, `tests/commands-gate-on.test.ts`, `tests/commands-gate-off.test.ts`, `tests/commands-status.test.ts`, `tests/commands-check.test.ts`, `tests/commands-types.test.ts`
- `tests/fixtures/readme-gate-on.txt`, `tests/fixtures/readme-gate-off.txt`, `tests/fixtures/readme-gate-status.txt`
- `plugin/tests/harness.ts` and `plugin/tests/gate.test.ts` (kit wiring tests)

Modified:

- `plugin/hooks/config.ts` (type-only exports: `LoadResult` in step 1, `Issue` in step 4)
- `plugin/hooks/register.ts`
- `plugin/types/index.d.ts`, `plugin/.claude-plugin/plugin.json`
- `plugin/tests/smoke.test.ts` (comment, or removed)
- `vitest.config.ts`, `stryker.config.json`, `.dependency-cruiser.cjs`, `knip.json` (entry added in step 1, removed in step 8), `.gitattributes`
- `tests/repo-structure.test.ts` (grep checks)
- `docs/architecture/architecture.md`, `.claude/CLAUDE.md`, `docs/design.md`, `docs/mods-api-notes.md`, `README.md`, `CHANGELOG.md`

## Steps (one commit each)

1. State type and the start, reset and lazy-load transitions, plus the module's gates.
2. `/gate-on` transition: parsing, the origin check, texts and fixture.
3. `/gate-off` transition: texts and fixture.
4. `/gate-status` text and fixture.
5. `/gate-check` report and `exitCode`.
6. The `PluginState` contract and the type-level test.
7. Wiring core in `register.ts`: `loadDeps`, `transact`, `session.end`, the `gate-on` and `gate-status` handlers with their `.catch`, `failureText`, and the kit harness. The race test and its mirror come first.
8. Remaining wiring: `session.start`, the `gate-off` and `gate-check` handlers, the other kit tests, the repo-structure grep checks, the knip cleanup, plus README and CHANGELOG.
9. The `docs/design.md` updates and the contract findings in `docs/mods-api-notes.md`.

## Proposed texts for the items "decided test-first"

These follow the pinned style. Each line is separated by `\n`, with no trailing newline.

- **Origin refusal:** `Not switched: /gate-on works only from the prompt (origin <kind>). Nothing changed.` A headless `sdk` origin reads `(headless run)` instead of `(origin sdk)`. `/gate-off` uses the same text with its own name.
- **`/gate-on` usage:** `Usage: /gate-on <profile>...` then `Available: <names>`.
- **`/gate-on` errors:** `Unknown: <names>` and/or `Reserved: <names>`, then `Available: <names>`, then `Nothing switched on.`
- **Proposal note:** `<names>: project profiles in .mode-gate.json are proposals; copy them into your user config to use them.`
- **`/gate-on` when not set up:** `Not set up: run /gate-setup`.
- **`/gate-on` with an invalid config:** `Config failed to load, nothing switched on. Run /gate-check.`
- **`/gate-off` usage:** `Usage: /gate-off <profile>... | all` then `Active: <names|none>`.
- **`/gate-off` with unknown names:** `Unknown: <names>`, then `Active: <names|none>`, then `Nothing switched off.`
- **`/gate-off` when not set up and nothing is active:** `Nothing is active (not set up — run /gate-setup)`.
- **`/gate-check`, first line:**
  - valid: `Config: <configPath> (valid)`;
  - failed: `Config: <configPath> (failed)` (`unknown path` when undefined);
  - not set up: `Config: <configPath> (not set up — run /gate-setup)`.

  `Error:` and `Warning:` lines follow, or `Warnings: none`. On a valid config only, a last line `Proposals: <names>` is added when any exist.

- **`.catch` text:** `mode-gate: /<command> failed, nothing changed.`
