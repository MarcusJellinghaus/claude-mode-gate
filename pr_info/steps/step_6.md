# Step 6: binding through `agent.spawn`

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_6.md`). Steps 1 to 5 are done. Implement only this step, test first.
>
> 1. Write the `bindAssignment` rows in `tests/commands-live.test.ts`, and the kit rows in `plugin/tests/tool-hooks.test.ts`, starting with the probe row.
> 2. Add `bindAssignment` to `plugin/hooks/commands.ts`.
> 3. Add the bottom `agent.spawn` hook to `plugin/tests/harness.ts`.
> 4. Register `agent.spawn` with its pass-through `.catch` in `plugin/hooks/register.ts`.
> 5. Document the `.catch` exception, and add the README and CHANGELOG lines.
>
> Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/hooks/register.ts`, `plugin/tests/harness.ts`.
- Tests: `plugin/tests/tool-hooks.test.ts`, `tests/commands-live.test.ts`.
- Docs: `docs/design.md` (Failure section only), `.claude/CLAUDE.md`, `docs/architecture/architecture.md`, `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// plugin/hooks/commands.ts
/** Links a started subagent to the pending request of the Agent call that spawned it, never by order and never twice. */
export function bindAssignment(
  gate: GateState | undefined,
  spawn: {
    toolUseId: string;
    agentId: string | undefined;
    parentAgentId: string | undefined;
    resume: boolean;
  },
): GateState;
```

```ts
// plugin/tests/harness.ts, HarnessOptions
// Claude Code's answer to a spawn beneath the mod; default { model: "m", agentId: `agent-${e.tool_use_id}` }.
spawn?: (e: EventOf["agent.spawn"]) => ResultOf["agent.spawn"];
```

## ALGORITHM

`bindAssignment`:

```text
base = gate ?? initial()
if !spawn.agentId or !spawn.toolUseId or spawn.resume: return base
record = new Map(Object.entries(base.pending ?? {})).get(toolUseId); if !record: return base
if record.caller !== (parentAgentId ?? "main"): return base
if Object.hasOwn(base.assignments ?? {}, agentId): return base          // never overwrite
held = heldBy(base, parentAgentId)                                       // from parentAgentId, never from "main"
profiles = Array.isArray(record.requested) ? record.requested.filter(n => held.includes(n)) : []
return { ...base, assignments: add [agentId, { parent: record.caller, profiles }], pending: without toolUseId }
```

`register.ts`:

```ts
// Binds the spawn's pending record to the new agent id once next(e) knows it. Its .catch is the one
// that does not fail closed: on an error the subagent starts unbound, the restrictive side.
on("agent.spawn", async ($, e, next) => {
  const r = await next(e);
  const spawn = {
    toolUseId: e.tool_use_id,
    agentId: r.deny === undefined ? r.agentId : undefined,
    parentAgentId: e.parentAgentId,
    resume: e.resume !== undefined,
  };
  await transact($, (g) => ({ gate: bindAssignment(g, spawn), message: "" }));
  return r;
}).catch(($, e, next) => next(e));
```

Keep the parentheses in the hook body balanced, including in comments and strings: `check:catch` counts them.

Harness bottom hook:

```ts
on("agent.spawn", (_$, e) => {
  h.log.push(`agent.spawn ${e.tool_use_id}`);
  return spawn(e);
});
```

## HOW

- `.catch` calls `next(e)`. In a `.catch`, `next` is replay-safe: it returns the earlier result when the hook already called it. It reads only `e`.
- `check:catch` already lists `agent.spawn`. The registration only needs `.catch(` right after its closing parenthesis.
- Kit spawn input: a helper `spawnOf(toolUseId, more = {})` in `tool-hooks.test.ts` builds the full `agent.spawn` input that the kit's `$.agent.spawn` takes:
  - `tool_use_id`, `prompt: ""`, `description: "d"`, `subagentType: "general-purpose"`;
  - `provider: { plugin: "engine", tier: "core" }`, `parentModel: "m"`, `background: false`, `fork: false`;
  - then `...more`.
- Docs for the `.catch` exception, one sentence each:
  - `docs/design.md`, Failure section: name the `agent.spawn` `.catch` as the one exception to "fails closed". It passes through with `next(e)`, so the subagent starts unbound, which is the restrictive side for assignment.
  - `.claude/CLAUDE.md`, Architecture rules: extend the last bullet with the same exception.
  - `docs/architecture/architecture.md`: extend the last rule the same way.

## DATA

- Assignment: `assignments[agentId] = { parent: caller, profiles: requested ∩ heldBy(parent) }`.
- The pending record under `tool_use_id` is deleted on bind.

## Preconditions

- **The spawn reaches the mod.** The probe row is an unmarked Agent check `t1`, then `$.agent.spawn(spawnOf("t1"))`. If `h.gate()?.assignments` does not get `agent-t1`, write one line to `pr_info/.blocked.txt` (`step 6: the mod's agent.spawn hook does not see $.agent.spawn`) and stop.
- **The `.catch` can be exercised.** Use `stateDeny: (v) => Object.keys(v.assignments ?? {}).length > 0`. The spawn must still resolve `{ model: "m", agentId: "agent-t1" }` with no binding and with `pending.t1` kept. If the kit cannot show all three, write one line to `pr_info/.blocked.txt` (`step 6: agent.spawn .catch row: <what the kit cannot show>`) and stop. The issue then decides whether the row shrinks.

## Tests

`tests/commands-live.test.ts`, `bindAssignment`:

- It binds and deletes the pending record. The assignment is the request intersected with the caller's current held set: a requested name that is no longer active is dropped.
- An empty request binds an empty list.
- A nested caller (`parentAgentId: "a1"`, record `caller: "a1"`) intersects with `a1`'s profiles, never with `gate.active`.
- Each of these returns the identical gate: `agentId` `undefined` or `""`, `toolUseId: ""`, `resume: true`, no record, `caller` mismatch (record `main`, `parentAgentId: "x"`; record `a1`, no `parentAgentId`), and an existing assignment for `agentId`.
- A record whose `requested` is not an array binds `[]`.
- An `undefined` gate gives a fresh state with nothing bound.

Kit rows in `plugin/tests/tool-hooks.test.ts`, with a `lister` profile (delegable, `allow: ["Bash(ls)"]`) switched on:

- Probe (above): the binding is `{ parent: "main", profiles: [] }` and `pending` no longer holds `t1`.
- A marked spawn binds `["lister"]`, and then `$.tool.call({ ...LS, agentId: "agent-t1" })` runs (`RAN`).
- A bound subagent's Bash deny through `$.tool.call` carries the profile hint. With an empty assignment while the parent holds `lister`, the answer is `{ deny: "mode-gate: <LS_HINT>. profiles your parent could assign: lister; stop and report to your parent" }`.
- No binding (one table-driven `for` loop): spawn answer `agentId: ""`, spawn answer without `agentId`, `spawnOf("")`, `resume: { agentId: "agent-t1" }`, `parentAgentId: "x"`, and a spawn with no pending record (`spawnOf("t9")`). So that each row passes only because `bindAssignment` refused, every row also asserts that:
  - the spawn reached the bottom hook (`h.log` contains `agent.spawn <tool_use_id>`);
  - the spawn resolved with the bottom hook's answer: its `agentId` for the rows whose answer carries one, the given answer for the `""` and missing-`agentId` rows;
  - `assignments` holds no entry for that id.

  The engine may refuse a case before the bottom hook: a `parentAgentId` the session does not know, or a `resume` of an agent it cannot rebuild, answers `{ deny }`. If it does, that row asserts the `{ deny }` and the missing `agent.spawn` log line instead, and its name says the engine refused it. Write one line about it in the PR. The `bindAssignment` rows in `tests/commands-live.test.ts` (caller mismatch, `resume: true`) then carry the check for that case.

- An existing assignment is not overwritten: seed `assignments: { "agent-t1": { parent: "main", profiles: [] } }`, then a marked check `t1` and the spawn leave it `[]`.
- Two spawns with different markers (`t1` with `lister`, `t2` with a second profile) keep their own assignments.
- Reset after `/clear` (`$.session.end(clear)`) drops `assignments` and `pending`.
- A hot reload (a second `$.session.start(begin())`) keeps them.
- The `.catch` row (above).

## Docs

- `README.md`: the assignment applies to the spawned subagent by its agent id. A subagent's effective rules are the baseline, its assigned profiles, and the main session's deny and ask lists.
- `CHANGELOG.md`, Unreleased: one line for the same.
