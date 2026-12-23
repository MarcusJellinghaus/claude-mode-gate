# Step 8: guard — deny the whole log folder

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_8.md`) only. Follow
TDD: change the guard tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/guards.ts`: `GuardContext.logFiles` becomes `logDirs`; the `log` entry becomes a
  folder deny.
- `plugin/hooks/register.ts`: `guardContext` passes `logDirs: await withRealPaths([config.logDir], stat)`.
- `tests/guards*.test.ts`, `tests/guards-fixtures.ts`, `plugin/tests/guard-hooks.test.ts`,
  `plugin/tests/native.test.ts`: tests that pin the old file name follow (`guards.test.ts` 179–200 and
  392, `guards-native.test.ts` 17, `guards-verify.test.ts` 157–160 and 234, `guards-fixtures.ts` 14).
- `docs/design.md` (Protected paths: "the file, not the folder" goes), `SECURITY.md` (same text),
  `README.md` (protected paths), `CHANGELOG.md`.

## WHAT

```ts
// entry table in guards.ts
{ base: "log", at: [], tree: true, result: protect("<logDir>/**", "the mod's log") }
```

`LOG_FILE_NAME` stays exported only until step 10 removes the old writer.

## HOW

- An empty `logDir` (no home folder) is not rooted, so `withRealPaths` drops it and no log entry
  exists; the config-file deny is unchanged.
- The folder never equals or contains the project root or the home folder by its spelling: step 7
  ignores such a `logDir`. A symbolic link to one is step 7's known gap; the deny then covers the
  project, the strict side.
- Containment already covers a parent of the folder (for example `delete_directory` on `~/.claude`).

## ALGORITHM

```text
groups: ["log", ctx.logDirs] instead of ["log", ctx.logFiles]
entry "log": at [] with tree: true -> any path at or under a logDir hits the deny
```

## DATA

`GuardContext`: `{ projectDirs, rootRealPath, homeDirs, configFiles, logDirs }`.

## TESTS

- `tests/guards.test.ts`: a write to a new file inside `logDir` is denied; a nested path is denied;
  `delete_directory` on `logDir` and on its parent is denied; a sibling folder `logs-old` next to
  `logDir` is not hit (negative test); an empty `logDir` adds no entry.
- `tests/guards-native.test.ts`: the deny holds in native mode.
- `plugin/tests/guard-hooks.test.ts`: with `"logDir": "."` in the user file, an edit of an ordinary
  project file is not denied (negative test).
- Integration: kit tests in `plugin/tests/` (`guard-hooks.test.ts`, `native.test.ts`).
