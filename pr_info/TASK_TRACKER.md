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

### Step 1: `scripts/claude-version.mjs`, the repo-side version check

See [step_1.md](./steps/step_1.md).

- [x] Implementation: `tests/claude-version.test.ts` first, then `scripts/claude-version.mjs` (`parseVersion`, `atLeast`, `floorOf`, `launcherVerdict`, `main`)
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 2: `engines` in `plugin.json` and the `check:manifests` rule

See [step_2.md](./steps/step_2.md).

- [x] Implementation: extend `tests/check-manifests.test.ts`, then `scripts/check-manifests.mjs` (`engineProblems`) and `plugin.json` (`engines`); docs in README.md, CHANGELOG.md, `docs/design.md`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 3: launchers call `scripts/claude-version.mjs`

See [step_3.md](./steps/step_3.md).

- [x] Implementation: rewrite `tests/launcher.test.ts` (five cases), then `claude.bat` and `claude.sh`; CHANGELOG.md
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 4: `plugin/hooks/engine-version.ts`, the pure runtime classifier

See [step_4.md](./steps/step_4.md).

- [x] Implementation: `tests/engine-version.test.ts` and `tests/repo-structure.test.ts` first, then `plugin/hooks/engine-version.ts`, `.dependency-cruiser.cjs`, `vitest.config.ts`, `stryker.config.json`; docs in `.claude/CLAUDE.md`, `docs/architecture/architecture.md`, `docs/design.md`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 5: `versionOk` in the `gate` state

See [step_5.md](./steps/step_5.md).

- [x] Implementation: `tests/commands-state.test.ts` first, then `plugin/hooks/commands.ts` (`start`, `reset`) and `plugin/types/index.d.ts`; `docs/design.md`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 6: the runtime version check in `session.start`

See [step_6.md](./steps/step_6.md).

- [x] Implementation: `plugin/tests/harness.ts` and `plugin/tests/gate.test.ts` first, then `checkVersion` in `plugin/hooks/register.ts`; docs in SECURITY.md, CHANGELOG.md, `docs/design.md`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared

### Step 7: the `floor-checks` CI job

See [step_7.md](./steps/step_7.md).

- [ ] Implementation: `floor-checks` job in `.github/workflows/ci.yml`; docs in `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, CHANGELOG.md; after the commit, push and check the `(floor)` CI results
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

### Step 8: the daily `claude-code-latest.yml` workflow

See [step_8.md](./steps/step_8.md).

- [ ] Implementation: `.github/workflows/claude-code-latest.yml`; docs in `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, CHANGELOG.md
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared

## Pull Request

- [ ] PR review: review the full branch diff against the plan and fix what it finds
- [ ] PR summary prepared
