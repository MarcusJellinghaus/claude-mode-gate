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

## Round 2 — 2026-12-04

**Findings**:

`plugin/hooks/guards.ts:310` — medium — The round-1 fix checks each resolved `realPath` only against the root as spelled (`projectDirs[0]`), never against the root's own walked `realPath`. Without a usable `homeDir`, a project reached through a symlink or an 8.3 short name (e.g. `C:\Users\RUNNER~1\…`, or macOS `/tmp` → `/private/tmp`) makes every in-project write ask "cannot verify", and before setup every such write (e.g. `Edit src/a.ts`) is denied. A relative path joined to a `cwd()` worktree outside the root gets the same ask. Fix: also count a `realPath` under the root's walked `realPath` as inside (e.g. pass that `realPath` to `checkPaths` next to the root), and add a `tests/guards-verify.test.ts` row with no home and the root's `realPath` ≠ its spelling, expecting no result for `src/a.ts` resolved under that `realPath`.

**Decisions**:

tasks

- In plugin/hooks/guards.ts around line 310, the round-1 'cannot verify' check compares each resolved realPath only to projectDirs[0] as spelled. Also treat a realPath as inside when it lies under the project root's own walked realPath. For example, pass the root's realPath to checkPaths next to the spelled root, and use both in the escapesRoot comparison. This stops false asks and denies when no homeDir is set and the project is reached through a symlink or an 8.3 short name. Write the failing test first: add a row to tests/guards-verify.test.ts with no homeDir, where the project root's realPath differs from its spelling (e.g. '/tmp/proj' → '/private/tmp/proj'), and expect no result for 'src/a.ts' resolving to '/private/tmp/proj/src/a.ts'. Keep the round-1 row, a symlink resolving outside both forms of the root, still giving 'cannot verify'.

**Changes**:

applied
applied — tests and npm run check not run (no shell in this session); the new rows have not been seen to fail before the fix or pass after it, and nothing is committed.

## Round 3 — 2026-12-04

**Findings**:

`plugin/hooks/guards.ts:315` — medium — Partly left over from round 2. When there is no usable `homeDir`, `reachesOutside` checks the `realPath` of every candidate, including a relative path joined to `cwd()` or `MCP_CODER_PROJECT_DIR`. If either folder lies outside `root()`, an in-project relative write such as `src/a.ts` asks "cannot verify", and is denied while not set up. The issue's missing-home rule asks only for absolute paths outside the project or relative paths that escape it, judged against `root()`. Fix: for a relative path, look only at the realPaths of the candidates built from `root()` and its own realPath. Add a `tests/guards-verify.test.ts` row with no home and `cwd()` outside the root, expecting no result for `src/a.ts`.

**Decisions**:

dismiss

**Changes**:

dismiss
