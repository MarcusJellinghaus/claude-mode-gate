# Summary: shared decision path, tool hooks, starting profiles and headless behaviour (#14, Draft 12)

The mod starts to gate calls end to end. A new pure module, `plugin/hooks/gate.ts`, holds one shared decision path. The `tool.check` hook and the `tool.call` hook (Bash only) answer through it, and it calls `decide` from `policy.ts`. Both hooks fail closed. `MODE_GATE_PROFILES` switches profiles on once per process. In runs where nobody can answer an ask, the mod's own asks become denies, with a message that names the profiles that would help. An organisation ceiling of `deny` makes the mod deny, also when it is not set up. While the Claude Code version check has not passed, the mod's allow rules are off. Until #8, a subagent gets the no-record set: the baseline plus the active profiles' deny and ask lists.

The issue (#14) is the full specification. These step files point to it. Where a step is shorter than the issue, the issue wins.

## Architectural and design changes

### New module `plugin/hooks/gate.ts` (pure)

- **Imports:** only `policy.ts`, extensionless (`./policy`). No `$`, no host types, no I/O.
- **Tests and gates:** tested by tables in `tests/gate-path.test.ts`, under the 95 % coverage gate and the Stryker mutation gate. dependency-cruiser enforces the import rule.
- **Exports:**
  - The normalisers `callFromToolCall(e)` and `callFromToolCheck(e)`.
  - The ceiling helper `effectiveCeiling(question, claude)`.
  - The shared path `gateDecision(input)`, which returns only the final `Decision`.
  - `answerOf(decision)`.
  - `catchAction(hook, called, hasApprover)`.
- **Path steps, one small function each.** The two branches share the ceiling step and the reason step:

```text
base   = setUp ? versionRule(decide(...)) : notSetUpDecision(guards, claude)
d      = ceilingStep(base, effectiveCeiling(input.ceiling, claude.ceiling), claude)
d      = setUp ? headlessStep(d) : d
return   d.source === "claude-code" ? d : withReason(d, note)   // "mode-gate: <text>[. <note>]"
```

- **The `note`.** It is the one extra text a reason may carry:
  - the version text on a reduced `subagent-bash` deny;
  - on a headless deny, the profile list, the generic text, or the version text.

  It lives only inside `gate.ts` and is never stored.

### Changes to existing modules

- **`policy.ts`:** exports `fromClaude`. `Source` gains `version` and `ceiling`. `decide` is unchanged.
- **`commands.ts`:** three new pure live helpers, `dropAllows(sets)`, `effectiveSet(gate, agentId)` and `availableProfiles(gate, agentId)`. `LoadedGate` is exported in step 8, when `register.ts` imports it. `start()` applies `config.startProfiles` on the first start. #8 replaces `effectiveSet` later.
- **`register.ts`:**
  - Two new registrations:
    - `on("tool.check", …)` has no matcher. It returns Claude Code's deny first. On a pass-through it returns Claude Code's own object, otherwise `answerOf`.
    - `on("tool.call", { tool: "Bash" }, …)` returns `{ deny }` or `next(e)`.
  - Both have a `.catch` that acts on `catchAction`.
  - A `loadedGate($)` helper loads the config lazily, once. It captures the loaded gate in the `transact` step's closure, so `transact` and its four callers stay unchanged.
- **`scripts/check-gating-catch.mjs`:**
  - It matches the real `on(event, matcher?, hook)` shape.
  - It finds each call's end with a plain parenthesis count. It does not skip strings or comments; that limit is stated in a comment and tested on the real `register.ts`.
  - It exports `run(source)`, which fails on zero registrations.
- **`plugin/tests/harness.ts`:**
  - A bottom answer for `tool.check` (default `{ decision: "allow" }`).
  - A bottom `tool.call` hook that only logs and returns `next(e)`. `tool.call` runs ahead of the permission check, so this keeps `tool.check` raised.
  - A bottom answer for `tool.run` (default `{ result: "bottom: ran" }`, a marker that shows the call got through the permission check).
  - `classic.*` answers are added only if the first kit probe needs them.

### Decisions kept from the issue (not repeated in every step)

- **Pass-through:** happens exactly when the returned `Decision`'s `source` is `claude-code`. `register.ts` then returns Claude Code's object unchanged.
- **Mod answer:** `{ decision, reason }`, never with `rule`.
- **Headless:** `tool.check` treats a call as headless when `e.approver === undefined`, read directly from the engine type. `tool.call` passes `headless: false`.
- **Version rule:** applies in both hooks.
- **Ceiling rule:** applies only to `tool.check`; `tool.call` has no ceiling.
- **`.catch` handlers:**
  - `tool.call` returns `next(e)` when `next.called`, else a fixed deny.
  - `tool.check` returns a fixed deny without an `approver`, else a fixed ask.
- **Out of scope:** no re-entry branch. Guards, `redirectHint`, logging and assignments belong to #7, #8 and #9; here guards are `[]` and `redirectHint` returns `undefined`.

## Files created or modified

| Path                                                                 | Change                                                                                                                         | Step             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| `scripts/check-gating-catch.mjs`                                     | modified: new regex, parenthesis scan, `run(source)`, events                                                                   | 1                |
| `tests/check-gating-catch.test.ts`                                   | modified: rows for the `on(` shape                                                                                             | 1                |
| `plugin/hooks/commands.ts`                                           | modified: `dropAllows`, `effectiveSet`, `availableProfiles` (2); `start()` applies start profiles (3); export `LoadedGate` (8) | 2, 3, 8          |
| `tests/commands-live.test.ts`                                        | **new**: helper tables                                                                                                         | 2                |
| `tests/commands-state.test.ts`                                       | modified: start-profile rows                                                                                                   | 3                |
| `plugin/tests/harness.ts`                                            | modified: export `HOME` (3); bottom `tool.check` and `tool.call` answers (8)                                                   | 3, 8             |
| `plugin/tests/gate.test.ts`                                          | modified: `MODE_GATE_PROFILES` kit rows                                                                                        | 3                |
| `plugin/hooks/policy.ts`                                             | modified: export `fromClaude`; `Source` gains `version`, `ceiling`                                                             | 4                |
| `plugin/hooks/gate.ts`                                               | **new**: normalisers, ceiling helper, `answerOf`, `catchAction` (4); path (5); version rule (6); headless and probe (7)        | 4–7              |
| `tests/gate-path.test.ts`                                            | **new**: pure tables for `gate.ts`                                                                                             | 4–7              |
| `vitest.config.ts`, `stryker.config.json`, `.dependency-cruiser.cjs` | modified: add `gate.ts`                                                                                                        | 4                |
| `docs/architecture/architecture.md`                                  | modified: module rows and rules for `gate.ts` and the `commands.ts` helpers                                                    | 4                |
| `plugin/hooks/register.ts`                                           | modified: `loadedGate`, `tool.check`, `tool.call`                                                                              | 8                |
| `plugin/tests/tool-hooks.test.ts`                                    | **new**: kit tests of the tool hooks                                                                                           | 8                |
| `README.md`, `CHANGELOG.md`                                          | modified with the behaviour                                                                                                    | 3, 8             |
| `.claude/CLAUDE.md`                                                  | modified: architecture rules and the coverage and mutation rows (4); testing item 4 (9)                                        | 4, 9             |
| `docs/design.md`, `docs/mods-api-notes.md`, `SECURITY.md`            | modified                                                                                                                       | 9                |
| `knip.json`                                                          | `gate.ts` added to `entry` only if knip reports it unused (4); removed again once `register.ts` imports it (8)                 | 4, 8 (if needed) |

`plugin/types/index.d.ts` is unchanged, because `GateState` keeps its shape.

## Step order (one commit each)

1. `check:catch` matches the real registration shape.
2. Live helpers in `commands.ts`.
3. Starting profiles in `start()`.
4. `gate.ts` building blocks, the `policy.ts` export and `Source` members, and the gate configs.
5. The shared path: not set up, `decide`, ceiling, reason text.
6. The version rule.
7. The headless conversion and the profile probe.
8. The tool hooks in `register.ts`, the harness and the kit tests, then push and check the floor jobs.
9. Design, API notes, `CLAUDE.md` and `SECURITY.md` docs.

## Rules for every step

Follow `.claude/CLAUDE.md`:

- Use the MCP tools for file and git work. Bash only for the approved `npm run` scripts.
- Write the tests first.
- Run `npm run format`, then `npm run check`, then `git_commit` with explicit `paths`.
- Use conventional commit messages.

If a precondition named in a step does not hold, write one line to `pr_info/.blocked.txt` and stop, leaving the work uncommitted. The one exception is a floor-job failure in step 8: it is found only after the push, so the commit stays, `.blocked.txt` is written and the owner is told.
