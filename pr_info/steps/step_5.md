# Step 5: assignment guard and pending-record write in `tool.check`

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_5.md`). Steps 1 to 4 are done. Implement only this step, test first.
>
> 1. Write the `tests/commands-live.test.ts` rows for the four new helpers, and the kit rows in `plugin/tests/tool-hooks.test.ts`, starting with the probe row.
> 2. Add the helpers to `plugin/hooks/commands.ts`.
> 3. Add the `stateDeny` option to `plugin/tests/harness.ts`.
> 4. Wire the guard and the record write into `tool.check` in `plugin/hooks/register.ts`.
>
> Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/hooks/register.ts`, `plugin/tests/harness.ts`.
- Tests: `plugin/tests/tool-hooks.test.ts`, `tests/commands-live.test.ts`.
- Docs: `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// plugin/hooks/commands.ts
/** Whether a call starts a subagent: the Agent tool, or its old name Task; exact names, so TaskCreate and the like never count. */
export function isAgentCall(toolName: unknown): boolean;

/** The Agent call's own prompt field, unknown as the engine gives it. */
export function promptOf(input: unknown): unknown;

/** Keeps an allowed Agent call's request under its tool_use_id until agent.spawn binds it; an existing record stays. */
export function recordPending(
  gate: GateState | undefined,
  toolUseId: string,
  requested: string[],
  caller: string,
): GateState;

/** The deny text for an invalid assignment, naming who decides; undefined when every requested name is fine. */
export function assignmentDenyText(
  found: {
    notHeld: readonly string[];
    nonDelegable: readonly string[];
    unknown: readonly string[];
  },
  subagent: boolean,
  headless: boolean,
): string | undefined;
```

```ts
// plugin/tests/harness.ts, HarnessOptions
// Answers a `gate` write this predicate matches with { deny }, so the mod's $.state.set rejects.
stateDeny?: (value: GateState) => boolean;
```

## ALGORITHM

`recordPending`:

```text
base = gate ?? initial()
pending = base.pending ?? {}
if Object.hasOwn(pending, toolUseId): return base          // identity: nothing written
return { ...base, pending: Object.fromEntries([...Object.entries(pending), [toolUseId, { requested, caller }]]) }
```

`assignmentDenyText`:

```text
parts = []
unknown      → `unknown profiles: ${names}`
nonDelegable → `not delegable: ${names}; only the main session can do this; hand the step back (the user may need /gate-on ${spaced} there)`
notHeld      → subagent ? `not assigned to you: ${names}; stop and report to your parent`
             : headless ? `not active in this session: ${names}`
                        : `not active in this session: ${names} (the user can switch them on with /gate-on)`
return parts.length === 0 ? undefined : parts.join(". ")
```

`assignmentDenyText` takes a third parameter, `headless: boolean`. The `register.ts` guard passes `e.approver === undefined`, the same test `tool.check` uses for `headless`. Headless, the main-session not-held text never suggests `/gate-on`, which keeps the `gate.ts` rule that nobody can run it there. The non-delegable text keeps its `/gate-on` wording, because the issue fixes that text.

`promptOf`: when `input` is a non-null object, return the value of its own `prompt` entry (`Object.entries(input).find(([k]) => k === "prompt")?.[1]`), else `undefined`.

`tool.check` in `register.ts`:

```text
requested = setUp && isAgentCall(call.toolName) ? parseAssignmentMarker(promptOf(call.input)) : undefined
guards = [...(hit ? [hit.result] : []), ...(requested ? assignmentGuard(g, call.agentId, requested, e.approver === undefined) : [])]
d = gateDecision({ …, deps: depsFor(g, guards) }); toast as today
if requested !== undefined and d.verdict !== "deny": await recordSpawn($, call, requested)
return d.source === "claude-code" ? claude : answerOf(d)
```

Two local helpers in `register.ts`:

```ts
// An invalid marker is a deny guard result, so explain and the log see it like a path guard.
function assignmentGuard(
  g: LoadedGate,
  agentId: string | undefined,
  requested: string[],
  headless: boolean,
): GuardResult[] {
  const { profiles } = effectiveInput(g, agentId);
  const text = assignmentDenyText(
    checkAssignment(requested, heldBy(g, agentId), profiles),
    agentId !== undefined,
    headless,
  );
  return text === undefined ? [] : [{ kind: "deny", message: text }];
}

// Only a call with a non-empty tool_use_id can be bound later; a failed write rejects into the fail-closed .catch.
async function recordSpawn($: EngineInterface, call: Call, requested: string[]): Promise<void> {
  const id = call.toolCallId;
  if (id === undefined || id === "") return;
  await transact($, (g) => ({
    gate: recordPending(g, id, requested, call.agentId ?? "main"),
    message: "",
  }));
}
```

Harness `state.set` hook, checked before `competing` and `seed`:

```ts
if (options.stateDeny?.(e.value) === true) {
  h.log.push("state.set gate denied");
  return { deny: "test: write refused" };
}
```

## HOW

- Not set up: `setUp` is false, so `requested` stays undefined: no guard and no record.
- A failed config (`ok: false`) is set up with `profiles: {}`, so every marked name is unknown and the call is denied.
- `toastFor(hit, guards, d, call.toolName)` is unchanged. An Agent call has no path hit, so the assignment deny raises no toast.
- `tool.call` stays registered for Bash only.
- Kit rows go in `plugin/tests/tool-hooks.test.ts`, where the `no-misused-promises` override applies.
- If that file would pass 700 lines, put the #8 kit rows in a new `plugin/tests/assignment-hooks.test.ts`, and add that file to the override list in `eslint.config.js`.

## DATA

- Pending record: `pending[tool_use_id] = { requested: string[], caller: agentId ?? "main" }`.
- An unmarked Agent call writes `requested: []`.

## Preconditions

- **The `tool_use_id` reaches the mod.** The probe row passes `tool_use_id` to `$.tool.check`. If the mod's `tool.check` does not write `pending.t1`, write one line to `pr_info/.blocked.txt` (`step 5: tool_use_id passed to $.tool.check does not reach the mod's tool.check`) and stop.
- **The `stateDeny` route works.** If the harness cannot type or return `{ deny }` from the `state.set` hook, or the denied write does not make the mod's `tool.check` fail closed, write one line to `pr_info/.blocked.txt` (`step 5: the kit cannot refuse a state.set write`) and stop.

## Tests

`tests/commands-live.test.ts`:

- `isAgentCall`: `"Agent"` and `"Task"` are true. `"TaskCreate"`, `"TaskGet"`, `"agent"`, `undefined` and `42` are false.
- `promptOf`: an object with `prompt` gives its value. `null`, a string, and an object without an own `prompt` (a prompt only on the prototype) give `undefined`.
- `recordPending`:
  - it adds a record;
  - it keeps an existing record and returns the identical object;
  - an `undefined` gate gets a fresh state with the record;
  - `__proto__` as id is stored as an own key.
- `assignmentDenyText`:
  - `undefined` for all-empty lists;
  - one row per list;
  - the not-held text for a main-session caller (interactive, and headless without `/gate-on`) and for a subagent caller;
  - all three lists in the order unknown, non-delegable, not held.

Kit rows in `plugin/tests/tool-hooks.test.ts`. Define `agentCheck(toolUseId, prompt, more)`, which builds a `$.tool.check` input for tool `Agent` with `input: { prompt, description: "d", subagent_type: "general-purpose" }`, `tool_use_id` and `approver: "person"`.

- Probe: an unmarked Agent call with `tool_use_id: "t1"` is allowed, and `h.gate()?.pending` equals `{ t1: { requested: [], caller: "main" } }`.
- A marked call for an active profile (after `/gate-on lister`) writes `requested: ["lister"]`.
- No record for `tool_use_id: ""` or for no `tool_use_id`.
- No record on a deny: Claude Code's deny (`check` option), and a baseline `deny: ["Agent"]`.
- Assignment guard, main session: a marked call for a profile that is not active is denied with `mode-gate: not active in this session: lister …`. No record, and `h.toasts` stays empty.
- Assignment guard, headless main session (no `approver`): the same call is denied with `mode-gate: not active in this session: lister`, with no `/gate-on` in the text.
- Assignment guard, subagent: an unbound caller (`agentId: "a1"`) marking an active profile is denied with `not assigned to you: lister; stop and report to your parent`.
- `Task` is checked like `Agent`: an unknown name is denied.
- Not set up (`files: {}`): a marked call passes with Claude Code's verdict, and no record is written.
- Failed config (user file `"{"`): a marked call is denied with `unknown profiles: lister`.
- A failed pending-record write fails closed: `stateDeny: (v) => v.pending !== undefined` gives `{ decision: "ask", reason: FAILED_ASK }` with an approver, and `FAILED_DENY` without one.

## Docs

- `README.md`: a short line saying the parent assigns profiles with the first prompt line `mode-gate-profiles: a, b`, and that a marker naming a profile the caller does not hold, a non-delegable one or an unknown one is denied.
- `CHANGELOG.md`, Unreleased: one line for the same.
