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

### Step 1: OpenSSF Scorecard workflow — [step_1.md](./steps/step_1.md)

- [ ] Implementation: create `.github/workflows/scorecard.yml` (verbatim copy of mcp-coder's) and add the CHANGELOG bullet
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared: `ci(security): add OpenSSF Scorecard workflow`

### Step 2: `docs/repo-settings.md` and design.md — [step_2.md](./steps/step_2.md)

- [ ] Implementation: create `docs/repo-settings.md`, close the design.md "Repo setup" open item, add `repo-settings.md` to "Repo layout", add the CHANGELOG bullet
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared: `docs(repo): record repo settings in docs/repo-settings.md`

### Step 3: Required-check note in `ci.yml` and CLAUDE.md — [step_3.md](./steps/step_3.md)

- [ ] Implementation: replace the required-check header line in `.github/workflows/ci.yml` and add the Workflow bullet to `.claude/CLAUDE.md`
- [ ] Quality checks: `npm run format`, then `npm run check` — fix all issues
- [ ] Commit message prepared: `docs(ci): note that required checks follow the main ruleset`

## Pull Request

- [ ] PR review: review the full branch diff against `main` and address findings
- [ ] PR summary prepared: title and description in conventional format, including the after-merge owner checks from summary.md
