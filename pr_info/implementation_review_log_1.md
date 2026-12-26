# review-implementation review log 1

## Round 1 — 2026-12-26

**Findings**:

`scripts/plugin-validate.mjs:40` — medium — `markedLines` finds warnings only by reading item lines (`❯`/`>`) under a warning header, and stops at the first blank line after an item. It never checks the header's own `Found N warning(s)` count. A second counted warning after a blank line, or one printed with an unrecognised marker, is dropped: exit 1 with the version warning then passes. That breaks the issue's "stop on doubt, never pass" rule. Fix: compare the header count with the number of items found, fail when they differ, and add a test case with `⚠ Found 2 warnings:` and one recognised item.

**Decisions**:

tasks

- In scripts/plugin-validate.mjs (around line 40, markedLines), parse the count N from each warning header (`Found N warning(s)`) and compare it with the number of warning items found under that header; if they differ, treat the output as doubtful and fail (non-zero exit), never pass. Add a unit test where the output has `⚠ Found 2 warnings:` with only one recognised item (the missing-version warning) and the validator exits 1, and assert that the wrapper fails.

**Changes**:

applied
