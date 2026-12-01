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

### Step 1: `check:catch` matches the real `on(event, matcher?, hook)` shape — [step_1.md](./steps/step_1.md)

- [x] Implementation: rewrite `tests/check-gating-catch.test.ts` rows, then `callEnd`, `findUncaught` and `run(source)` in `scripts/check-gating-catch.mjs`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared: `fix(scripts): check:catch matches on(event, matcher?, hook) registrations`

### Step 2: Live helpers in `commands.ts` — [step_2.md](./steps/step_2.md)

- [x] Implementation: `tests/commands-live.test.ts`, then `dropAllows`, `effectiveSet` and `availableProfiles` in `plugin/hooks/commands.ts`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared: `feat(hooks): add effective set, available profiles and dropAllows helpers`

### Step 3: Starting profiles from `MODE_GATE_PROFILES` — [step_3.md](./steps/step_3.md)

- [x] Implementation: start rows in `tests/commands-state.test.ts`, kit rows in `plugin/tests/gate.test.ts`, export `HOME` in the harness, `start()` applies `config.startProfiles`; update `README.md` and `CHANGELOG.md`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared: `feat(hooks): apply MODE_GATE_PROFILES at the first session start`

### Step 4: `gate.ts` building blocks, `policy.ts` export and gate configs — [step_4.md](./steps/step_4.md)

- [x] Implementation: `tests/gate-path.test.ts` first rows, new `plugin/hooks/gate.ts` (normalisers, `effectiveCeiling`, `answerOf`, `catchAction`), `policy.ts` exports `fromClaude` and `Source` gains `version` and `ceiling`; add `gate.ts` to vitest coverage, Stryker and dependency-cruiser; update `.claude/CLAUDE.md` and `docs/architecture/architecture.md` (and `knip.json` only if needed)
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared: `feat(hooks): add gate.ts normalisers, ceiling helper, answerOf and catchAction`

### Step 5: The shared path — not set up, `decide`, ceiling, reason text — [step_5.md](./steps/step_5.md)

- [x] Implementation: path rows in `tests/gate-path.test.ts`, then `gateDecision` with `notSetUpDecision`, `ceilingStep`, `reasonOf` and `withReason` in `plugin/hooks/gate.ts`
- [x] Quality checks: `npm run format`, `npm run check` — fix all issues
- [x] Commit message prepared: `feat(hooks): add the shared gate path with not-set-up, ceiling and reason text`

### Step 6: The version rule — [step_6.md](./steps/step_6.md)

- [ ] Implementation: version rows in `tests/gate-path.test.ts`, then `versionRule` in `plugin/hooks/gate.ts`, called for a set-up mod
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared: `feat(hooks): turn the mod's allow rules off until the version check passes`

### Step 7: Headless conversion and the profile probe — [step_7.md](./steps/step_7.md)

- [ ] Implementation: headless rows in `tests/gate-path.test.ts`, then `headlessStep` and `profileProbe` in `plugin/hooks/gate.ts`, called after the ceiling step
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared: `feat(hooks): turn the mod's asks into denies where nobody can answer`

### Step 8: Tool hooks in `register.ts`, harness and kit tests — [step_8.md](./steps/step_8.md)

- [ ] Implementation: harness bottom `tool.check`, `tool.call` and `tool.run` answers, `plugin/tests/tool-hooks.test.ts` (probe rows first), `loadedGate`, `depsFor` and the `tool.check` and `tool.call` registrations in `plugin/hooks/register.ts`, export `LoadedGate`, revert any `knip.json` entry from step 4; update `README.md` and `CHANGELOG.md`
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared: `feat(hooks): gate tool.check and Bash tool.call through the shared path`
- [ ] Push and confirm the four floor jobs pass (`check_branch_status`)

### Step 9: Design, API notes, CLAUDE.md and SECURITY.md docs — [step_9.md](./steps/step_9.md)

- [ ] Implementation: doc edits in `docs/design.md`, `docs/mods-api-notes.md`, `.claude/CLAUDE.md` (testing item 4) and `SECURITY.md`
- [ ] Quality checks: `npm run format`, `npm run check` — fix all issues
- [ ] Commit message prepared: `docs: describe the shared gate path, tool hooks and headless behaviour`

## Pull Request

- [ ] PR review: review the full branch diff against `main` and address findings
- [ ] PR summary prepared: title and description in conventional format, linking issue #14
