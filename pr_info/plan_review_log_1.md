# review-plan review log 1

## Round 1 — 2026-11-30

**Findings**:

pr_info/steps/step_4.md:43 — medium — The `floor undefined → false` branch in `versionPasses` can never run, because `FLOOR` is a constant that always parses. That leaves an uncovered branch and a surviving mutant in a module of about 12 branches. One missed branch puts it below the 95% per-file threshold, and `npm run check` runs `test:coverage`, so Step 4 cannot pass as written. Fix: make the floor's core a constant tuple (or parse it once at module level, without a fallback branch).
pr_info/steps/step_4.md:44 — medium — `have[i] != floor[i]` and `have[i] > floor[i]` index a tuple with a loop variable. Under `noUncheckedIndexedAccess` that gives `number | undefined`, so the relational comparison fails `tsc` and `no-unnecessary-condition`. Fix: name the comparison explicitly (unrolled major/minor/patch, or a single numeric key) so the step is buildable as specified.
pr_info/steps/step_6.md:40 — medium — `logged` resolves only with the first `$.ui.log` text. The test "Two `session.start`s below the floor log two warnings" (step_6.md:74) has no way to wait for the second call, and the issue says a kit test must wait for the recorded call rather than assert right after `session.start` resolves. Fix: add a way to wait for the n-th log, for example `loggedAt(n): Promise<string>` or a fresh promise per call.
pr_info/steps/step_6.md:90 — low — The new Security model row states as fact that "a build that lacks an event or export the mod uses refuses the module". The issue labels the missing-export case as reasoning, not something the declarations say. Fix: mark that half as reasoning, or keep only the event case, which the declarations state.
pr_info/steps/step_1.md:50 — low — No test covers `main`'s UNREADABLE path, where `plugin.json` or `package.json` is unreadable or the pin is unparsable and the exit code is 1. Fix: add one table row through an injectable reader, or move the "floor or pin undefined → pause" decision into `launcherVerdict` so the existing table covers it.

**Decisions**:

tasks

- In pr_info/steps/step_4.md (around line 43), remove the unreachable `floor undefined → false` branch from `versionPasses`. Make the floor's core a constant tuple, or parse it once at module level with no fallback branch, so every branch can be covered and the 95% per-file coverage gate can pass.
- In pr_info/steps/step_4.md (around line 44), replace the loop that compares `have[i]` with `floor[i]` with code that compiles under `noUncheckedIndexedAccess` and passes `no-unnecessary-condition`. Either compare major, minor and patch explicitly, or compare a single numeric key.
- In pr_info/steps/step_6.md (around line 40), change the `logged` helper so a test can wait for the n-th `$.ui.log` call, for example with `loggedAt(n): Promise<string>` or a fresh promise per call. Update the 'Two `session.start`s below the floor log two warnings' test (around line 74) to wait for the second recorded call instead of asserting right after `session.start` resolves.
- In pr_info/steps/step_6.md (around line 90), reword the new Security model row. Either label the missing-export half ('a build that lacks an export the mod uses refuses the module') as reasoning, or keep only the missing-event case, which the declarations state.
- In pr_info/steps/step_1.md (around line 50), move the 'floor or pin undefined → pause (exit 1)' decision into `launcherVerdict`. Add a table row to its existing test that covers the UNREADABLE case: an unreadable or unparsable `plugin.json`, `package.json` or pin.

**Changes**:

applied
applied
applied
applied
applied
applied

## Round 2 — 2026-11-30

**Findings**:

pr_info/steps/step_6.md:57 — low — `versionPasses(found)` runs outside the try/catch. If another plugin answers `$.session.version()` with `null` or something that is not an object, `found.base` throws before the warning and before the `$.command.register` loop. The hook's `.catch` then writes the state without registering any command and without a warning. Fix: treat any answer that is not an object as `undefined` inside the first try, or run the classification inside it.
pr_info/steps/step_6.md:90 — low — The new design.md Security model row says "CI's floor job (Step 7) proves the floor". That job does not exist until Step 7's commit, and "Step 7" is a plan reference that should not reach the permanent docs. Fix: add that clause in Step 7, which already edits design.md, and drop the step reference.
pr_info/steps/step_6.md:70 — low — The passing-version kit test checks that `h.uiLogs` is empty right after `session.start` resolves. Because `$.ui.log` returns no promise, a wrongly logged warning may be recorded only after that check, so this negative test can pass when it should fail. Fix: assert the empty log after one more awaited round trip, such as a later `$.command.run`, or note that the classifier's table is the real guard for that case.

**Decisions**:

tasks

- In pr_info/steps/step_6.md (around line 57), classify the version inside the first try. Treat any `$.session.version()` answer that is not an object, including `null`, as `undefined` before `versionPasses` reads `found.base`. That way a bad answer still logs the warning and still runs the `$.command.register` loop.
- In pr_info/steps/step_6.md (around line 90), remove the clause "CI's floor job (Step 7) proves the floor" from the design.md Security model row. Instead, have Step 7, which already edits design.md, add a clause saying CI's floor job proves the floor, with no reference to a plan step.
- In pr_info/steps/step_6.md (around line 70), change the passing-version kit test so it checks that `h.uiLogs` is empty only after one more awaited round trip (for example a later `$.command.run`), not right after `session.start` resolves.

**Changes**:

applied
applied
applied
applied

## Round 3 — 2026-11-30

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
