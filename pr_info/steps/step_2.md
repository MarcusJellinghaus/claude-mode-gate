# Step 2: Drop the version and change the `check:manifests` rule

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) only. Step 1 is done: `npm run plugin:validate` accepts the missing-version warning. Change the tests first, then the code and manifests. One commit, all checks passing.

## WHERE

- `scripts/check-manifests.mjs`, `tests/check-manifests.test.ts`
- `plugin/.claude-plugin/plugin.json`, `package.json`, `package-lock.json`
- `README.md`, `CHANGELOG.md`

## WHAT

`scripts/check-manifests.mjs`:

```js
function pluginProblems(plugin)          // required fields: ["name", "description"]
function versionProblems({ plugin })     // → string[]: plugin.json must have no "version"
export function findManifestProblems(manifests, moduleExists) // unchanged signature
```

## HOW

- `pluginProblems`: remove `"version"` from the required-field list.
- `versionProblems`: replace the `plugin.json`/`package.json` comparison with the new rule. `pkg.version` is no longer read.
- `findManifestProblems` keeps calling `versionProblems(manifests)`.
- Manifests:
  - remove the `"version"` line from `plugin/.claude-plugin/plugin.json` and `package.json`;
  - in `package-lock.json`, remove the two root `"version": "0.0.0"` lines by hand (top level, line 3, and `packages[""]`, line 9). Leave every other `version` alone.

## ALGORITHM

```text
if plugin === undefined or plugin.version === undefined: return []
return ['plugin.json: must not set "version" (the commit SHA is the version)']
```

## DATA

`string[]` problems, as before.

## TESTS

`tests/check-manifests.test.ts`:

- `valid()`: remove `version` from `plugin` and from `pkg` (`pkg` keeps `devDependencies`).
- Required-fields `it.each`: `["name", "description"]`.
- Replace "reports a plugin version that differs from package.json" with "reports a version in plugin.json". Set `manifests.plugin["version"] = "1.0.0"` and expect exactly the new message.
- Add a negative case: a `package.json` with a `version` gives no problem, since that check is dropped.

Integration: `npm run check:manifests` and `npm run plugin:validate` on the real repo (both pass without `version`).

## Precondition

If `npm run check` fails because `package.json` or `package-lock.json` has no `version`, which npm should allow for a `private` package: write one line to `pr_info/.blocked.txt` and stop.

## Docs

- `README.md`, `### Install`, after the `/reload-plugins` sentence, one or two lines:
  - updates arrive with each push to `main`;
  - turn on auto-update for the `claude-mode-gate` marketplace once in `/plugin`;
  - by hand: `/plugin marketplace update claude-mode-gate`, then `/reload-plugins`.
- `CHANGELOG.md`, under `## Unreleased`:
  - `plugin.json` and `package.json` have no `version`, so the commit SHA is the version and every push to `main` is an update;
  - `check:manifests` fails when `plugin.json` sets `version` and no longer compares it with `package.json`;
  - the log's mod version is null (`pluginRoot` still names the commit).
