# Plan Review Log 2 — Issue #89

Supervised review of the implementation plan in `pr_info/steps/`. It continues `plan_review_log_1.md`, whose run stopped at the round limit.

The user delegated all decisions to the supervisor for this run.

## Round 1 — 2026-12-23

**Findings**: branch up to date with `main`; no steps implemented yet.

1. (high) The drain cannot read the gate state and uses a stale copy after a config load.
2. (high) The held `/clear` session line makes `session.end` load the config, against its tight time limit.
3. (high) The `drained()` test helper cannot be built from `session.waitUntil`.
4. (high) Several steps would leave `npm run check` red: affected kit tests are not named.
5. (medium) Cutting a value before masking can leave a secret readable.
6. (medium) A `logDir` containing the project or home folder would deny all writes there.
7. (medium) No step updates the "one exception" `.catch` rule or `docs/architecture/architecture.md`.
8. (medium) The agent type on `check` lines has no source.
9. (medium) `done` lines would log error text, which can hold tool output.
10. (medium) The `logged` signature does not compile.
11. (medium) The test harness cannot show log folders as existing.
12. (low) `deps` on every queued line is unused.
13. (low) Unused exports and an unreachable "all sessions" branch.
14. (low) `prompted` lines lack the input needed to join them to `check` lines.
15. (low) The floor result arrives late.

**Decisions**:

- 1, 3, 4, 5, 7, 9, 10, 11, 12, 13, 14: accepted. 12 reverses a round 3 decision of log 1, because the line's own closure already carries the values.
- 2: solved by a simpler design. The queue writes a session line before the first line of an unseen session id; `session.end` queues nothing. This also covers `/resume`.
- 6: warn, ignore the key and use the default folder. A config error would drop the user's deny rules; documenting it only would leave the project locked.
- 8: keep the field, since the issue requires it. A module-level map from agent id to type, null when unknown.
- 9: success or failure and `interrupted` only. The issue says tool output is never logged.
- 15: no restructuring; step 1 states how the floor check runs and when to stop.

Findings of log 1 without a recorded decision: the early return on an empty `logDir` and the state key are covered by 1, the broad `logDir` by 6, the `.catch` rule by 7, and the settings-change hook by the hand-written body already in step 12.

**User decisions**: none needed. The user agreed to 6 and 9 when told about them, and asked the supervisor to approve the plan once it converges.

**Changes**: `summary.md`, steps 1 to 8 and 10 to 12. `isUnder` and `driveOf` move to `paths.ts` so the config check can use them. New known gaps are listed in the plan.

**Status**: committed

## Round 2 — 2026-12-23

**Findings**: branch up to date with `main`; no problem found in the write queue's data flow.

1. (high) The secret-name pattern is not linear and now runs on uncut input, so a crafted command could stall a hook.
2. (high) Step 11 leaves existing `gate.test.ts` tests failing (reset, origins, env names).
3. (high) Steps 10 to 12 break or hollow out kit tests the plan does not name (`guard-hooks.test.ts`, the moved log tests, `gate.test.ts:824`).
4. (medium) `/gate-status` fails when the log folder cannot be looked up, which is when the log is failing.
5. (medium) Escaped JSON in a shell argument is logged unmasked.
6. (supervisor) The escaped-quote known gap from round 1 should be closed.

**Decisions**: all accepted as straightforward improvements. The masking patterns had to be probed before going into the plan. The warning for an ignored `logDir` stays as it is: `/gate-check` shows it at once, `/gate-status` from the next config load, like every other config warning.

**User decisions**: none needed.

**Changes**: `summary.md` and steps 2, 10, 11 and 12. The new patterns gave the expected text on all 37 masking cases and left 7 texts without a secret unchanged; the slowest hostile input of 100,000 characters took 1.5 ms. Three smaller masking gaps are listed in step 2.

**Status**: committed

## Round 3 — 2026-12-23

**Findings**: branch up to date with `main`; all 13 line kinds are built and wired; no design questions.

1. (medium) Credentials in a URL (git remote, `git clone`) are logged unmasked.
2. (low) The floor check covers the new events only, not the new `$` operations and fields.
3. Small points the reviewer marked "no plan change needed".

**Decisions**:

- 1: accepted. The pattern had to be probed first; it runs after the two existing ones.
- 2: accepted with a change. A missing operation or field keeps its runtime guard and gets a small local type; work stops only when a required line becomes impossible. The issue asks to stop for events only.
- 3: the points that could lead to wrong log data went in as short clarifications (`insideRoot` for `~/` paths, the source of the root, the mode on `denied` lines, a missing approver, the settings read type), and the extra existing tests are named.

**User decisions**: none needed.

**Changes**: `summary.md`, steps 2 to 5 and 7 to 12. All 23 URL cases passed; 100,000 hostile characters took at most 1.3 ms for all three patterns. New known gap: for a remote such as `https://x-access-token:…@host/repo`, the host and repo are masked too.

**Status**: committed

## Round 4 — 2026-12-23

**Findings**: branch up to date with `main`; nothing found that lets logging change, block or delay a permission decision.

1. (medium) `inputFields` can be read as logging the whole input of any unlisted tool, for example an `Agent` prompt, and an input key could overwrite a decision field. No planned test covers it.
2. (small) The step 10 sample does not name the `$` that the root lookup needs.
3. (small) Secrets passed as separate words (`--password x`) are not masked and not listed as a gap.

**Decisions**: all three accepted. The reviewer's other points need no plan change. Logging PowerShell commands in full was left out, because the issue names Bash only; it was suggested to the user as a later issue.

**User decisions**: none needed.

**Changes**: steps 2, 3, 4 and 10. Only named input fields are logged, decision fields are set last, and negative tests cover both.

**Status**: committed

## Round 5 — 2026-12-23

**Findings**: nothing must change. The branch is up to date with `main`. No line kind is planned to log file contents, prompt text or tool output, and no input field can overwrite another field.

**Decisions**: the reviewer's smaller points need no plan change. The useful ones are hints for the implementer:

- Pick the fields of `judge` lines and of Claude Code's part of `check` lines by name.
- Spread the builder's fields before `kind`, `time` and `session`.
- Log `path`, `skill` and `command` only when they are strings.
- README: next to "prompt text is never logged", say that slash command arguments and shortened MCP arguments are.
- The negative `tool.list` test needs a second plugin; `guard-hooks.test.ts` has a probe plugin.

**User decisions**: none needed.

**Changes**: none

**Status**: no changes needed

## Final Status

- **Rounds**: 5. Rounds 1 to 4 changed the plan, round 5 did not.
- **Plan commits**: `21b9cdd`, `0d59d13`, `f1b769b`, `f3aaef1`.
- **Result**: the plan is ready for implementation. The user asked the supervisor to approve it once a round needed no changes.
- **To verify during implementation**: whether `$` calls still run after their hook has returned (step 10 tests it), and the floor jobs after steps 1, 10, 11 and 12.
