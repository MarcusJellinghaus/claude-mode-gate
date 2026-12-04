# Step 3: `guardList` helper in `register.ts`, used by `tool.check`

## LLM prompt

Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_3.md`), then implement step 3 only. This is a refactor with no behaviour change: extract the guard-list code in `tool.check` (`plugin/hooks/register.ts`) into one private helper `guardList`. The existing kit rows in `plugin/tests/gate.test.ts`, `plugin/tests/guard-hooks.test.ts` and `plugin/tests/tool-hooks.test.ts` are the tests; they must pass unchanged. Use the `mcp__mcp-workspace__*` tools. Run `npm run format`, then `npm run check`; then `git_commit` (explicit `paths`, message `refactor(hooks): share the guard list of tool.check`) and `git_push`. If any existing kit row fails after the extraction and cannot pass without changing its expectations, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- Modify: `plugin/hooks/register.ts` only.

## WHAT

```ts
// Private, next to pathGuard and assignmentGuard.
// The guards a call meets, for tool.check and /gate-explain; reads $ but writes nothing.
async function guardList(
  $: EngineInterface,
  g: LoadedGate,
  call: Call,
  setUp: boolean,
  headless: boolean,
): Promise<{ hit: PathHit | undefined; requested: string[] | undefined; guards: GuardResult[] }>;
```

## ALGORITHM

```text
hit = await pathGuard($, call, setUp, g.config)
requested = setUp && isAgentCall(call.toolName) ? parseAssignmentMarker(promptOf(call.input)) : undefined
guards = [...(hit ? [hit.result] : []),
          ...(requested ? assignmentGuard(g, call.agentId, requested, headless) : [])]
return { hit, requested, guards }
```

## HOW

`tool.check` after the change:

```ts
const headless = e.approver === undefined;
const { hit, requested, guards } = await guardList($, g, call, setUp, headless);
const d = gateDecision({ ..., deps: depsFor(g, guards) });
// toastFor(hit, guards, d, ...), recordSpawn(...) and logDecision(...) stay here, unchanged.
```

- `pathGuard` runs once per `tool.check`, inside the helper.
- The pending-record write, the toast and the log call stay in the hook body, not in the helper.
- Keep the comment "Before gateDecision, so the headless profile probe sees the guards." at the call site.

## DATA

`{ hit, requested, guards }`: `hit` for `toastFor`, `requested` for `recordSpawn`, `guards` for `depsFor`.

## Tests

No new tests: the existing kit rows for path guards, toasts, assignment guards and pending records cover this code and must pass unchanged.
