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

### Step 1: Register the new events as pass-through hooks and check them at the floor

[Detail](./steps/step_1.md)

- [x] Implementation (tests + production code)
- [x] Quality checks — fix all issues
- [x] Commit message prepared
- [x] Floor jobs read after push (green, or blocker written to `pr_info/.blocked.txt`)

### Step 2: `log-lines.ts` — masking and cutting

[Detail](./steps/step_2.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 3: `log-lines.ts` — the `check` line; `isUnder` and `driveOf` move to `paths.ts`

[Detail](./steps/step_3.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 4: `log-lines.ts` — the event lines

[Detail](./steps/step_4.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 5: `log-lines.ts` — the session line and the machine name

[Detail](./steps/step_5.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 6: `log-format.ts` — file names, parts and `/gate-why` over several files

[Detail](./steps/step_6.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 7: Config — `machine`, the new env names, the default `logDir`, a too broad `logDir` ignored

[Detail](./steps/step_7.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 8: Guard — deny the whole log folder

[Detail](./steps/step_8.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 9: State — `logFailing` reason, skill history, the `/gate-status` `Log:` line

[Detail](./steps/step_9.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared

### Step 10: `log-hooks.ts` — the write queue; switch `check` lines, `/gate-why` and `/gate-status` to the new log; remove the old log

[Detail](./steps/step_10.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared
- [ ] Floor jobs read after push (green, or fixed / blocker written as the summary describes)

### Step 11: Wire the event lines, the skill history and the agent types

[Detail](./steps/step_11.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared
- [ ] Floor jobs read after push (green, or fixed / blocker written as the summary describes)

### Step 12: Wire the session line, one per new session id

[Detail](./steps/step_12.md)

- [ ] Implementation (tests + production code)
- [ ] Quality checks — fix all issues
- [ ] Commit message prepared
- [ ] Floor jobs read after push (green, or fixed / blocker written as the summary describes)

## Pull Request

- [ ] PR review: all changes reviewed against issue #89 and the plan
- [ ] PR summary prepared
