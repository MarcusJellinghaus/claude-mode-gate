# Step 7: wiring in register.ts with kit tests, plus README and CHANGELOG

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_7.md`) test-first. It wires steps 1–6 into `plugin/hooks/register.ts`. Use the mcp-workspace tools for every file and git operation. Learn the kit API from the `declare module 'claude-code/testing'` section of the laid engine types (`.claude-plugin/types/claude-code/index.d.ts`, or the `plugin/.claude-plugin/types/` copy after #12). Write the race test first, then the other kit tests, then the wiring. Run `npm run format`, `npm run check` and `npm run plugin:test`. Commit once with `git_commit` and `paths`, using `feat(register): wire session state and the gate commands`.

## WHERE

- `plugin/hooks/register.ts`: the wiring.
- `plugin/hooks/commands.ts`: add `failureText(command)`, the `.catch` text, with one vitest row in `tests/commands-state.test.ts`.
- New `plugin/tests/harness.ts`. It is not named `*.test.ts`, so the kit does not run it.
- New `plugin/tests/gate.test.ts`.
- `plugin/tests/smoke.test.ts`: remove it once `gate.test.ts` has tests, or else drop its "Draft 12 adds the wiring tests" comment.
- `knip.json`: remove the step 1 `commands.ts` entry if `npm run deadcode` passes without it.
- `tests/repo-structure.test.ts`: grep checks (see Tests).
- `README.md`: a short "Commands" list (one line per command), and a new status line replacing "design stage, nothing is built yet". `CHANGELOG.md`: an entry under "Unreleased" for the four commands.

## WHAT

```ts
import type { CommandSpec, Register } from "claude-code";
import { update } from "claude-code"; // the module's only runtime import from claude-code
import {
  checkReport,
  failureText,
  gateOff,
  gateOn,
  reset,
  start,
  statusText,
  withConfig,
} from "./commands";
import type { GateState, Outcome } from "./commands";
import { loadConfig } from "./config";
import type { LoadDeps } from "./config";

const GATE_REF = { plugin: "mode-gate", key: "gate" } as const;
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

async function loadDeps($): Promise<LoadDeps>; // the one loader helper; Draft 12 reuses it
async function transact($, step: (g: GateState | undefined) => Outcome): Promise<string>;
export const register: Register = (on) => {
  /* six registrations */
};
```

Type `$` with the engine's own type for a hook's `$`, as the `Register` declarations name it.

## HOW

- `loadDeps($)` builds the inputs to `loadConfig`:
  - **`env`:** five literal calls, `await $.env.get("MODE_GATE_PROFILES")` and so on, never a loop. Only defined values are kept, because of `exactOptionalPropertyTypes`.
  - **`untrustedEnv`:** for `source` `"project"` and then `"local"`, run `$.settings.read({ source })` and take the five names present in its `env` object (via `Object.hasOwn`). If either read rejects, all five names are untrusted.
  - **`readFile`:** `async (p) => ((await $.fs.exists(p)) ? $.fs.read(p) : undefined)`.
  - **`cwd`:** `await $.session.root()`, never `cwd()`.
- `transact`: `let message = ""`, then `await update($, GATE_REF, (g) => { const o = step(g); message = o.message; return o.gate; })`, then `return message`. `fn` is pure and synchronous.
- **`session.start`:**
  - Run `$.command.register` for each of `COMMANDS`.
  - Then `config = await loadDeps($).then(loadConfig).catch(() => undefined)`.
  - Then `transact($, (g) => ({ gate: start(g, config, !e.isInteractive), message: "" }))`, then `return next(e)`.
  - Its `.catch`: `transact($, (g) => ({ gate: start(g, undefined, !e.isInteractive), message: "" })).then(() => next(e), () => next(e))`.
- **`session.end`:** `transact($, (g) => ({ gate: reset(g), message: "" }))`, then `return next(e)`. The `.catch` returns `next(e)`. There is no `loadDeps`, no file read and no `loadConfig`.
- **`command.run` `{ command: "gate-on" }` and `{ command: "gate-off" }`:**
  - Run `config = await loadConfig(await loadDeps($))`.
  - Then `text = await transact($, (g) => gateOn(withConfig(g, config), e.args, e.origin.kind))`, using `gateOff` for `gate-off`.
  - Return `{ text }`. The `.catch` returns `{ text: failureText("gate-on") }`.
- **`command.run` `{ command: "gate-status" }`:** the same load, then `transact($, (g) => { const lg = withConfig(g, config); return { gate: lg, message: statusText(lg) }; })`. The `.catch` returns `{ text: failureText("gate-status") }`.
- **`command.run` `{ command: "gate-check" }`:** `checkReport(await loadConfig(await loadDeps($)))`, returned as `{ text, exitCode }`. It does not write state. The `.catch` returns `{ text: failureText("gate-check"), exitCode: 1 }`.
- Nothing is kept in module variables. `GATE_REF` and `COMMANDS` are constants.

## ALGORITHM (the race the first test proves)

```text
/gate-status starts: its loadConfig awaits fs.read (held pending)
/gate-on git-write runs fully: own load, update(withConfig + gateOn) → active [git-write], config set
release the held fs.read; /gate-status's update hands fn the fresh gate (config present)
withConfig keeps the stored config; statusText renders; update writes the same active
assert: active == [git-write], config set
```

The mirror case: `/gate-on` is held mid-load while `session.end` resets. `/gate-on` then finishes on the reset value, so the result is decided by `fn` and no stale copy is written back. The assertion is that `active` is empty after the reset. Order the steps so the reset lands after the `/gate-on` write, as the issue's criterion states.

## DATA

- `{ text }` for `gate-on`, `gate-off` and `gate-status`.
- `{ text, exitCode }` for `gate-check`, with `exitCode` 0 or 1.
- `session.start` and `session.end` return `next(e)`.

## Tests

### `plugin/tests/harness.ts`

One helper wires the test's `on`. It answers `session.root`, `settings.read`, `fs.exists`, `fs.read` and `command.register` (recording each spec), plus `env.get` through `mock.env`, and the `next(e)` bottoms of `session.start` and `session.end`. It records every `state.set` of `gate` so tests can see the state. Each answer can be overridden: held, rejecting or left unanswered. Answers use the `{ value }` wrapper. `$.command.run` passes `origin` and `presentation`, and `session.end` passes `reason`, `sessionId` and `resume`.

### `plugin/tests/gate.test.ts`, in this order

1. **The race test and its mirror** (see ALGORITHM). The fallback, used only if the kit cannot hold an `fs.read` or run two `$.command.run` calls at once, is a forced-miss test: a `state.set` hook lets a competing write through `next` on the first call and answers `{ isSet: false, version }` for ours, and the test checks that `update` retries on the fresh value and converges.
2. **Initial state:** `session.start` with `isInteractive` true, and again with false, gives `active` `[]`, `started` true, `config` set and `headless` equal to `!isInteractive`. No other key is present.
3. **Before `session.start`:** a hook with no `session.start` before it finds `headless` unset and reads it as false. Run `/gate-on` with origin `sdk` and check that it is accepted. If the kit fires `session.start` by itself, step 1's pure table covers this.
4. **Hot reload:** a second `session.start` keeps `active` (switched on through `/gate-on`), updates `headless` and registers the commands again.
5. **Reset:** `session.end` with reason `clear` and with one other reason empties `active` and leaves out `config`, `assignments`, `pending` and `seenIds`. `started` becomes true and `logFailing` and `headless` are kept. No `fs.*` or `settings.read` call is seen during the reset, and the next `/gate-status` reloads the config.
6. **Resumed session:** no profile switched on before the reset is active after it.
7. **Command registration:** the four commands are registered with `immediate: true`, a description, and an `argumentHint` on `gate-on` and `gate-off`. They are registered before any `fs.*` call, also when the load rejects or resolves with `ok: false`.
8. **Failed starts:**
   - a load that rejects (unanswered `session.root` inside the load) stores `headless`, leaves `started` false and leaves `config` unset;
   - a load with `ok: false` completes the start;
   - a rejecting `command.register` still stores `headless`, and the hook returns `next(e)`.
9. **Loader inputs:** exactly the five `env.get` names; `settings.read` with `project` and `local`; all five names untrusted when a read rejects; a missing file read as `undefined`; and `session.root` as `cwd`. Check each in `session.start`, in a lazy load (`/gate-status` after a reset) and in `/gate-check`.
10. **Lazy load does not overwrite:** while a `/gate-status` load is held, a test `state.set` stores a newer `config`. Releasing the load leaves the newer `config` in place.
11. **Command output:** `/gate-on` returns the `commands.ts` message as `{ text }` and the state holds the new `active`. `/gate-status` and `/gate-check` give the same output for origins `composer` and `channel`.
12. **`.catch` per handler:** for each of the four, leave `session.root` unanswered. The handler returns the failure `{ text }` (with `exitCode` 1 for `/gate-check`), and `active` and `config` are unchanged.
13. **`/gate-check` exit codes:** `exitCode` is 1 for a user file with an error, 0 for a valid file and 0 when not set up.
14. **Config edits:** a user file changed after the load does not change `/gate-status` until a `session.end` reset.

### `tests/repo-structure.test.ts`

Grep checks that `plugin/hooks/register.ts`:

- is the only file under `plugin/hooks/` with a runtime `import { … } from "claude-code"`, and that import names only `update`;
- has no `$.state.set`, `$.store` or `$.tool.register`;
- uses the `"mode-gate"` and `"gate"` literals only in `GATE_REF`.

## Preconditions

Each check below that fails means: write one line to `pr_info/.blocked.txt` naming it, and stop. Leave the work uncommitted.

- The module loads with the `update` import, and `update` is defined at run time (the kit tests can load the module, and `npm run plugin:validate` does not report it).
- `update` converges in the race test (or in the forced-miss fallback). Never replace it with a hand-written `set(…, { ifVersion })` loop.
- The forced-miss fallback can be set up when the race cannot. If neither can, the issue asks for a live check under After merge.
- The kit passes the given `origin` through `$.command.run`. If every kit `/gate-on` is refused, the kit is ignoring it.

## Checks

`npm run format`, `npm run check` and `npm run plugin:test` pass, and `plugin:test` runs at least one test.
