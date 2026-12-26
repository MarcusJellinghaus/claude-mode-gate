# Step 1: `plugin:validate` wrapper and capture mode

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) only. Capture the real validator output first, write the tests, then the code. One commit with tests, code and docs, all checks passing.

## Precondition: capture the real output

1. Remove the `"version"` line from `plugin/.claude-plugin/plugin.json`.
2. Run `npm run plugin:validate`. It is still the plain `--strict` call. Save the full output and the exit code to `.scratch/plugin_validate_100.txt` with `save_file`.
3. Restore the `"version": "0.0.0"` line exactly as it was. `plugin.json` must be unchanged in this step's commit.
4. If the exit code is not 1, or the output shows an error, or a counted warning other than the one containing `No version specified` (the plugin-directory section, such as the missing icon, does not count): write one line to `pr_info/.blocked.txt` and stop.

Note from the output how a warning line and an error line are marked, and which line starts the plugin-directory section. The code and tests use those exact markers.

## WHERE

- `scripts/claude.mjs` (modified)
- `scripts/plugin-validate.mjs` (new)
- `tests/plugin-validate.test.ts` (new)
- `tests/check.test.ts`, `package.json` (the `plugin:validate` script line only)
- `.claude/CLAUDE.md`, `CHANGELOG.md`

## WHAT

`scripts/claude.mjs`:

```js
/** private: the one spawn, shared by both exports */
function spawnClaude(args, env, stdio) // → SpawnSyncReturns<string>
export function runClaude(args, { env, stdio } = {}) // unchanged signature, → number
export function captureClaude(args) // → { code: number, output: string }
```

`scripts/plugin-validate.mjs`:

```js
export function findValidateProblems(exitCode, output) // → string[]
function main() // → number; guarded like scripts/check-manifests.mjs
```

## HOW

- `spawnClaude` holds what `runClaude` does today: resolve the package, `claudeCommand`, `spawnSync` with `DISABLE_AUTOUPDATER: "1"`, and print `result.error` (the failed-spawn case).
- `runClaude` maps the result to `status ?? 1`, or 1 on a spawn error, as today.
- `captureClaude` calls it with `stdio: "pipe"` and `encoding: "utf8"`, and returns `{ code, output: stdout + stderr }`, with code 1 on a spawn error.
- `main` runs `captureClaude(["plugin", "validate", "plugin", "--strict"])` and writes `output` to stdout. Without problems it prints `plugin:validate: ok` and returns 0. Otherwise it prints each problem as `plugin:validate: <problem>` to stderr and returns 1.
- `main` is guarded with `if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());`
- `package.json`: `"plugin:validate": "node scripts/plugin-validate.mjs"`.

## ALGORITHM

```text
if exitCode === 0: return []
if exitCode !== 1: return [`claude plugin validate exited ${exitCode}`]
counted = output up to the line that starts the plugin-directory section (all of it if absent)
errors = counted lines with the error marker; warnings = counted lines with the warning marker
if errors or warnings.length !== 1 or !warnings[0].includes("No version specified"):
    return ["unexpected validator output: only the missing-version warning may fail --strict"]
return []
```

## DATA

- `findValidateProblems` returns `string[]`: empty means pass.
- `captureClaude` returns `{ code: number, output: string }`.

## TESTS

- `tests/plugin-validate.test.ts`: a table over `findValidateProblems`. The inputs are short strings copied from `.scratch/plugin_validate_100.txt`:
  - exit 0 passes;
  - the version warning alone, exit 1, passes;
  - the version warning plus another counted warning fails;
  - an error fails;
  - unrecognised output with exit 1 fails;
  - the directory icon warning alone passes;
  - an exit code other than 0 or 1 fails.
- `tests/check.test.ts`: expect `plugin:validate` to be `node scripts/plugin-validate.mjs`.
- Integration: `npm run plugin:validate` itself (exit 0 while `plugin.json` still has its version).

## Docs

- `.claude/CLAUDE.md`:
  - Commands table, `plugin:validate` row: `claude plugin validate plugin --strict` through `scripts/plugin-validate.mjs`, which accepts only the missing-version warning; locally with the pinned Claude Code; CI also runs it on the floor.
  - Testing strategy item 5: say the same in a short clause.
- `CHANGELOG.md`, under `## Unreleased`: `npm run plugin:validate` runs `scripts/plugin-validate.mjs`, which fails on every counted warning except `plugin.json`'s missing version, and on output it doesn't recognise; `scripts/claude.mjs` gains `captureClaude`.

## Cleanup

Delete `.scratch/plugin_validate_100.txt` after the commit.
