# Step 7: config — `machine`, the new env names, the default `logDir`

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_7.md`) only. Follow
TDD: change the config tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/config.ts`.
- `plugin/types/index.d.ts`: `ModeGateLoadResult` gains `machine?`.
- `mode-gate.schema.json`: `machine` property; `logDir` description.
- `plugin/hooks/register.ts`: `ALL_UNTRUSTED` and `loadDeps` read the three new names.
- `plugin/tests/gate.test.ts`: the env name list (`FIVE` becomes the eight names).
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

## HOW

- `homeDir` comes from `homeDirOf(env)` on the trusted env in `loadConfig`, so a repo-set `HOME`
  cannot move the log.
- An empty `logDir` still fits `logDir: string`; no type change for it.
- The old writer still runs until step 10 and now writes into the new default folder; that is fine.

## ALGORITHM

```text
loadConfig: env = trustedEnv(...); homeDir = homeDirOf(env)
user file ok -> machine = user.machine, userLogDir = user.logDir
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
  `""` without one, a relative `logDir` against the root, an absolute one unchanged; tests pinning
  the old `logs` default follow.
- `tests/config-schema.test.ts`: the schema lists `machine`.
- `tests/config-start-profiles.test.ts` or the `trustedEnv` tests: the three new names are dropped
  when untrusted.
- `tests/commands-types.test.ts`: the type copy matches.
- Integration: kit tests in `plugin/tests/` (`gate.test.ts` env name list).
