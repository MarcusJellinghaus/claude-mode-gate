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

### Step 1: Remove the shipped baseline and the `issues` built-in

See [step_1.md](./steps/step_1.md).

- [x] Implementation (tests + production code): delete `plugin/hooks/baseline.ts`, drop `issues` from `builtin-profiles.ts`, simplify `config.ts`, update tests, architecture rules, docs, taglines and CHANGELOG
- [x] Quality checks (`npm run format`, `npm run check`) — fix all issues
- [x] Commit message prepared: `refactor(config): drop the shipped baseline and the issues built-in`

### Step 2: The not-set-up result and the missing-explicit-file error

See [step_2.md](./steps/step_2.md).

- [x] Implementation (tests + production code): add `tests/config-not-set-up.test.ts` and `DEFAULT_CONFIG`, add the `setUp: false` variant and `missingExplicit` error to `config.ts`, extend CHANGELOG
- [x] Quality checks (`npm run format`, `npm run check`, `config.ts` coverage ≥ 95%) — fix all issues
- [x] Commit message prepared: `feat(config): report not set up and reject a missing MODE_GATE_CONFIG file`

### Step 3: `docs/design.md` matches #51 again

See [step_3.md](./steps/step_3.md).

- [x] Implementation (docs only): restore #51's passages in `docs/design.md` and fix the remaining #54 passages
- [x] Quality checks (`npm run format`, `npm run check`) — fix all issues
- [x] Commit message prepared: `docs(design): no shipped baseline, one built-in, not set up at the default path`

## Pull Request

- [ ] PR review: review the full branch diff against `main` and address findings
- [ ] PR summary prepared: conventional title and description, no attribution footer
