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

### Step 1: Privileged agents — gate-path rows and the design decision

See [step_1.md](./steps/step_1.md).

- [ ] Implementation: lift `profile` to module level and add the two unbound-subagent `git_commit` rows in `tests/gate-path.test.ts`; record decision (a) and its precondition in `docs/design.md` (Subagents) and add #52 to the Work plan
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 2: Drift test — the agents' guard-line scripts are in the example baseline

See [step_2.md](./steps/step_2.md).

- [ ] Implementation: in `tests/example-config.test.ts`, remove the stale comment and add the drift test scraping the `agent-bash-guard.mjs` lines of `.claude/agents/*.md` against the example baseline
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 3: `.claude/README.md` and the link from `.claude/CLAUDE.md`

See [step_3.md](./steps/step_3.md).

- [ ] Implementation: create `.claude/README.md`, link it from `.claude/CLAUDE.md`, add the `CHANGELOG.md` line, and verify the dependency grep against the README
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared

## Pull Request

- [ ] PR review: review the full branch diff against the summary and all steps
- [ ] PR summary prepared
