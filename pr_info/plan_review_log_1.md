# review-plan review log 1

## Round 1 — 2026-12-04

**Findings**:

pr_info/steps/step_5.md:1 — medium — Step 5 is too big for one TDD commit. It covers the write chain, `readLog` and `writeEntry`, logging in three hook paths (`tool.check` normal path, `tool.call` deny, Claude Code deny in its try/catch), 16 groups of kit tests and every log doc update. Split it in two: 5a, the writer plus normal-path `tool.check` logging with the writer, concurrency and `logFailing` rows; 5b, the `tool.call` deny, the Claude Code deny safety path, the `tool_use_id` and secret rows, and the remaining docs.
pr_info/steps/step_1.md:5 — medium — Step 1 adds the `AbovePrompt` `ui.render` hook and the `$.ui.mount` probe, but the issue's floor check ("Confirm the floor has `AbovePrompt`…; stop and report if not") is only planned in step 5. By then steps 1–4 are already pushed on top of a possibly broken floor. Add the `floor-checks` CI check for `AbovePrompt` to step 1, and keep `clock.now`/`session.id` in the step that first uses them.
pr_info/steps/step_5.md:5 — medium — The prompt says to check CI with `check_branch_status` "after pushing", then says to finish with format, check, commit and push, so the order contradicts itself. Also, `floor-checks` is not a required check, so a red run blocks nothing unless the step explicitly waits for that job and reads its result.
pr_info/steps/step_3.md:46 — low — `plugin/tests/harness.ts:53` already records that "a throwing test hook is skipped by the kit". A rejecting `write` gate will probably not make `$.fs.write` reject. Lead with the `{ deny: … }` answer (the `stateDeny` pattern) and drop the reject-first approach with its fallback.
pr_info/steps/step_6.md:110 — low — The "`read` override that rejects for the log path" row only works if the log is seeded through `files`. If it isn't, `fs.exists` is false and the empty text comes back. And if the mod wrote the log, step 3 bypasses the override for that file. Say in the row that the log must be seeded.
pr_info/steps/summary.md:62 — low — The issue asks to check whether a subagent's `$.session.id()` returns the main session id and to document the result. The plan only records it as unverified. Name the sources looked at (engine type docs, `docs/mods-api-notes.md`) so "unverified" is an informed result, or flag this explicitly as a deviation from the issue.

**Decisions**:

tasks

- Split pr_info/steps/step_5.md into two steps and update pr_info/steps/summary.md to match. Step 5a covers the write chain (`readLog`, `writeEntry`) and logging on the normal `tool.check` path, with the writer, concurrency and `logFailing` kit test rows. Step 5b covers logging on the `tool.call` deny path and on the Claude Code deny safety path (its try/catch), the `tool_use_id` and secret rows, and the remaining log doc updates. Renumber the later steps and their cross-references if needed.
- Move the floor check for `AbovePrompt` into pr_info/steps/step_1.md, the step that adds the `AbovePrompt` `ui.render` hook and the `$.ui.mount` probe. The floor-checks CI check confirms the floor has `AbovePrompt` there, and the step says to stop and report if it does not. Remove that check from step 5. Keep `clock.now`/`session.id` in the step that first uses them.
- Fix the CI instruction order in the step that now holds the CI check (step 1 after the move, and any step 5a/5b text about it). The order is `npm run format`, `npm run check`, commit, push, then `check_branch_status`. Say explicitly to wait for the non-required `floor-checks` job, read its result, and stop and report if it is red.
- In pr_info/steps/step_3.md around line 46, lead with the `{ deny: … }` answer (the `stateDeny` pattern) for the `write` gate. Drop the reject-first approach and its fallback, citing plugin/tests/harness.ts:53: a throwing test hook is skipped by the kit.
- In pr_info/steps/step_6.md around line 110, state in the `read`-override-rejects-for-the-log-path row that the log must be seeded through `files`, not written by the mod. Otherwise `fs.exists` is false, or step 3 bypasses the override.
- In pr_info/steps/summary.md around line 62, record the subagent `$.session.id()` question as an informed result: name the sources checked (the engine type docs in plugin/.claude-plugin/types/claude-code/index.d.ts and docs/mods-api-notes.md) and what they show. If it stays unverified, flag it explicitly as a deviation from the issue.

**Changes**:

applied
applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-04

**Findings**:

pr_info/steps/step_1.md:124 — medium — No kit row tests the acceptance criterion "the band draws only in the mod's own `AbovePrompt` slot". Row 7 covers only the survey pass-through, and the matcher relies on the default `plugin` key without any test showing it. Add a row that mounts another plugin's `AbovePrompt` (`plugin: "other"`) and finds no Text containing `mode-gate:`. If the kit cannot mount an unknown plugin, say so in the step instead.
pr_info/steps/step_4.md:117 — low — `withLogFailing` has an `undefined` → `initial()` branch, but the `commands-state` rows only pass defined gates. The coverage gate requires 95% branches per file on `commands.ts`. Add a row for `withLogFailing(undefined, true)` so that branch is covered.

**Decisions**:

tasks

- In pr_info/steps/step_1.md around line 124, add a kit row for the acceptance criterion "the band draws only in the mod's own `AbovePrompt` slot". The row mounts another plugin's `AbovePrompt` (`plugin: "other"`) and asserts that no Text containing `mode-gate:` is rendered. If the kit cannot mount an unknown plugin, say so in the step and explain how the criterion is covered instead.
- In pr_info/steps/step_4.md around line 117, add a `commands-state` row for `withLogFailing(undefined, true)` so that the `undefined` → `initial()` branch is covered under the 95% per-file branch threshold on `commands.ts`.

**Changes**:

applied
applied
applied

## Round 3 — 2026-12-04

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
