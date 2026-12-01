# Step 8: the tool hooks in `register.ts`, the harness and the kit tests

See `pr_info/steps/summary.md` and issue #14: "Hooks in `register.ts` (thin wiring)", "Constraints & Rationale" (kit tests, `approver` at the floor, `tool.call` matcher), and the acceptance criteria under "Hooks (plugin test kit)".

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_8.md`). Implement only this step, test first: extend `plugin/tests/harness.ts`, write `plugin/tests/tool-hooks.test.ts` starting with the probe rows, watch them fail, then add `loadedGate` and the `tool.check` and `tool.call` registrations to `plugin/hooks/register.ts`. Honour every "blocked" check below. Update `README.md` and `CHANGELOG.md` in the same commit. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): gate tool.check and Bash tool.call through the shared path`. Then push with `git_push` and check the floor jobs as described at the end.

## WHERE

- `plugin/hooks/register.ts`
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
call?: (e: ToolCallInput) => ToolCallResult;      // bottom tool.call; default () => ({ deny: "bottom: ran" })
// both push `tool.check <tool>` / `tool.call <tool>` to h.log; add classic.PreToolUse / classic.PermissionRequest answers only if the probe rows need them
```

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
2. The kit's `$.tool.call({ tool: "Bash", command: "ls" })` raises `tool.check` without `approver`. The mod treats it as headless; for example, a main-session Bash call with no rule comes back denied with the headless message. Also record how the kit handles `classic.PreToolUse` and the ask it sends to `classic.PermissionRequest`. If the bottom throws there, add harness answers for both events and re-run. If it still fails, mark blocked.

**Rows from the acceptance criteria:**

- **Claude Code deny and pass-through:**
  - A bottom deny is returned unchanged (`toEqual`).
  - A bottom ask with `setting: "x"` passes through unchanged (`toEqual`).
- **Mod answers:**
  - A Bash call with no rule gives an ask with `reason` `mode-gate: no active rule allows this Bash command` and no `rule`.
  - Without `approver`, it is a deny.
- **`tool.call` matcher:** with a deny rule on `Read`, `$.tool.call({ tool: "Read", file_path: "x" })` reaches the bottom `tool.check` (`h.log` has `tool.check Read`).
- **`tool.call` results:**
  - A subagent Bash call (`agentId: "a1"`) with no allow rule gives `{ deny }` with the `mode-gate:` text.
  - A call the kit's headless `tool.check` passes (Bash with an allow rule) gives the bottom `tool.call` result (`deny: "bottom: ran"`).
- **Subagent set:**
  - A subagent Bash call matched only by an active profile's allow rule (after `/gate-on`) gives a `subagent-bash` deny.
  - An active profile's deny rule still denies a subagent call.
- **No config file** (`files: {}`): a subagent Bash call is not denied.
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
3. If any fails because of `approver` (a missing or different type on the floor), write one line to `pr_info/.blocked.txt` naming the job and the error, and stop.

## Done when

- `npm run check` passes.
- `npm run check:catch` counts the two new registrations as caught.
- The four floor jobs pass.
