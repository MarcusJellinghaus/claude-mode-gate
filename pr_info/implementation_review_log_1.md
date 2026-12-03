# review-implementation review log 1

## Round 1 — 2026-12-03

**Findings**:

guards.ts:322 — medium — The missing-home "cannot verify" check (`escapesRoot`) only looks at the path as spelled, not where it resolves. So with no `homeDir`, a relative path inside the project that is a symlink to a file outside it (e.g. `link` → `/home/u/.bashrc`) gets no result at all, because there are no home entries to match. On Linux/macOS, a repo can trigger this: its settings set `HOME`, the trusted-env filter withholds it, and `USERPROFILE` is unset, so `homeDir` is undefined. Fix: also ask "cannot verify" when a resolved `realPath` lies outside `projectDirs[0]` while home is missing, and add a `tests/guards-verify.test.ts` row for it.
docs/architecture/architecture.md:12 — low — The module table row for `paths.ts` lists only `isAbsolutePath`/`joinPath`, and the `guards.ts` row (line 13) describes only `guardTargets`. Both are left over from step 1/5: they leave out `isRooted`, `candidatesOf`, `normalisePath`, `resolveField`, the entry table/`checkPaths`, `toastFor`, `LOG_FILE_NAME` and `redirectHint`, which `docs/design.md` and `.claude/CLAUDE.md` already describe.

**Decisions**:

tasks

- In plugin/hooks/guards.ts around line 322, extend the missing-home 'cannot verify' check (escapesRoot) so that when homeDir is undefined it also returns 'cannot verify' if a candidate's resolved realPath lies outside projectDirs[0], not just when the path as spelled escapes the root. Write the failing test first: add a row to tests/guards-verify.test.ts with no homeDir and a relative in-project path (e.g. 'link') whose realPath resolves outside the project (e.g. '/home/u/.bashrc'), expecting the 'cannot verify' result.
- Update docs/architecture/architecture.md lines 12-13: the paths.ts row should list its current helpers (isAbsolutePath, joinPath, isRooted, candidatesOf, normalisePath), and the guards.ts row should describe the path guard as built (resolveField, the entry table and checkPaths, guardTargets, toastFor, LOG_FILE_NAME, redirectHint), matching docs/design.md and .claude/CLAUDE.md.

**Changes**:

applied
applied — I could not run the tests, npm run check or npm run format because Bash is disabled in this session, so the new rows have not been seen to fail before the fix or pass after it. Nothing is committed.
applied — resolveField is listed in the paths.ts row rather than the guards.ts row, because the code defines it in paths.ts, as docs/design.md says.
