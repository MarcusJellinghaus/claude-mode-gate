# Step 8: repo-profile name clash warning and the `/gate-check` repo-profile line

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 8 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

In native mode, a repo profile in `.mode-gate.json` with the same name as a user-file or built-in profile is ignored, with a warning. `/gate-check` and `/gate-status` show the warning, because they print the load's warnings. In native mode, `/gate-check` lists the repo profiles that can be switched on, without the clashing ones. Mod mode emits no clash warning and keeps its `Proposals` line. Snapshot lookups come in step 9, switching repo profiles on in step 10.

## WHERE

- `plugin/hooks/config.ts` (`buildResult`), `plugin/hooks/commands.ts` (`checkReport`)
- Tests: `tests/config-native.test.ts`, `tests/commands-check.test.ts`, `tests/commands-status.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

- `config.ts` `buildResult`: native only, one warning per proposal whose name is in `profiles`: `{ severity: "warning", source: "project", path: "profiles.<name>", message: "ignored: a user or built-in profile has this name" }`. Mod mode emits none.
- `commands.ts` `checkReport`: native → `Repo profiles (switch on with /gate-on): <names>` (proposal names that do not clash with a stored profile); mod → `Proposals: ...` as today. This replaces the no-file `Proposals` line from step 6.

## HOW

- `buildResult` already gets `base` and `profiles` (`ResultParts`), so the check needs no new input.
- `checkReport` reads the mode with `modeOf(result)`.

## ALGORITHM

```text
buildResult (ok):
  if base == native:
    for name in keys(proposals) where hasOwn(profiles, name): warning profiles.<name>
checkReport (ok):
  native -> line("Repo profiles (switch on with /gate-on)", proposals not in profiles)
  mod    -> line("Proposals", keys(proposals))
```

## DATA

Warning shape as above. The result shape does not change.

## Tests (write first)

- Native (no file and a native file): a proposal named like a built-in or user profile → the clash warning; a proposal with a new name → no warning.
- Mod file with the same clash → no warning.
- `/gate-check`: native lists the non-clashing repo profiles and shows the warning; mod keeps `Proposals: ...` unchanged.
- `/gate-status` on a stored native load with a clash shows the warning.

## Checks and commit

`npm run format`, `npm run check` (95% coverage on `config.ts` and `commands.ts`). README and CHANGELOG: in native mode, a user or built-in profile wins over a repo profile of the same name, with a warning in `/gate-check` and `/gate-status`.

Commit: `feat(config): warn on repo profile name clashes in native mode`
