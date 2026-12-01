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

### Step 1: Built-in `git-write` profile — [step_1.md](./steps/step_1.md)

- [ ] Implementation: rewrite `tests/config-data.test.ts` (data checks and `decide` table, seen failing first), build `gitWrite` from the built-in in `tests/commands-fixtures.ts`, set the real rules in `plugin/hooks/builtin-profiles.ts`, update the pinned rules line in `tests/fixtures/readme-gate-on.txt` and `tests/commands-gate-on.test.ts`, and update `docs/design.md` ("Baseline") and `CHANGELOG.md`
- [ ] Quality checks: `npm run format` and `npm run check` pass — fix all issues
- [ ] Commit message prepared: `feat(hooks): ship the git-write built-in profile`

### Step 2: `examples/config.json` with the `issues` profile — [step_2.md](./steps/step_2.md)

- [ ] Implementation: write `tests/example-config.test.ts` (seen failing on the missing file), add `examples/config.json`, and update `docs/design.md`, `docs/architecture/architecture.md` and `CHANGELOG.md`
- [ ] Quality checks: `npm run format` and `npm run check` pass — fix all issues
- [ ] Commit message prepared: `feat(examples): add the example config with the issues profile`

## Pull Request

- [ ] PR review: review the full branch diff against the summary and both steps
- [ ] PR summary prepared
