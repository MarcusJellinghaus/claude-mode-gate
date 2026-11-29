# Step 1: remove the shipped baseline and the `issues` built-in

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_1.md` exactly. Change the tests first so that they describe the new behaviour (no shipped baseline, one built-in), watch them fail, then change the code. Use the mcp-workspace tools for all file and git work. Finish with `npm run format`, `npm run check` and one `git_commit` with explicit `paths`. If `npm run typecheck` cannot lay the engine types, write one line to `pr_info/.blocked.txt` and stop.

## Goal

After this step there is no shipped baseline: the baseline is the user file's `baseline`, or empty. `git-write` is the only built-in. A missing user file still gives `ok: true` with an empty baseline in this step; step 2 changes that. So every test that loads without a user file gets a user file `{}` here, which is the setup it keeps in step 2.

## WHERE

- Delete `plugin/hooks/baseline.ts`.
- `plugin/hooks/config.ts`, `plugin/hooks/builtin-profiles.ts`
- `tests/config-fixtures.ts`, `tests/config.test.ts`, `tests/config-fail.test.ts`, `tests/config-layers.test.ts`, `tests/config-proposals.test.ts`, `tests/config-data.test.ts`, `tests/fixtures/policy/bash.ts`
- `.dependency-cruiser.cjs`, `docs/architecture/architecture.md`, `.claude/CLAUDE.md`
- `README.md`, `package.json`, `plugin/.claude-plugin/plugin.json`, `CHANGELOG.md`

## Tests first

- `tests/config-fixtures.ts`: remove `baseline: { allow: ["Edit"] }` from `fakeDeps`.
- `tests/config.test.ts`:
  - `load(user: unknown)`: `user` becomes required (no caller passes nothing any more).
  - "gives the config path, the log folder and the baseline": load `{ baseline: { allow: ["Edit"] } }`, keep the `editRule` assertion.
  - Rename the describe "baseline selection" to "baseline":
    - delete "uses the default when the user file is missing" (step 2 covers missing files);
    - "uses the default when the user file has no baseline" becomes "gives an empty baseline when the user file has no baseline": `{ profiles: {} }` gives `{ name: "baseline", allow: [], ask: [], deny: [] }`;
    - "replaces the default whole with the user baseline" becomes "uses the user baseline" (same body).
  - Default deps: `fakeDeps({ [USER_CONFIG]: "{}" })`, delete only `builtins`, and expect `Object.keys(config.profiles)` to equal `["git-write"]` and the baseline to be empty. New title: "uses the shipped built-ins".
- `tests/config-fail.test.ts`:
  - delete the fail row "a default baseline that does not parse";
  - turn the logDir `it.each` into a plain `it` for the broken built-in (its "a broken default baseline" row goes);
  - give a user file `"{}"` to "defaults to logs in a Windows working folder", "keeps known profiles and warns on unknown ones" and "ignores an untrusted MODE_GATE_PROFILES".
- `tests/config-layers.test.ts`:
  - "warns on a built-in that repeats a default baseline rule" becomes "warns on a built-in that repeats a baseline rule": `userFile({ baseline: { allow: ["Edit"] } }, gitWrite(["Edit"]))`, with the same expected warning;
  - "compares with the user baseline, not the default it replaces" becomes "warns on a user profile that repeats a baseline rule": drop profile `p` and keep `q`;
  - "restriction profile that denies a baseline allow": move `baseline: { allow: ["mcp__mcp-workspace__save_file"] }` into the user file and drop the override.
- `tests/config-proposals.test.ts`: "ignores a baseline in the project file" expects `config.baseline.allow` to equal `[]`.
- `tests/config-data.test.ts`:
  - delete the `baseline` import, the `describe("default baseline")` and `describe("baseline matching")` blocks, and what only they used (`mcp`, the tool and script lists, `EXPECTED_ALLOW`, `toRule`, `set`, `allowed`, and the imports `decide`, `Rule`, `RuleSet`);
  - the built-ins test becomes "are exactly git-write", expecting `["git-write"]`.
- `tests/fixtures/policy/bash.ts`: keep the exact-allow negatives from the deleted block. Declare `const CHECK_DOCS = exact("npm run check:docs");` next to `RM_ROOT` (`exact` is already imported), and add two rows to `ALLOW_ROWS` after the two `CHECK` rows:

  ```ts
  allowBash(CHECK, "npm run check:other", false),
  allowBash(CHECK_DOCS, "npm run check:docs -x", false),
  ```

## WHAT and HOW: `plugin/hooks/config.ts`

- Remove `import { baseline as defaultBaseline } from "./baseline";`.
- `type Source = "builtin" | "user" | "project" | "env";`
- `LoadDeps`: remove `baseline?: RawRuleLists;`. Keep `RawRuleLists`, since `RawProfile` extends it.
- Add `const emptyBaseline = (): RuleSet => ({ name: "baseline", allow: [], ask: [], deny: [] });` and use it in `buildResult`'s fail branch too. It is a function, so no two results share one object.
- `ResultParts.baseline: RuleSet`. In `buildResult`, `if (errors.length === 0 && baseline)` becomes `if (errors.length === 0)`.
- `function buildLayers(baseline: RuleSet, builtins: Record<string, Profile>, userProfiles: Record<string, Profile>): Layer[]`: the first layer is always `{ set: baseline, source: "user", prefix: "baseline" }`.
- `loadConfig`:
  - destructure `{ readFile, cwd, builtins = builtinProfiles }`;
  - remove `defaults` and its issues, `selected`, `baselineSource` and the `hasOwn(read.value, "baseline")` block with its comment;
  - `let baseline = emptyBaseline();`, and inside the read branch `baseline = user.baseline ?? emptyBaseline();`;
  - call `buildLayers(baseline, shipped.profiles, userProfiles)` and pass `baseline` to `buildResult`.

## ALGORITHM (loadConfig after this step)

```text
env, warnings = trustedEnv(deps.env, deps.untrustedEnv)
issues = warnings + checkFile({ profiles: builtins }, "builtin").issues + path issue
baseline = empty; if path: read the user file; if it has a value: check it, baseline = user.baseline ?? empty
issues += crossLayerFindings(buildLayers(baseline, builtins, userProfiles))
issues += project warnings + start-profile warnings
return buildResult(...)   // ok when there are no errors
```

## Other files

- `plugin/hooks/builtin-profiles.ts`: remove the `issues` entry. The header becomes `// The built-in profile, keyed by name. A placeholder until its rules are defined (Draft 09).`
- `.dependency-cruiser.cjs`:
  - `data-files-import-only-policy`: comment `"builtin-profiles.ts holds data: it may import only types from policy.ts."`, and `from.path` `"^plugin/hooks/builtin-profiles\\.ts$"`;
  - `data-files-no-runtime-imports`: the same `from.path`;
  - `config-imports-only-its-modules`: comment `"config.ts may import only policy.ts and builtin-profiles.ts."`, and `pathNot` `"^plugin/hooks/(builtin-profiles|policy)\\.ts$"`.
- `docs/architecture/architecture.md`:
  - delete the `baseline.ts` row;
  - the `config.ts` row says "It imports only `policy.ts` (types and `decide`) and `builtin-profiles.ts`";
  - the `builtin-profiles.ts` row says "The shipped profile (`git-write`), as rule strings keyed by name";
  - the two rules become "The data file `plugin/hooks/builtin-profiles.ts` imports nothing at runtime; it may import types from `policy.ts` only." and "`plugin/hooks/config.ts` may import only `policy.ts` and `builtin-profiles.ts`.".
- `.claude/CLAUDE.md`, Architecture rules: the same two bullet changes.
- `README.md`, `package.json` (`description`) and `plugin/.claude-plugin/plugin.json` (`description`): replace "a safe baseline" with "a baseline you set up". README Goals item 1 becomes `1. Limited access, chosen by you: a baseline you set up with \`/gate-setup\`, started from your Claude Code allow rules.`
- `CHANGELOG.md`: amend #54's Unreleased entry in place. Replace "An optional `baseline` replaces the shipped default whole, and user profiles replace built-ins by name." with "The baseline is the user file's optional `baseline` (empty without it; the mod ships none), and the one built-in profile, `git-write`, is replaced by a user profile of the same name."

## DATA

`LoadResult` keeps its shape in this step. `config.baseline` is the user's baseline, or `{ name: "baseline", allow: [], ask: [], deny: [] }`.

## Checks

`npm run format`, then `npm run check` (all gates, including the per-file coverage of `config.ts`). Commit message: `refactor(config): drop the shipped baseline and the issues built-in`.
