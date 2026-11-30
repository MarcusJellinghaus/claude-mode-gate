# Step 8: session.start, /gate-off and /gate-check wiring, plus README and CHANGELOG

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_8.md`) test-first. It finishes the wiring that step 7 began in `plugin/hooks/register.ts` and reuses step 7's `loadDeps`, `transact`, `GATE_REF` and `plugin/tests/harness.ts`, which it extends with a `seed` option. Use the mcp-workspace tools for every file and git operation. Write the kit tests first, then the wiring. Run `npm run format`, `npm run check` and `npm run plugin:test`. Commit once with `git_commit` and `paths`, using `feat(register): wire session start, /gate-off and /gate-check`.

## WHERE

- `plugin/hooks/register.ts`: `COMMANDS`, the `session.start` hook and the `command.run` hooks for `gate-off` and `gate-check`.
- `plugin/tests/harness.ts`: the `seed` option (see Tests).
- `plugin/tests/gate.test.ts`: the tests below, after step 7's.
- `plugin/tests/smoke.test.ts`: remove it once `gate.test.ts` has tests, or else drop its "Draft 12 adds the wiring tests" comment.
- `README.md`: a short "Commands" list (one line per command), and a new status line replacing "design stage, nothing is built yet". `CHANGELOG.md`: an entry under "Unreleased" for the four commands. Both go in this commit, which makes the commands visible to the user.

## WHAT

```ts
import type { CommandSpec } from "claude-code";
import { checkReport, gateOff, start } from "./commands"; // added to step 7's import

const COMMANDS: readonly CommandSpec[] = [
  {
    name: "gate-on",
    description: "Switch permission profiles on",
    argumentHint: "<profile>...",
    immediate: true,
  },
  {
    name: "gate-off",
    description: "Switch permission profiles off",
    argumentHint: "<profile>... | all",
    immediate: true,
  },
  {
    name: "gate-status",
    description: "Show the baseline, active profiles and config",
    immediate: true,
  },
  { name: "gate-check", description: "Validate the config without applying it", immediate: true },
];
```

## HOW

- **`session.start`:**
  - Run `$.command.register` for each of `COMMANDS`.
  - Then `config = await loadDeps($).then(loadConfig).catch(() => undefined)`.
  - Then `transact($, (g) => ({ gate: start(g, config, !e.isInteractive), message: "" }))`, then `return next(e)`.
  - Its `.catch`: `transact($, (g) => ({ gate: start(g, undefined, !e.isInteractive), message: "" })).then(() => next(e), () => next(e))`.
- **`command.run` `{ command: "gate-off" }`:** as step 7's `gate-on`, with `gateOff`. The `.catch` returns `{ text: failureText("gate-off") }`.
- **`command.run` `{ command: "gate-check" }`:** `checkReport(await loadConfig(await loadDeps($)))`, returned as `{ text, exitCode }`. It does not write state. The `.catch` returns `{ text: failureText("gate-check"), exitCode: 1 }`.
- Nothing is kept in module variables. `COMMANDS` is a constant.

## DATA

- `{ text }` for `gate-off`.
- `{ text, exitCode }` for `gate-check`, with `exitCode` 0 or 1.
- `session.start` returns `next(e)`.

## Tests

### `plugin/tests/harness.ts`: the `seed` option

Step 7's harness stays as it is, plus one option. A `seed` option (a partial `GateState`) lets a test start from keys nothing in this issue writes (`assignments`, `pending`, `seenIds`, `logFailing`): the recorder rewrites the first write of `gate` with `next({ ...e, value: { ...e.value, ...seed } })` and passes every later write through unchanged, so the seed cannot come back after a reset. The engine types allow this ("`value` is a hook's to rewrite"). Tests 2 and 3 use it.

### `plugin/tests/gate.test.ts`, after step 7's tests

1. **Initial state:** `session.start` with `isInteractive` true, and again with false, gives `active` `[]`, `started` true, `config` set and `headless` equal to `!isInteractive`. No other key is present. That an unset `headless` reads as false is tested by step 7's kit test and step 2's `mayToggle` rows, not here. If the kit fires `session.start` by itself, test the initial state on the pure level instead (step 1's `start(undefined, cfg, headless)` rows, for `headless` true and false) and note it in the test.
2. **Hot reload:** the harness `seed` puts `assignments` and `pending` into the first `session.start`'s write. A second `session.start` keeps `active` (switched on through `/gate-on`), `assignments` and `pending`, updates `headless` and registers the commands again.
3. **Reset:** one kit test per reason, `clear` and `other`, so neither reset starts from an already reset state. Each runs its own `session.start` with the harness `seed` putting `assignments`, `pending`, `seenIds` and `logFailing` into its write, then `/gate-on git-write` with origin `{ kind: "composer" }`, then the `session.end`. After it, `active` is empty, `config`, `assignments`, `pending` and `seenIds` are absent, `started` is true, and `logFailing` and `headless` are kept. No `fs.*` or `settings.read` call is seen during the reset, and the next `/gate-status` reloads the config.

   Fallback for tests 2 and 3: if the kit refuses the `seed` rewrite, drop the seeded keys from both tests and note in the test that step 1's pure `start` and `reset` rows cover them.

4. **Resumed session:** no profile switched on before the reset is active after it.
5. **Command registration:** the four commands are registered with `immediate: true`, a description, and an `argumentHint` on `gate-on` and `gate-off`. They are registered before any `fs.*` call, also when the load rejects or resolves with `ok: false`.
6. **Failed starts:**
   - a load that rejects (unanswered `session.root` inside the load) stores `headless`, leaves `started` false and leaves `config` unset;
   - a load with `ok: false` completes the start;
   - a rejecting `command.register` still stores `headless`, and the hook returns `next(e)`.
7. **Loader inputs:** the names the harness's `env.get` hook recorded are exactly the five literal names; `settings.read` with `project` and `local`; all five names untrusted when a read rejects; a missing file read as `undefined`; and `session.root` as `cwd`. Check each in `session.start`, in a lazy load (`/gate-status` after a reset) and in `/gate-check`.
8. **Lazy load does not overwrite:** after a reset, start a first `/gate-status` and hold its first `fs.read` (user file A). Run a second `/gate-status` whose load reads a different user file B and let it finish, so `gate.config` holds B. Release the first load. `gate.config` still holds B, checked through the recorded `state.set` values and the next `/gate-status` output.
9. **Command output:** `/gate-off` returns the `commands.ts` message as `{ text }` and the state holds the new `active`. `/gate-status` and `/gate-check` give the same output for a short list of full `PromptOrigin` objects defined in `plugin/tests/gate.test.ts`: `{ kind: "composer" }`, `{ kind: "sdk" }` after a `session.start` with `isInteractive` false (so `headless` is true), `{ kind: "plugin", name: "x" }`, and one unknown kind cast through `unknown`. The kit tests cannot import the vitest fixture `refusedKinds`, and its bare strings are not valid origins. The full origin list stays a pure-level concern (step 2's rows), since `statusText` and `checkReport` take no origin.
10. **`.catch` for `gate-off` and `gate-check`:** leave `session.root` unanswered. The handler returns the failure `{ text }` (with `exitCode` 1 for `/gate-check`), and `active` and `config` are unchanged.
11. **`/gate-check` exit codes:** `exitCode` is 1 for a user file with an error, 0 for a valid file and 0 when not set up.
12. **Config edits:** a user file changed after the load does not change `/gate-status` until a `session.end` reset.

Step 7's `tests/repo-structure.test.ts` grep checks must still pass with the new hooks.

Step 7's test 4 must still pass now that `session.start` is wired. If it fails because the kit raised a `session.start` by itself (a recorded `state.set` before the test's first `$` call), apply test 4's pure-level fallback.

## Checks

`npm run format`, `npm run check` and `npm run plugin:test` pass, and `plugin:test` runs at least one test.
