# Step 7: config — `machine`, the new env names, the default `logDir`

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_7.md`) only. Follow
TDD: change the config tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/config.ts`.
- `plugin/types/index.d.ts`: `ModeGateLoadResult` gains `machine?`.
- `mode-gate.schema.json`: `machine` property; `logDir` description.
- `plugin/hooks/register.ts`: `ALL_UNTRUSTED` and `loadDeps` read the three new names; `logDecision`
  returns without writing when `logDir` is `""` (`joinPath("", …)` would name a file at the root).
- `plugin/tests/gate.test.ts`: the env name list (`FIVE` becomes the eight names) and `LOG` (line 306,
  also behind the negative check at line 668, which would otherwise pass without testing anything).
- `plugin/tests/tool-hooks.test.ts` (`LOG`, line 548) and `plugin/tests/native.test.ts` (`LOG`, line 9):
  the default folder is now `/home/u/.claude/mode-gate/logs`. The "five names" test titles
  (`gate.test.ts` 463, 475) follow.
- `tests/config-paths.test.ts`: the `trustedEnv` block; its `full` env and "keeps only the five names"
  (131) become the eight names.
- `README.md` (config keys, footprint paragraph, untrusted env names), `CHANGELOG.md`,
  `docs/design.md` (config keys, untrusted env names).

## WHAT

- `TOP_LEVEL_KEYS` gains `"machine"`; `checkFile` validates it with `checkMachine(raw, issue)`
  (non-empty string, else error `expected a non-empty string`).
- `PROJECT_IGNORED_KEYS` gains `"machine"`: a repo cannot set it.
- `ModeGateEnv` and `ENV_NAMES` gain `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`, so
  `trustedEnv` drops them when project or local settings set them.
- `LoadResult` (ok variant) gains `machine?: string`, only from a user file without errors (like
  `logDir`).
- Default `logDir`:

```ts
// in buildResult; ResultParts gains homeDir: string | undefined
const logDir =
  userLogDir !== undefined
    ? resolveLogDir(cwd, userLogDir)
    : homeDir !== undefined
      ? joinPath(joinPath(joinPath(homeDir, ".claude"), "mode-gate"), "logs")
      : "";
```

- **A `logDir` that is too broad is ignored.** When the resolved `logDir` equals or contains the
  project root or the home folder, `loadConfig` adds a warning and leaves `userLogDir` unset, so the
  default folder applies and the rest of the config stays. Step 8 denies writes to the whole folder, so
  such a `logDir` would lock the project; this check lands first, so no commit has that deny.

```ts
// in loadConfig, where userLogDir is set; the warning is an ordinary Issue
{ severity: "warning", source: "user", path: "logDir",
  message: "ignored: the folder contains the project or the home folder; the default folder is used" }
```

## HOW

- `homeDir` comes from `homeDirOf(env)` on the trusted env in `loadConfig`, so a repo-set `HOME`
  cannot move the log.
- The breadth check uses `isUnder` and `driveOf` from `paths.ts` (moved there in step 3), on the
  resolved spelling. `/gate-status` and `/gate-check` already show warnings.
- Known gaps: `loadConfig` cannot follow symbolic links, so a `logDir` that is a link to the project or a
  folder above it is not caught; a session root changed later (`/cd`) is not checked again until the
  next reset.
- An empty `logDir` still fits `logDir: string`; no type change for it.
- The old writer still runs until step 10 and now writes into the new default folder; that is fine.

## ALGORITHM

```text
loadConfig: env = trustedEnv(...); homeDir = homeDirOf(env)
user file ok -> machine = user.machine
                dir = user.logDir resolved against cwd; drive = driveOf(cwd)
                [cwd, homeDir (when set)].some(p => isUnder(p, dir, drive)) -> warning, userLogDir unset
                else userLogDir = user.logDir
buildResult: logDir as above; ok result includes machine when set
```

## DATA

`LoadResult` ok: `{ …, logDir, machine?, … }`. `logDir` is `""` when there is neither a `logDir` key
nor a home folder.

## TESTS

- `tests/config-validate.test.ts`: `machine` accepted; non-string or empty rejected.
- `tests/config-proposals.test.ts`: `machine` in a project file is ignored with a warning (negative
  test).
- `tests/config.test.ts` / `tests/config-not-set-up.test.ts`: default `logDir` under the home folder,
  `""` without one, a relative `logDir` against the root, an absolute one unchanged. The tests pinning
  the old default follow: `config.test.ts` 51, `config-not-set-up.test.ts` 131, `config-hints.test.ts`
  105, `config-proposals.test.ts` 72 and `config-fail.test.ts` 89, 117, 124.
- `tests/config-fail.test.ts` (the `logDir` block), table-driven: `"."`, `".."`, an absolute parent of the
  project, the project root itself and the home folder each give one warning on `logDir`, the default
  folder and an otherwise unchanged config, profiles and baseline included (negative tests); `"logs"`,
  `"out/x"` and an absolute folder elsewhere are kept without a warning.
- `tests/config-schema.test.ts`: the schema lists `machine`.
- `tests/config-paths.test.ts` (the `trustedEnv` tests): the three new names are dropped
  when untrusted.
- `tests/commands-types.test.ts`: the type copy matches.
- Integration: kit tests in `plugin/tests/` (`gate.test.ts` env name list, the `LOG` paths above, and no
  `fs.write` without a trusted home folder).
