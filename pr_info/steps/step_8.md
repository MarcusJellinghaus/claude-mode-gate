# Step 8: the tool hooks in `register.ts`, the harness and the kit tests

See `pr_info/steps/summary.md` and issue #14: "Hooks in `register.ts` (thin wiring)", "Constraints & Rationale" (kit tests, `approver` at the floor, `tool.call` matcher), and the acceptance criteria under "Hooks (plugin test kit)".

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_8.md`). Implement only this step, test first: extend `plugin/tests/harness.ts`, write `plugin/tests/tool-hooks.test.ts` starting with the probe rows, watch them fail, then add `loadedGate` and the `tool.check` and `tool.call` registrations to `plugin/hooks/register.ts`. Honour every "blocked" check below. Update `README.md` and `CHANGELOG.md` in the same commit. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): gate tool.check and Bash tool.call through the shared path`. Then push with `git_push` and check the floor jobs as described at the end.

## WHERE

- `plugin/hooks/register.ts`
- `plugin/hooks/commands.ts`: `export` the existing `LoadedGate` type, now that `register.ts` imports it
- `knip.json`: if step 4 added `plugin/hooks/gate.ts` to `entry`, remove it again, so knip checks `gate.ts`'s exports once `register.ts` imports the module
- `plugin/tests/harness.ts`
- `plugin/tests/tool-hooks.test.ts` (new; `plugin/tests/gate.test.ts` keeps the state tests)
- `README.md`, `CHANGELOG.md`

## WHAT

`register.ts`:

```ts
import { answerOf, callFromToolCall, callFromToolCheck, catchAction, gateDecision } from "./gate";
import type { GateDeps } from "./gate";
import { availableProfiles, dropAllows, effectiveSet, notSetUp /* existing */ } from "./commands";
import type { LoadedGate } from "./commands";

// Loads the config once per gate: a stored config wins; never per call.
async function loadedGate($: EngineInterface): Promise<LoadedGate>;

function depsFor(gate: LoadedGate): GateDeps; // closures over the gate; guards [], redirectHint () => undefined
```

Harness, new `HarnessOptions` fields and log lines:

```ts
check?: (e: ToolCheckInput) => ToolCheckResult;   // bottom tool.check; default () => ({ decision: "allow" })
run?: (e: ToolCallInput) => ToolCallResult;       // bottom tool.run; default () => ({ result: "bottom: ran" })
// tool.check and tool.run push `tool.check <tool>` / `tool.run <tool>` to h.log
// no bottom tool.call hook and no `tool.call <tool>` log line (see below)
// add classic.PreToolUse / classic.PermissionRequest answers only if the probe rows need them
```

Why there is no bottom `tool.call` hook: the engine types put `tool.call` ahead of the permission check (`index.d.ts:4034`, `:19108`), and `classic.PreToolUse` runs beneath every plugin's `tool.call` hook and above the test's own (`:22098`). Build #3369 showed that in the kit (2.1.332) `$.tool.call` never reaches the test's own `tool.call` hook, with or without a matcher: `classic.PreToolUse` is raised and its `next` resolves `{}`. So `h.log` can never hold `tool.call <tool>`; no row asserts it. That the mod's own `tool.call` runs is shown by its results instead: a subagent Bash call comes back as the mod's `{ deny }` with no `tool.check Bash` in `h.log`. The tool's "execution" is answered at `tool.run`, behind the permission check, so `tool.run <tool>` in `h.log` shows that the call got through. Rows assert `tool.run <tool>` in `h.log`, not the exact `bottom: ran` result, unless probe row 3 shows the result comes back unchanged.

How the kit reports a refusal: a mod `tool.call` deny resolves as `{ deny }`. A `tool.check` refusal reached through `$.tool.call` resolves as the kit's own shape, `{ ref, result: "Error: …", text: "Permission to use Bash den…" }`, not `{ deny }`. Probe row 2 records where the mod's reason text appears in it.

## HOW

- **`loadedGate`:**
  - Read `$.state.get(GATE_REF)`. If `value?.config` is set, return `withConfig(value, value.config)`, which returns the same object typed as `LoadedGate`, so no cast is needed.
  - Otherwise `loadConfig(await loadDeps($))`, then `transact($, (g) => { loaded = withConfig(g, config); return { gate: loaded, message: "" }; })`, and return `loaded`. The closure keeps the value of the last retry. `transact` and its four callers stay unchanged.
- **`tool.check`**, registered with no matcher:
  - `const claude = await next(e)`. If `claude.decision === "deny"`, return `claude` at once.
  - `g = await loadedGate($)`.
  - Call `gateDecision({ call: callFromToolCheck(e), claude, ceiling: e.ceiling, setUp: !notSetUp(g.config), versionOk: g.versionOk, headless: e.approver === undefined, deps: depsFor(g) })`.
  - If `d.source === "claude-code"`, return `claude`; else return `answerOf(d)`.
  - `.catch(($, e, next) => catchAction("check", next.called, e.approver !== undefined))`.
- **`tool.call`**, registered with the matcher `{ tool: "Bash" }`:
  - `g = await loadedGate($)`.
  - Call the same path with `claude: { decision: "allow" }`, no ceiling and `headless: false`.
  - If `d.verdict === "deny"`, return `{ deny: answerOf(d).reason }`; else return `next(e)`.
  - `.catch(($, e, next) => { const a = catchAction("call", next.called, false); return a === "next" ? next(e) : a; })`.
- **Reading `approver`:** read `e.approver` directly from the engine's `ToolCheckInput`, never through a widened local type.
- **No new `"gate"` string literal in `register.ts`:** `tests/repo-structure.test.ts` allows it only in `GATE_REF`.
- **No `$.tool.call` in the mod.**
- **The handlers** read only `e` and `next.called`.

## ALGORITHM

```text
tool.check: claude = await next(e); if deny -> claude
            g = await loadedGate($); d = gateDecision(...check input...)
            return d.source === "claude-code" ? claude : answerOf(d)
tool.call:  g = await loadedGate($); d = gateDecision(...stand-in allow, headless false...)
            return d.verdict === "deny" ? { deny: answerOf(d).reason } : next(e)
```

## DATA

- `tool.check` returns Claude Code's own object, or `{ decision, reason }` (no `rule`).
- `tool.call` returns `{ deny: string }` or `next(e)`'s result, and never an allow of its own.

## Kit tests (`plugin/tests/tool-hooks.test.ts`)

**Setup for every row:**

- Run `$.session.start(begin())` first, unless the row says otherwise, so `versionOk` is true.
- Pass `approver: "person"` for non-headless `tool.check` rows.
- Write configs as `files: { [USER_CONFIG]: JSON.stringify({ baseline: {...}, profiles: {...} }) }`.
- **Matchers:**
  - Mod answers: `toMatchObject({ decision, reason })` and `not.toHaveProperty("rule")`.
  - Pass-throughs: `toEqual`, with `setting` or `hook` set on the bottom answer.

**Probe rows first.** If any of them does not hold, write one line to `pr_info/.blocked.txt` naming the row and what the kit did, and stop.

1. `ceiling`, `approver` and `agentId` set on `$.tool.check` reach the mod's hook. For example, with an allow rule for `Read`, `ceiling: "deny"` gives the ceiling deny text; with `agentId: "a1"` and Bash with no allow rule, the result is a `subagent-bash` deny; without `approver`, a mod ask becomes a deny.
2. Headless refusal. Call `$.tool.call({ tool: "Bash", command: "ls" })` with no rule for `ls`, in the main session and with no `agentId`. The mod's `tool.call` gets a `bash-downgrade` ask and returns `next(e)`. The permission check must then raise `tool.check` without `approver`, and the mod's `tool.check` must turn its ask into the headless deny. Expect all of these:
   - `h.log` has `tool.check Bash` and no `tool.run Bash` (there is no `tool.call Bash` line, see WHAT);
   - the call is refused: the result is not a `{ deny }` (the mod's `tool.call` did not refuse it), not `bottom: ran`, and its `result` starts with `Error:`.

   Record where the headless reason text (`mode-gate: no active rule allows this Bash command. …`) appears in the refusal (`result` or `text`). If it appears, this row and later refusal rows reached through `$.tool.call` assert it there; if it appears in neither, they assert only the refusal above, and the headless text stays covered by the `$.tool.check` rows. If `tool.check` is not raised, `tool.run Bash` is in `h.log`, or the call is not refused, mark the step blocked and name what the kit did.

3. Run path. Add an allow rule `Bash(ls)` to the baseline and call `$.tool.call({ tool: "Bash", command: "ls" })` in the main session. The mod's `tool.call` returns `next(e)`, and the mod's `tool.check` allows the call by the rule. Expect:
   - `h.log` has `tool.check Bash`, then `tool.run Bash`, in that order;
   - `$.tool.call` resolves without throwing and is not a `{ deny }`.

   Also record whether the result equals `{ result: "bottom: ran" }`. The engine checks a hook's answer against the tool's output schema (`index.d.ts:18681`), so the kit may reject or wrap a plain-string `result` for Bash. If the result is exactly `{ result: "bottom: ran" }`, later rows may assert it; otherwise they assert only `tool.run Bash` in `h.log`. If `tool.run` is not raised, or `$.tool.call` throws or comes back as a `{ deny }`, mark the step blocked and name what the kit did.

**Rows from the acceptance criteria:**

- **Claude Code deny and pass-through:**
  - A bottom deny is returned unchanged (`toEqual`).
  - A bottom ask with `setting: "x"` passes through unchanged (`toEqual`).
- **Mod answers:**
  - A Bash call with no rule gives an ask with `reason` `mode-gate: no active rule allows this Bash command` and no `rule`.
  - Without `approver`, it is a deny.
- **`tool.call` matcher:**
  - Set a deny rule on `Read` and call `$.tool.call({ tool: "Read", file_path: "x" })`.
  - The mod's `tool.call` does not match `Read`, so the call reaches the permission check: `h.log` has `tool.check Read`.
  - The mod's `tool.check` then denies it by the rule, so there is no `tool.run Read`.
  - A `tool.call` deny would have skipped `tool.check`.
- **`tool.call` results:**
  - A subagent Bash call (`agentId: "a1"`) with no allow rule is refused with the mod's `mode-gate:` subagent text. `h.log` has neither `tool.check Bash` nor `tool.run Bash`.
  - A call the kit's headless `tool.check` passes (Bash with an allow rule) is not a `{ deny }`, and `h.log` has `tool.run Bash`. Assert the exact `{ result: "bottom: ran" }` only if probe row 3 showed it is reliable.
- **Subagent set:**
  - A subagent Bash call matched only by an active profile's allow rule (after `/gate-on`) gives a `subagent-bash` deny.
  - An active profile's deny rule still denies a subagent call.
- **No config file** (`files: {}`, not set up):
  - Call `$.tool.call({ tool: "Bash", command: "ls", agentId: "a1" })`. This raises both mod hooks.
  - The result is not a `{ deny }`, and `h.log` has `tool.check Bash` and then `tool.run Bash`. Assert the exact `{ result: "bottom: ran" }` only if probe row 3 showed it is reliable.
  - Neither mod hook refuses the call.
- **Fail closed:**
  - Harness `root: null`, no `session.start`, so the lazy load throws.
  - `tool.call` gives `{ deny: "mode-gate: the gate failed, call denied" }`.
  - `tool.check` without `approver` gives `{ decision: "deny", reason: "mode-gate: the gate failed, call denied" }`.
  - `tool.check` with `approver: "person"` gives `{ decision: "ask", reason: "mode-gate: the gate failed, asking" }`.

## Docs (same commit)

- `README.md`: what the mod now does for each call:
  - Bash asks unless a rule allows it.
  - Headless runs (no approver) deny the mod's asks, with a message naming the profiles.
  - A subagent's Bash needs an allow rule.
  - The mod's allow rules are off while the version check has not passed.
  - An organisation `deny` ceiling is enforced.
- `CHANGELOG.md`: one bullet under `## Unreleased`.

## After the commit: floor jobs

1. Push with `git_push`.
2. Wait for CI with `check_branch_status` (it polls). Read the four floor jobs: `typecheck (floor)`, `lint (floor)`, `plugin:validate (floor)` and `plugin:test (floor)`.
3. If any job fails because of `approver` (a missing or different type on the floor), write one line to `pr_info/.blocked.txt` naming the job and the error. Then tell the owner (#14, "Stop and ask") and stop. This is the one blocked case that comes after the commit was pushed, because the floor jobs run on push only. Every other blocked check in this plan leaves its work uncommitted.

## Done when

- `npm run check` passes.
- `npm run check:catch` counts the two new registrations as caught.
- The four floor jobs pass.
