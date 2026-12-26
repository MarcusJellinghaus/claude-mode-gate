# review-implementation review log 1

## Round 1 — 2026-12-26

**Findings**:

`scripts/plugin-validate.mjs:40` — medium — `markedLines` finds warnings only by reading item lines (`❯`/`>`) under a warning header, and stops at the first blank line after an item. It never checks the header's own `Found N warning(s)` count. A second counted warning after a blank line, or one printed with an unrecognised marker, is dropped: exit 1 with the version warning then passes. That breaks the issue's "stop on doubt, never pass" rule. Fix: compare the header count with the number of items found, fail when they differ, and add a test case with `⚠ Found 2 warnings:` and one recognised item.

**Decisions**:

tasks

- In scripts/plugin-validate.mjs (around line 40, markedLines), parse the count N from each warning header (`Found N warning(s)`) and compare it with the number of warning items found under that header; if they differ, treat the output as doubtful and fail (non-zero exit), never pass. Add a unit test where the output has `⚠ Found 2 warnings:` with only one recognised item (the missing-version warning) and the validator exits 1, and assert that the wrapper fails.

**Changes**:

applied

## Round 2 — 2026-12-26

**Findings**:

`scripts/claude.mjs:72` — low — `captureClaude` turns a run killed by a signal (`status` null) into exit code 1, which is the same code the validator uses for its own failure. If the run is cut off right after the version warning prints, `plugin:validate` passes on incomplete output, which breaks "stop on doubt". Fix: when `status` is null, return a code other than 1 so `findValidateProblems` reports it.

**Decisions**:

tasks

- In scripts/claude.mjs (around line 72, captureClaude), when the child's `status` is null (killed by a signal or timed out), return an exit code other than 1, for example the signal-based code or a dedicated non-1 value, so that findValidateProblems in scripts/plugin-validate.mjs reports it as a failure and never passes on incomplete output. Add a unit test where a run with null status and output that contains only the missing-version warning makes plugin:validate fail.

**Changes**:

applied
applied — I could not run any checks: Bash is disabled in this session, so npm run format, npm run typecheck and npm run test -- tests/plugin-validate.test.ts did not run. CI will run them after the push.

## Round 3 — 2026-12-26

**Findings**:

I found no critical or high problems on the branch for issue #100, and CI passes. One medium risk below is worth a look.

`scripts/plugin-validate.mjs:21` — medium — The wrapper joins stdout and stderr, then drops everything from the "Plugin directory checks" line to the end. If the validator writes its errors to stderr, those errors land after that line, get dropped, and the version warning alone lets the run pass, so a real error would be missed. I could not confirm which stream the validator uses, because the Claude Code package bundles it in a form I could not search. A safer cut drops only the directory section, up to the line "These plugin directory checks do not change the result below."

**Decisions**:

dismiss

**Changes**:

dismiss
