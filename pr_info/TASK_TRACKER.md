# Task Status Tracker

## Instructions for LLM

This tracks **Feature Implementation** consisting of multiple **Tasks**.

**Summary:** See [summary.md](./steps/summary.md) for implementation overview.

**How to update tasks:**

1. Change [ ] to [x] when implementation step is fully complete (code + checks pass)
2. Change [x] to [ ] if task needs to be reopened
3. Add brief notes in the linked detail files if needed
4. Keep it simple - just GitHub-style checkboxes

**Task format:**

- [x] = Task complete (code + all checks pass)
- [ ] = Task not complete
- Each task links to a detail file in steps/ folder

---

## Tasks

### Step 1: `assignment.ts` — `parseAssignmentMarker` and `checkAssignment` ([step_1.md](./steps/step_1.md))

- [x] Implementation: `tests/assignment.test.ts` rows, `plugin/hooks/assignment.ts` with both functions, coverage and dependency-cruiser gates, repo-structure test, CLAUDE.md and architecture docs
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 2: `assignment.ts` — `effectiveSet` and `revoke` ([step_2.md](./steps/step_2.md))

- [ ] Implementation: `effectiveSet` and `revoke` rows in `tests/assignment.test.ts`, both functions in `plugin/hooks/assignment.ts`
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 3: Record types, `heldBy`, `effectiveInput` and the `effectiveSet` switch ([step_3.md](./steps/step_3.md))

- [ ] Implementation: `heldBy` and `effectiveInput` rows in `tests/commands-live.test.ts`, `GateState` record types in `commands.ts` and `plugin/types/index.d.ts`, `register.ts` switched to `assignment.ts`'s `effectiveSet`, old `effectiveSet` removed, fixtures and seeds updated, CLAUDE.md and architecture docs
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 4: Subagent profile hint ([step_4.md](./steps/step_4.md))

- [ ] Implementation: new and updated rows in `tests/gate-hints.test.ts`, `tests/gate-path.test.ts`, `tests/commands-live.test.ts` and `plugin/tests/tool-hooks.test.ts`; subagent candidates in `availableProfiles`; `subagentHint` in `gate.ts`; README and CHANGELOG lines
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 5: Assignment guard and pending-record write in `tool.check` ([step_5.md](./steps/step_5.md))

- [ ] Implementation: rows for `isAgentCall`, `promptOf`, `recordPending`, `assignmentDenyText` and the kit rows (probe first); the four helpers in `commands.ts`; harness `stateDeny` option; guard and record write in `register.ts`; README and CHANGELOG lines
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 6: Binding through `agent.spawn` ([step_6.md](./steps/step_6.md))

- [ ] Implementation: `bindAssignment` rows and kit rows (probe first); `bindAssignment` in `commands.ts`; harness bottom `agent.spawn` hook; `agent.spawn` registration with pass-through `.catch` in `register.ts`; `.catch` exception in design, CLAUDE.md and architecture docs; README and CHANGELOG lines
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 7: Revocation in `/gate-off` ([step_7.md](./steps/step_7.md))

- [ ] Implementation: `switchedOff` rows and kit rows; `switchedOff` in `commands.ts`; `revoke` in the `/gate-off` `transact` step in `register.ts`; README and CHANGELOG lines
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 8: Docs sweep and the floor-types check ([step_8.md](./steps/step_8.md))

- [ ] Implementation: read the `floor-checks` result, update `docs/design.md` (Subagents, Headless runs, Failure, Code structure, Events, State line) and the README status line
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

## Pull Request

- [ ] PR review: review the full branch diff against `main`, address findings
- [ ] PR summary prepared (note the departures: gate rows in `tests/gate-hints.test.ts` instead of `tests/gate-path.test.ts`, and any engine-refused spawn row from step 6)
