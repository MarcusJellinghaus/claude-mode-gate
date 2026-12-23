# review-plan review log 1

## Round 1 — 2026-12-23

**Findings**:

pr_info/steps/step_11.md:55 — high — Step 10 and step 11 disagree on where the log folder comes from. Step 10 passes `logDir` into each `enqueue` call (step_10.md:45-50), and its drain uses a single `logDir` for the whole round. Step 11's `logged` has no `logDir` and calls `enqueue` without it (step_11.md:65), while its HOW says the queue reads it through `loadedGate`, which lives in `register.ts` (that nothing may import) and writes state as it loads. Pick one source, for example a `logDirOf(g)` callback passed in the way `transact` is, and make both steps use it.
pr_info/steps/step_10.md:93 — medium — The session id is read when the queue drains, not when the hook runs, and so is `promptId` (step_10.md:77). After `/clear` the process continues under a new session id, so lines queued before `/clear` but drained after it land in the new session's file with the wrong `session`, and `promptId` can belong to a later prompt. Start the `$.session.id()` and `$.session.info()` promises when the line is queued, as `clockOf` does, and add a test that queues lines across a `/clear`.
pr_info/steps/step_12.md:13 — medium — `logSession` from `session.end` must only run when `e.reason === "clear"`. `session.end` also fires on exit, `resume`, `other` and `unload`, and on `unload` `$` stops answering once the hook returns. Without the check these write session lines wrongly labelled `clear`, or set `logFailing`. Add a negative test to step 12's TESTS, for example `prompt_input_exit` writes no session line.
pr_info/steps/step_12.md:32 — medium — `sessionFacts($, g, trigger)` has no way to reach `loadDeps` or the trusted env. Both live in `register.ts`, which nothing may import, yet HOW (step_12.md:46) says the env names come through `loadDeps`. Pass a deps function or the trusted env into `logSession` and `sessionFacts`, and show it in the signatures.
pr_info/steps/step_10.md:1 — medium — Step 10 is too big for one commit: the new queue, switching the check lines, `/gate-why` over several files, `/gate-status`, removing the old writer, harness ops, a dependency-cruiser rule, moving tests and four doc rewrites, with 11 kit test cases. Move the pure `whyText(texts, args)` rework and its `tests/log-format.test.ts` cases into step 6, so step 10 is only wiring.
pr_info/steps/step_10.md:21 — medium — Once hooks stop awaiting the log, the kit tests have no reliable way to wait for a write. That covers today's `tool-hooks.test.ts` asserts on the file and `logFailing` right after `await $.tool.check`, and the new step 10 to 12 tests. The harness change only "answers `session.waitUntil`". It should keep the work it receives, or offer a `drained()` helper, and TESTS should say the assertions await it.
pr_info/steps/step_10.md:18 — medium — `log-hooks.ts` is a new module that uses `$`, but no structure test pins that it never writes state directly (`$.state.set`, `$.store`). The existing test in `tests/repo-structure.test.ts` covers only `register.ts`. Add `tests/repo-structure.test.ts` to step 10's WHERE and TESTS for `log-hooks.ts`.
pr_info/steps/step_11.md:40 — low — Every `command.run` that is not `gate-*` (for example `/clear`, `/model` or another plugin's command) goes into the main loop's skill history, though the issue tracks typed `/name` skills. Narrow the filter, or list this as a known gap next to "Whether a typed /skill raises command.run".
pr_info/steps/step_10.md:108 — low — The engine has no `$.fs.mkdir` op, and the kit's `fs.write` mock cannot show what the real engine does. `docs/mods-api-notes.md:261` already records that `$.fs.write` creates the folders it needs, so drop the conditional fallback.
pr_info/steps/step_2.md:14 — low — The coverage list in the `test:coverage` row of the `.claude/CLAUDE.md` Commands table also needs `log-lines.ts`. Add it to step 2's WHERE next to the `vitest.config.ts` change.

**Decisions**:

tasks

- Make step 10 and step 11 agree on where the log folder comes from. Pass a `logDirOf(g)` callback into the log queue the same way `transact` is passed. Use it in step 10's `enqueue` and drain (step_10.md:45-50) and in step 11's `logged` (step_11.md:55-65). Remove the claim in step 11's HOW that the queue reads the folder through `loadedGate` in `register.ts`.
- In step_10.md (around lines 77 and 93), start the `$.session.id()` and `$.session.info()` promises (session and promptId) when a line is queued, as `clockOf` does, not when the queue drains. Add a step 10 test that queues lines before a `/clear` and drains them after it, and checks that they land in the old session's file with the old session id and promptId.
- In step_12.md (around line 13), only call `logSession` from `session.end` when `e.reason === "clear"`. Add a negative test to step 12's TESTS: a `session.end` with reason `prompt_input_exit` (and `unload`) writes no session line and leaves `logFailing` unchanged.
- In step_12.md (lines 32 and 46), pass a deps function (or the trusted env) into `logSession` and `sessionFacts`, and show it in their signatures. Nothing must need to import `register.ts` to reach `loadDeps` or the env names.
- Move the pure `whyText(texts, args)` rework and its `tests/log-format.test.ts` cases from step_10.md into step_6.md, so step 10 holds only wiring. Update the WHERE, WHAT and TESTS of both steps.
- In step_10.md (around line 21), extend the kit harness so it keeps the promises passed to `session.waitUntil` and offers a `drained()` helper. Have step 10's TESTS state that existing `tool-hooks.test.ts` assertions on the log file and `logFailing`, and the new tests in steps 10 to 12, await `drained()` before they assert.
- Add `tests/repo-structure.test.ts` to step_10.md's WHERE and TESTS, with a case that `plugin/hooks/log-hooks.ts` never writes state directly (no `$.state.set`, no `$.store`).
- In step_11.md (around line 40), list as a known gap that every non-`gate-*` `command.run` (for example `/clear`, `/model` or another plugin's command) goes into the skill history. Put it next to the existing 'Whether a typed /skill raises command.run' item.
- In step_10.md (around line 108), drop the conditional `$.fs.mkdir` fallback. Rely on `$.fs.write` creating the folders it needs, as recorded in docs/mods-api-notes.md:261.
- In step_2.md (around line 14), add `.claude/CLAUDE.md` to WHERE: append `log-lines.ts` to the coverage list in the `test:coverage` row of the Commands table, next to the `vitest.config.ts` change.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
applied
applied
applied
applied
