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

### Step 1: Pin the `/gate-why` example to `Bash(git commit -m *)` — [step_1.md](./steps/step_1.md)

- [x] Implementation (tests + production code): change the rule in the `whyText` README test (fails first), then fix the fixture and the README `/gate-why` block
- [x] Quality checks (`npm run format`, `npm run check`) — fix all issues
- [x] Commit message prepared

### Step 2: `tests/readme-examples.test.ts` and the README parts it checks — [step_2.md](./steps/step_2.md)

- [ ] Implementation (tests + production code): write `tests/readme-examples.test.ts` (fails first), then add the command examples, What it can reach, What it allows, the script list and the metacharacter table to `README.md` in place
- [ ] Quality checks (`npm run docs:lint`, `npm run format`, `npm run check`) — fix all issues
- [ ] Commit message prepared

### Step 3: Restructure the README around reach, allows and limits — [step_3.md](./steps/step_3.md)

- [ ] Implementation (tests + production code): reorder `README.md` sections, move existing text and add every content checklist item; `tests/readme-examples.test.ts` keeps passing
- [ ] Quality checks (`npm run docs:lint`, `npm run format`, `npm run check`) — fix all issues
- [ ] Commit message prepared

### Step 4: SECURITY.md — threat model, path tiers and known limits — [step_4.md](./steps/step_4.md)

- [ ] Implementation (tests + production code): rewrite `SECURITY.md` with Threat model, Path guards, Known limits, Conditional limitations and the reporting scope
- [ ] Quality checks (`npm run docs:lint`, `npm run format`, `npm run check`) — fix all issues
- [ ] Commit message prepared

### Step 5: Close the marketplace-name item and add the changelog entry — [step_5.md](./steps/step_5.md)

- [ ] Implementation (tests + production code): edit `docs/design.md`, `.claude/CLAUDE.md` and `CHANGELOG.md` as specified
- [ ] Quality checks (`npm run docs:lint`, `npm run format`, `npm run check`) — fix all issues
- [ ] Commit message prepared

## Pull Request

- [ ] PR review: review the full branch diff against `main` and address findings
- [ ] PR summary prepared
