# Issue #8: Subagent profiles (Draft 06) — implementation summary

## Goal

A parent hands a subset of the profiles it holds to a subagent through the first line of its Agent prompt (`mode-gate-profiles: a, b`). The mod enforces the grant by agent id. Authority only narrows down the tree, the main session's deny and ask lists always apply to every subagent, and `/gate-off` revokes delegated copies.

Read `docs/design.md` (Subagents, Decision order, Failure, Code structure) and `.claude/CLAUDE.md` before any step. The issue text (#8) is the source of the requirements; this plan fixes the open wording and the structure.

## Architecture and design changes

### New pure module `plugin/hooks/assignment.ts`

Exactly four functions, no runtime imports, type imports from `policy.ts` only, under the 95% per-file coverage gate and two dependency-cruiser rules:

| Function                                                             | Purpose                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `parseAssignmentMarker(prompt: unknown): string[]`                   | Reads the marker from the first line of a prompt.                           |
| `checkAssignment(requested, held, profiles)`                         | Sorts requested names into `{ notHeld, nonDelegable, unknown }`.            |
| `effectiveSet({ baseline, profiles, active, assigned? }): RuleSet[]` | The rule sets a call is judged by. Replaces `commands.ts`'s `effectiveSet`. |
| `revoke(gate, names)`                                                | Removes switched-off names from every assignment and pending record.        |

### `GateState` gets real record types (`plugin/hooks/commands.ts`, copied in `plugin/types/index.d.ts`)

```ts
assignments?: Record<string /* agentId */, { parent: string; profiles: string[] }>;
pending?: Record<string /* tool_use_id */, { requested: string[]; caller: string }>;
```

`caller` and `parent` are the calling agent's id, or `"main"` for the main session. `reset()` already drops both maps; `start()` already keeps them on a hot reload.

### New live helpers in `commands.ts` (pure, 95% coverage)

`commands.ts` may not import `assignment.ts`, so `register.ts` composes the two.

| Helper                                              | Purpose                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `heldBy(gate, agentId?)`                            | One rule for "what a caller holds". It feeds the assignment check, the `effectiveSet` input, the bind intersection and the hint candidates. |
| `effectiveInput(gate, agentId?)`                    | The `effectiveSet` input: config lists, `active`, and `assigned` for every agent id.                                                        |
| `availableProfiles(gate, agentId?)`                 | Gains the subagent candidates.                                                                                                              |
| `isAgentCall(toolName)`, `promptOf(input)`          | Recognise an Agent call and read its prompt.                                                                                                |
| `recordPending(gate, toolUseId, requested, caller)` | Writes the pending record.                                                                                                                  |
| `bindAssignment(gate, spawn)`                       | The whole bind step, every check included.                                                                                                  |
| `assignmentDenyText(found, subagent, headless)`     | The deny text, or `undefined` when nothing is wrong.                                                                                        |
| `switchedOff(before, after)`                        | The names `/gate-off` removed.                                                                                                              |

### `gate.ts`: one profile hint for subagents

The private `profileProbe` returns `Profile[]`. A new private `subagentHint(input)` turns the probe result into text. Two places use it:

- the `subagent-bash` deny: `<redirect hint or old text>. <hint>`, only while `versionOk === true`;
- a headless-converted subagent ask, where it takes the place of `headlessNote`'s profile list.

`GateDeps` does not change: `availableProfiles(call)` already returns `Profile`s, which carry `delegable`. Main-session texts do not change.

### `register.ts` wiring

- **`tool.check`, assignment guard.** For an `Agent`/`Task` call while set up, it parses the marker, runs `checkAssignment` against `heldBy(g, call.agentId)`, and appends a deny `GuardResult` built from `assignmentDenyText` to the guard list after the path guard's result. `toastFor` raises no toast for it, since an Agent call never has a path hit.
- **`tool.check`, pending record.** After the decision is a non-deny and `tool_use_id` is a non-empty string, `transact` writes it with `recordPending`. A failure goes to the existing fail-closed `.catch`.
- **`agent.spawn`** (new registration, no matcher): `const r = await next(e)`, then `transact(bindAssignment)`, then `return r`.
  - Its `.catch` is `($, e, next) => next(e)`. This is the one documented exception to "every gating hook's `.catch` fails closed": an unbound subagent is the restrictive side.
- **`/gate-off`**: `revoke(o.gate, switchedOff(lg, o.gate))` inside the existing `transact` step. The output text is unchanged.
- **The `effectiveSet` closure**: `(call) => effectiveSet(effectiveInput(gate, call.agentId))`.
- `tool.call` stays registered for Bash only.

### Data flow

```text
main / subagent Agent call
  tool.check: next(e) → path guard + assignment guard → gateDecision
            → non-deny and tool_use_id → pending[tool_use_id] = { requested, caller }
  agent.spawn: r = next(e) → bindAssignment: checks pass →
            assignments[r.agentId] = { parent: caller, profiles: requested ∩ heldBy(parent) }
            delete pending[tool_use_id]
subagent tool call (agentId)
  effectiveSet(effectiveInput(gate, agentId)):
    baseline + assigned profiles (still active) in full + other active profiles' ask/deny
/gate-off names → revoke: names leave every assignment and pending list
/clear → reset drops assignments and pending
```

### Fixed texts (decided in this plan)

Profile hint in `gate.ts`. Names are joined with `", "` in lists and with `" "` after `/gate-on`.

| Case                                   | Text                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| No candidate allows (also unbound ids) | `stop and report this step to your parent`                                                         |
| Delegable candidates allow             | `profiles your parent could assign: <names>; stop and report to your parent`                       |
| Non-delegable candidates allow         | `only the main session can do this; hand the step back (the user may need /gate-on <names> there)` |
| Both                                   | `<delegable text>; otherwise <non-delegable text>`                                                 |

Assignment deny in `commands.ts` (`assignmentDenyText`). One part per non-empty list, in the order unknown, non-delegable, not held, joined with `". "`:

| List                         | Text                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| unknown                      | `unknown profiles: <names>`                                                                                                |
| nonDelegable                 | `not delegable: <names>; only the main session can do this; hand the step back (the user may need /gate-on <names> there)` |
| notHeld, main-session caller | `not active in this session: <names> (the user can switch them on with /gate-on)`                                          |
| notHeld, headless main       | `not active in this session: <names>` (headless, nobody can run `/gate-on`)                                                |
| notHeld, subagent caller     | `not assigned to you: <names>; stop and report to your parent`                                                             |

The headless main-session "never tells the user to run /gate-on" row stays main-session only: the issue fixes the non-delegable wording with `/gate-on`.

### Plan decisions within the issue's requirements

- **Deliberate deviation:** `effectiveSet` applies an assigned name only while it is in `active`, the main session's set. It does not check the caller's held set along the parent chain. The issue's constraint reads: "An assigned name that is not in the caller's current active/held set does not apply (fail closed), even though `revoke` keeps them in step." The signature the issue fixes, `effectiveSet({ baseline, profiles, active, assigned? })`, carries only `active`, so this is the check that signature allows. For a direct child of the main session it is exact. For grandchildren it relies on `revoke` keeping the state in step: a bind intersects with the parent's held set, an assignment is never overwritten, and only `revoke` shrinks one, removing the names from every level of the flat map at once.
- `bindAssignment` takes the held set from `parentAgentId` (absent means the main session), never from the stored `caller` string. An agent whose id is `main` therefore never holds `gate.active`.
- An emptied assignment stays as an empty entry. Only pending records emptied by `revoke` are deleted; a record that was written empty (unmarked call) stays, so it can still bind.
- Own-key lookups use `Map` built from `Object.entries` and `Object.fromEntries` for writes. No `obj[key]`, so no `security/detect-object-injection` suppressions.
- Pure helpers that take `GateState | undefined` use the same `gate ?? initial()` base as `start()`, and return the given object when nothing changes, so `transact` writes nothing.

## Files

### Created

- `plugin/hooks/assignment.ts`
- `tests/assignment.test.ts`

### Modified

| Area                  | Files                                                                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hooks                 | `plugin/hooks/commands.ts`, `plugin/hooks/gate.ts`, `plugin/hooks/register.ts`                                                                                                                                                                          |
| Engine state contract | `plugin/types/index.d.ts`                                                                                                                                                                                                                               |
| Unit tests            | `tests/commands-live.test.ts`, `tests/commands-fixtures.ts`, `tests/gate-path.test.ts`, `tests/gate-hints.test.ts`, `tests/repo-structure.test.ts` (`tests/commands-types.test.ts` only if it needs a change; it already compares the whole state type) |
| Kit tests             | `plugin/tests/harness.ts`, `plugin/tests/tool-hooks.test.ts`, `plugin/tests/gate.test.ts` (seeds)                                                                                                                                                       |
| Gates                 | `vitest.config.ts`, `.dependency-cruiser.cjs`                                                                                                                                                                                                           |
| Docs                  | `docs/design.md`, `docs/architecture/architecture.md`, `.claude/CLAUDE.md`, `README.md`, `CHANGELOG.md`                                                                                                                                                 |

## Steps (one commit each)

1. `assignment.ts`: `parseAssignmentMarker` and `checkAssignment`, with the module's gates and rule docs.
2. `assignment.ts`: `effectiveSet` and `revoke`.
3. `commands.ts` record types, `heldBy` and `effectiveInput`. `register.ts` switches to `assignment.ts`'s `effectiveSet`; the old `commands.ts` `effectiveSet` goes. No behaviour change.
4. Subagent profile hint: candidates in `availableProfiles`, `subagentHint` in `gate.ts`, and the updated deny texts.
5. Assignment guard and pending-record write in `tool.check`, with the harness `stateDeny` option.
6. Binding: `bindAssignment` and the `agent.spawn` registration with its pass-through `.catch`, with the harness bottom `agent.spawn` hook.
7. Revocation: `revoke` in `/gate-off`.
8. Docs sweep of `docs/design.md`, the README status line, and the floor-types check.

## Rules for every step

- TDD: write the failing tests first, then the code.
- Before the commit: `npm run format`, then `npm run check`. Commit with `git_commit` and explicit `paths` (never `all=True`), conventional message, no attribution footer. Then `git_push`.
- Every new export in `plugin/hooks/` gets a `/** */` doc comment that says what it is for and why (`npm run lint`, jsdoc `informative-docs`).
- `commands.ts`, `gate.ts` and `assignment.ts` stay at 95% per-file coverage: every new branch gets a row.
- Keep each file under 750 lines (`check_file_size`).
- If a precondition named in a step does not hold, write one line to `pr_info/.blocked.txt` and stop.
