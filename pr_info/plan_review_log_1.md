# review-plan review log 1

## Round 1 — 2026-12-04

**Findings**:

pr_info/steps/step_6.md:126 — medium — Several no-binding kit rows can pass for the wrong reason. Per the engine types, a spawn with `parentAgentId: "x"` (an id the session doesn't know) answers `{ deny }` before reaching the bottom hook, and `resume` is engine-handled too. "No binding" would then come from the refusal, not from `bindAssignment`'s checks, and the security-negative row proves nothing. Each row should also assert that the spawn reached the bottom hook (`h.log` holds `agent.spawn <id>`) and resolved with an `agentId`; if the kit refuses first, the row should say so and rely on the `commands-live` rows.

pr_info/steps/step_4.md:44 — low — The candidate helper finds the parent's held set through the stored string (`entry.parent === "main" ? undefined : …`), which is the "string main" conflation the issue rules out for held sets. A child of an agent whose id is `main` gets the main session's active profiles offered in its hint. The hint is text only, but the plan should name this as a known limitation, or derive the main-session case some other way.

pr_info/summary.md:118 — low — `effectiveSet` applies an assigned name only while it is in the main session's `active`, not the caller's actual held set (the parent chain). For grandchildren this relies on `revoke` keeping state in step, which the issue says not to rely on ("even though `revoke` keeps them in step"). The issue's `effectiveSet` signature limits this, so the plan should state the deviation outright and reference that issue constraint.

pr_info/steps/step_4.md:80 — low — `tests/gate-path.test.ts` is already at 745 of the 750-line limit, and step 4 lengthens several message literals in it. The step should warn about the limit and say where any spill goes (`tests/gate-hints.test.ts`). It also departs from the acceptance criterion, which names `gate-path.test.ts` for the new gate rows, without saying so.

pr_info/steps/step_5.md:73 — low — The main-session not-held text tells the user to run `/gate-on`. In a headless main session nobody can run it, which contradicts the existing `gate.ts` rule never to suggest `/gate-on` when headless. The plan only justifies `/gate-on` for the non-delegable wording, which the issue fixes. It should either give the main-session not-held text a headless variant or name this as an accepted exception.

**Decisions**:

tasks

- In pr_info/steps/step_6.md (around line 126), make every no-binding kit row also assert that the spawn reached the bottom hook (`h.log` contains `agent.spawn <id>`) and resolved with an `agentId`. If the engine refuses a case first, such as an unknown `parentAgentId` or `resume`, state that in the row and point to the `commands-live` rows that cover `bindAssignment`'s checks. That way the security-negative row only passes for the right reason.
- In pr_info/steps/step_4.md (around line 44), stop looking up the parent's held set by comparing against the stored string `"main"`. Detect the main-session case some other way than the parent id string, in line with the issue's rule against treating the string `main` as the main session for held sets. If that is not practical, state outright that a child of an agent whose id is `main` gets the main session's active profiles in its hint, and that this is a known limitation.
- In pr_info/summary.md (around line 118), state outright that `effectiveSet` applies an assigned name only while it is in the main session's `active` set, not the caller's held set along the parent chain. Say that for grandchildren this relies on `revoke` keeping state in step, and name this as a deliberate deviation forced by the `effectiveSet` signature the issue specifies. Reference the issue's constraint.
- In pr_info/steps/step_4.md (around line 80), warn that `tests/gate-path.test.ts` is at 745 of its 750-line limit. Say that new or lengthened rows that would push it over go into `tests/gate-hints.test.ts`, and note this as a departure from the acceptance criterion that names `gate-path.test.ts`.
- In pr_info/steps/step_5.md (around line 73), add a headless variant of the main-session not-held text that does not suggest `/gate-on`. This keeps to the existing `gate.ts` rule never to suggest `/gate-on` when headless.

**Changes**:

applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-04

**Findings**:

pr_info/steps/step_3.md:60 — low — Step 3 removes `effectiveSet` from `commands.ts`, but no step updates the docs that still list "effective set" among its live helpers: `.claude/CLAUDE.md:150` (Architecture rules), and `docs/architecture/architecture.md:14` and `:38`. Steps 1 and 6 already edit both files, and step 8 only updates `docs/design.md`. Add the fix to step 3, or to step 8's WHERE.
pr_info/steps/step_8.md:47 — low — Step 8 says to leave the `assignment.ts` Code structure entry unchanged, but that entry (`docs/design.md:231`) contains "(`profileHint` lives in `gate.ts`)". The step's "Done when" check (line 58) requires no `profileHint` left in `docs/design.md`, so the two instructions contradict each other. Tell the implementer to replace that parenthetical with `subagentHint`.

**Decisions**:

tasks

- Add a doc update to pr_info/steps/step_3.md, or to step 8's WHERE list. Remove "effective set" from the list of `commands.ts` live helpers in `.claude/CLAUDE.md` (Architecture rules, around line 150) and in `docs/architecture/architecture.md` (around lines 14 and 38), since step 3 removes `effectiveSet` from `commands.ts`.
- In pr_info/steps/step_8.md (around line 47), have the implementer replace the parenthetical "(`profileHint` lives in `gate.ts`)" in the `assignment.ts` Code structure entry of `docs/design.md` with its `subagentHint` equivalent, instead of leaving the entry unchanged. That keeps the step consistent with its 'Done when' check that no `profileHint` remains in `docs/design.md`.

**Changes**:

applied
applied
applied

## Round 3 — 2026-12-04

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
