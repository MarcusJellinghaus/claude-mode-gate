# Step 7: wiring core in register.ts and the race test

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_7.md`) test-first. It wires steps 1–6 into `plugin/hooks/register.ts`: the loader helper, the one state writer, the `gate-on` and `gate-status` handlers and the `session.end` reset. Use the mcp-workspace tools for every file and git operation. Learn the kit API from the `declare module 'claude-code/testing'` section of the laid engine types (`plugin/.claude-plugin/types/claude-code/index.d.ts`). Write the race test first, then the wiring. Run `npm run format`, `npm run check` and `npm run plugin:test`. Commit once with `git_commit` and `paths`, using `feat(register): add the gate state writer, /gate-on and /gate-status wiring`.

## WHERE

- `plugin/hooks/register.ts`: `GATE_REF`, `loadDeps`, `transact`, the `session.end` hook and the `command.run` hooks for `gate-on` and `gate-status`.
- `plugin/hooks/commands.ts`: add `failureText(command)`, the `.catch` text, with one vitest row in `tests/commands-state.test.ts`. It sits here, not in step 8, because this step's `.catch` handlers return it. Also export the `Outcome` interface from step 2: `register.ts` is its first user outside the file (step 1's export rule).
- New `plugin/tests/harness.ts`. It is not named `*.test.ts`, so the kit does not run it.
- New `plugin/tests/gate.test.ts`.
- `tests/repo-structure.test.ts`: grep checks (see Tests). They sit here because this step introduces the `update` import, `transact` and `GATE_REF` they guard.

`session.end` sits here, not in step 8, because the mirror race case needs the reset. The commands are not registered until step 8 (`session.start`), so nothing changes for the user yet, and README and CHANGELOG follow in step 8.

## WHAT

```ts
import type { Register } from "claude-code";
import { update } from "claude-code"; // the module's only runtime import from claude-code
import { failureText, gateOn, reset, statusText, withConfig } from "./commands";
import type { GateState, Outcome } from "./commands";
import { loadConfig } from "./config";
import type { LoadDeps } from "./config";

const GATE_REF = { plugin: "mode-gate", key: "gate" } as const;

async function loadDeps($): Promise<LoadDeps>; // the one loader helper; Draft 12 reuses it
async function transact($, step: (g: GateState | undefined) => Outcome): Promise<string>;
export const register: Register = (on) => {
  /* session.end, command.run gate-on, command.run gate-status */
};
```

Type `$` with the engine's own type for a hook's `$`, as the `Register` declarations name it.

## HOW

- `loadDeps($)` builds the inputs to `loadConfig`:
  - **`env`:** five literal calls, `await $.env.get("MODE_GATE_PROFILES")` and so on, never a loop. `env` is built directly from them: `ModeGateEnv` types each name as `?: string | undefined`, so an unset variable can stay `undefined`.
  - **`untrustedEnv`:** for `source` `"project"` and then `"local"`, run `$.settings.read({ source })` and take the five names present in its `env` object (via `Object.hasOwn`). If either read rejects, all five names are untrusted.
  - **`readFile`:** `async (p) => ((await $.fs.exists(p)) ? $.fs.read(p) : undefined)`.
  - **`cwd`:** `await $.session.root()`, never `cwd()`.
- `transact`: `let message = ""`, then `await update($, GATE_REF, (g) => { const o = step(g); message = o.message; return o.gate; })`, then `return message`. `fn` is pure and synchronous.
- **`session.end`:** `transact($, (g) => ({ gate: reset(g), message: "" }))`, then `return next(e)`. The `.catch` returns `next(e)`. There is no `loadDeps`, no file read and no `loadConfig`.
- **`command.run` `{ command: "gate-on" }`:**
  - Run `config = await loadConfig(await loadDeps($))`.
  - Then `text = await transact($, (g) => gateOn(withConfig(g, config), e.args, e.origin.kind))`.
  - Return `{ text }`. The `.catch` returns `{ text: failureText("gate-on") }`.
- **`command.run` `{ command: "gate-status" }`:** the same load, then `transact($, (g) => { const lg = withConfig(g, config); return { gate: lg, message: statusText(lg) }; })`. The `.catch` returns `{ text: failureText("gate-status") }`.
- Nothing is kept in module variables. `GATE_REF` is a constant.

## ALGORITHM (the race the first test proves)

```text
/gate-status starts: its loadConfig awaits fs.read (held pending)
/gate-on git-write runs fully: own load, update(withConfig + gateOn) → active [git-write], config set
release the held fs.read; /gate-status's update hands fn the fresh gate (config present)
withConfig keeps the stored config; statusText renders; update writes the same active
assert: active == [git-write], config set
```

The mirror case, in the issue's order:

```text
/gate-status starts: its loadConfig awaits fs.read (held pending)
/gate-on git-write runs fully → active [git-write], config set
session.end (reason clear) runs → active [], config absent
release the held fs.read; /gate-status's update hands fn the reset value
withConfig sets only config; active stays []
assert: active == [] after the load finishes, and no state.set recorded after the reset holds git-write
```

So no stale copy taken before the reset is written back.

## DATA

- `{ text }` for `gate-on` and `gate-status`.
- `session.end` returns `next(e)`.

## Tests

### `plugin/tests/harness.ts`

One helper wires the test's `on`. It answers `session.root`, `settings.read`, `fs.exists`, `fs.read` and `command.register` (recording each spec), plus `env.get` with its own hook that records each `e.name` and answers `{ value }` from a variables map (not `mock.env`: it registers a plain `env.get` hook, a second one on the test's `on` throws, and it cannot report the names asked for), and the `next(e)` bottoms of `session.start` and `session.end`. It records each `state.set` of `gate`, then returns `next(e)`, so the kit still stores the write and tests can see the state. Only the forced-miss fallback answers `{ isSet: false, version }` instead. A `seed` option (a partial `GateState`) lets a test start from keys nothing in this issue writes (`assignments`, `pending`, `seenIds`, `logFailing`): the recorder rewrites the first write of `gate` with `next({ ...e, value: { ...e.value, ...seed } })` and passes every later write through unchanged, so the seed cannot come back after a reset. The engine types allow this ("`value` is a hook's to rewrite"). Step 8 uses it; this step's tests do not. Each answer can be overridden: held, rejecting, left unanswered, or answered per call with different file content. Answers use the `{ value }` wrapper. `$.command.run` passes `origin` and `presentation`, and `session.end` passes `reason`, `sessionId` and `resume`. Step 8 reuses it unchanged where it can.

### `plugin/tests/gate.test.ts`, in this order

1. **The race test and its mirror** (see ALGORITHM). These are the first wiring tests. The fallback, used only if the kit cannot hold an `fs.read` or run two `$.command.run` calls at once, is a forced-miss test: a `state.set` hook lets a competing write through `next` on the first call and answers `{ isSet: false, version }` for ours, and the test checks that `update` retries on the fresh value and converges.
2. **Command output:** `/gate-on git-write` returns the `commands.ts` message as `{ text }`, and the recorded state holds the new `active`.
3. **`.catch` for `gate-on` and `gate-status`:** leave `session.root` unanswered. Each handler returns its failure `{ text }`, and `active` and `config` are unchanged.
4. **Unset `headless` reads as false:** with no `session.start` run, `/gate-on git-write` with origin `{ kind: "sdk" }` switches `git-write` on (the recorded state holds it in `active`). Step 2's pure `mayToggle` rows stay as they are. If the kit fires `session.start` by itself, test this case on the pure level instead (`gateOn(withConfig(undefined, cfg), "git-write", "sdk")` switches it on) and note it in the test; owner decision A stays for the normal path.

### `tests/repo-structure.test.ts`

Grep checks that `plugin/hooks/register.ts`:

- is the only file under `plugin/hooks/` with a runtime `import { … } from "claude-code"`, and that import names only `update`;
- has no `$.state.set`, `$.store` or `$.tool.register`;
- uses the `"mode-gate"` and `"gate"` literals only in `GATE_REF`.

## Preconditions

Each check below that fails means: write one line to `pr_info/.blocked.txt` naming it, and stop. Leave the work uncommitted.

- The module loads with the `update` import, and `update` is defined at run time (the kit tests can load the module, and `npm run plugin:validate` does not report it).
- `plugin:validate` still lists `mode-gate.gate` once `register.ts` uses `update($, GATE_REF, …)`.
- `update` converges in the race test (or in the forced-miss fallback). Never replace it with a hand-written `set(…, { ifVersion })` loop.
- The forced-miss fallback can be set up when the race cannot. If neither can, the issue asks for a live check under After merge.
- The kit passes the given `origin` through `$.command.run`. If every kit `/gate-on` is refused, the kit is ignoring it.
- The kit raises `command.run` for a command that no `session.start` registered. If it does not, write one line to `pr_info/.blocked.txt` naming it, and stop (the harness answers `command.register`, so moving the registration here would not change what the kit raises).

## Checks

`npm run format`, `npm run check` and `npm run plugin:test` pass, and `plugin:test` runs at least one test.
