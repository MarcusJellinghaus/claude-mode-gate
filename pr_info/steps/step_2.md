# Step 2: the not-set-up result and the missing-explicit-file error

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_2.md` exactly. Step 1 must be committed: if `plugin/hooks/baseline.ts` still exists, write one line to `pr_info/.blocked.txt` and stop. Write `tests/config-not-set-up.test.ts` first and watch it fail, then change `plugin/hooks/config.ts`. Use the mcp-workspace tools for all file and git work. Finish with `npm run format`, `npm run check` and one `git_commit` with explicit `paths`.

## Goal

A missing user file at the default path gives the not-set-up result (`ok: true, setUp: false`). A `MODE_GATE_CONFIG` that names a missing file gives `ok: false` with an `env` error. Errors collected before the read win over not set up.

## WHERE

- New: `tests/config-not-set-up.test.ts`
- `tests/config-fixtures.ts` (one constant)
- `plugin/hooks/config.ts`
- `CHANGELOG.md`

## Tests first

`tests/config-fixtures.ts`: add `export const DEFAULT_CONFIG = "/home/u/.config/mode-gate/config.json";`, the default path for `HOME: "/home/u"`.

`tests/config-not-set-up.test.ts`, built on `fakeDeps`. Its default env sets `MODE_GATE_CONFIG`, so every not-set-up row passes its own `env` with `HOME: "/home/u"`:

```ts
const HOME = { HOME: "/home/u" };
const PROJECT = "/repo/.mode-gate.json";
const VALID_PROJECT = JSON.stringify({ profiles: { p: { description: "d" } } });
```

1. **Not set up** (`it.each`, one row per case: name, files, overrides, expected warnings). Every row expects `ok: true`, `setUp: false`, `configPath: DEFAULT_CONFIG`, `logDir: "/repo/logs"`, `startProfiles: []`, `config` equal to `{ baseline: { name: "baseline", allow: [], ask: [], deny: [] }, profiles: {}, proposals: {} }`, and the warnings given:
   - a missing default file: `env: HOME`; warnings `[]`;
   - `MODE_GATE_PROFILES: "git-write"`: warnings `[]` (nothing started);
   - `MODE_GATE_PROFILES: "nope,Bad!"`: warnings `[]` (no invalid-name or unknown-profile warnings);
   - a valid project file (`{ [PROJECT]: VALID_PROJECT }`): warnings `[]` (no proposals);
   - a malformed project file (`{ [PROJECT]: "{" }`): warnings `[]` (no project warnings);
   - a repo-set `MODE_GATE_PROFILES` (`env: { ...HOME, MODE_GATE_PROFILES: "git-write" }`, `untrustedEnv: ["MODE_GATE_PROFILES"]`): exactly the one `env.MODE_GATE_PROFILES` "set by the repo's settings" warning;
   - a repo-set `MODE_GATE_CONFIG` (`env: { ...HOME, MODE_GATE_CONFIG: USER_CONFIG }`, `untrustedEnv: ["MODE_GATE_CONFIG"]`): exactly the one `env.MODE_GATE_CONFIG` warning. The default path applies, and the explicit-missing error never appears.
   - a repo-set `XDG_CONFIG_HOME` (`env: { ...HOME, XDG_CONFIG_HOME: "/x" }`, `untrustedEnv: ["XDG_CONFIG_HOME"]`): exactly the one `env.XDG_CONFIG_HOME` "set by the repo's settings" warning. The path falls back to `HOME`, so `configPath` is still `DEFAULT_CONFIG`.

   The first row also checks `JSON.parse(JSON.stringify(result))` against `result`.

2. **Errors win:** `env: HOME` plus `builtins: { p: { description: "d", allow: ["Edit(x)"] } }` gives `ok: false`, with an error of `source: "builtin"`.
3. **Missing explicit file:** the default `fakeDeps({})` (it sets `MODE_GATE_CONFIG: USER_CONFIG`) gives `ok: false`, `configPath: USER_CONFIG`, an empty baseline, `startProfiles: []`, and `errors` equal to exactly `[{ severity: "error", source: "env", path: "env.MODE_GATE_CONFIG", message: MISSING }]`. Here `MISSING` is the message string below, written out in the test.
4. **Unreadable explicit file:** `fakeDeps({ [USER_CONFIG]: new Error("EACCES") })` gives exactly one error, `source: "user"`. This kills the mutant that would treat a rejected read as missing.
5. **Set up** (`it.each`):
   - a default-path user file without `baseline` (`{ [DEFAULT_CONFIG]: "{}" }`, `env: HOME`) gives `ok: true`, `setUp: true` and an empty baseline;
   - a default-path user file with `{ baseline: { allow: ["Read"] } }` gives `setUp: true` and that one `Read` rule.

## WHAT and HOW: `plugin/hooks/config.ts`

- `LoadResult`: add `setUp: true` to the existing `ok: true` variant, and add the variant:

  ```ts
  | {
      ok: true;
      setUp: false;
      config: { baseline: RuleSet; profiles: Record<string, Profile>; proposals: Record<string, Profile> };
      configPath: string;
      logDir: string;
      startProfiles: [];
      warnings: Issue[];
    }
  ```

  `buildResult`'s ok branch adds `setUp: true`. The type stays unexported.

- `const isError = (i: Issue): boolean => i.severity === "error";`. Use it in `buildResult` and in the user-file logDir check as well.
- `const missingExplicit: Issue = { severity: "error", source: "env", path: "env.MODE_GATE_CONFIG", message: "MODE_GATE_CONFIG names a missing file: create the file or unset MODE_GATE_CONFIG." };`
- `function notSetUp(configPath: string, cwd: string, warnings: Issue[]): LoadResult` returns:

  ```ts
  { ok: true, setUp: false,
    config: { baseline: emptyBaseline(), profiles: {}, proposals: {} },
    configPath, logDir: resolveLogDir(cwd, "logs"), startProfiles: [], warnings }
  ```

- `loadConfig`: in the `configPath !== undefined` branch, right after `issues.push(...read.issues)`, add the check from the algorithm below. "Explicit" is the trusted env's `MODE_GATE_CONFIG`; `trustedEnv` already drops empty and repo-set values. Everything after it is unchanged.

## ALGORITHM

```text
read = readJson(readFile, configPath, "user"); issues += read.issues
if read.value is undefined and read.issues is empty:          // the file is missing
    if env.MODE_GATE_CONFIG is set: issues += missingExplicit  // fails closed below
    else if no issue is an error: return notSetUp(configPath, cwd, issues)
if read.value is defined: check the user file (as before)
... cross-layer, project, start profiles, buildResult (as before)
```

At the early return `issues` holds only warnings: the trusted-env warnings about env names the repo's settings set (as the issue requires) and any built-in warnings. They are passed through unfiltered.

## DATA

- Not set up: `{ ok: true, setUp: false, config: { baseline: empty, profiles: {}, proposals: {} }, configPath: string, logDir, startProfiles: [], warnings }`.
- Set up: as before, plus `setUp: true`.
- Missing explicit file: `{ ok: false, errors: [missingExplicit], baseline: empty, configPath, logDir, startProfiles: [], warnings }`.

## Other files

`CHANGELOG.md`: extend the amended #54 entry with: "With no user file at the default path the load reports not set up (`setUp: false`: an empty baseline, no profiles, no proposals, no starting profiles); a `MODE_GATE_CONFIG` that names a missing file is an error."

## Checks

`npm run format`, then `npm run check`; `config.ts` must stay at or above the 95% per-file coverage. Commit message: `feat(config): report not set up and reject a missing MODE_GATE_CONFIG file`.
