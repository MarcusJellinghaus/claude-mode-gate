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

### Step 1: Doc comments on every export in `plugin/hooks/` — [step_1.md](./steps/step_1.md)

- [x] Implementation: `/** */` doc comments on all exports in the seven `plugin/hooks/*.ts` files (comments only, `//` converted, file headers kept)
- [x] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [x] Commit message prepared

### Step 2: jsdoc rules in `eslint.config.js`, with their test and docs — [step_2.md](./steps/step_2.md)

- [ ] Implementation: `tests/eslint-jsdoc.test.ts` (failing first), jsdoc rule list in `eslint.config.js`, doc-comment fixes reported by lint, `CHANGELOG.md` line, `.claude/CLAUDE.md` and `docs/design.md` edits
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared

## Pull Request

- [ ] PR review: review the full branch diff against the base branch and address findings
- [ ] PR summary prepared
