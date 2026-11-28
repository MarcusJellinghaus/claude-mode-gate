# Step 2: Pin Claude Code and add `scripts/claude.mjs`

One commit: the one module that starts Claude Code. The exact devDependency is already committed on this branch by the main session (`build(deps): pin Claude Code 2.1.326 as a devDependency`); `npm run check`, knip included, was green with it.

**Owner decision (2026-11-28): start Claude Code through the package's `cli-wrapper.cjs`, not its `bin` field.** The package's `bin` target `bin/claude.exe` is a placeholder that its `postinstall` (`install.cjs`) replaces with the native binary from the platform package (`@anthropic-ai/claude-code-win32-x64` and so on). The repo sets `ignore-scripts=true`, so the placeholder stays: `node_modules\.bin\claude.cmd --version` fails ("not compatible with the version of Windows"). `cli-wrapper.cjs` finds the same platform package and spawns its binary without an install script; it passes the arguments, `stdio: "inherit"`, the environment and the exit code through. Verified on Windows: `node node_modules/@anthropic-ai/claude-code/cli-wrapper.cjs --version` prints `2.1.326 (Claude Code)`. This supersedes the issue's "resolves the pinned binary from the `bin` field" (decision and acceptance criterion); `ignore-scripts` stays on.

## Preconditions

Read with `read_file`; for each failure write one line to `pr_info/.blocked.txt` and stop:

- `package.json` `devDependencies["@anthropic-ai/claude-code"]` is exactly `2.1.326` (no `^` or `~`), and `package-lock.json` lists it.
- `node_modules/@anthropic-ai/claude-code/package.json` exists with `"version": "2.1.326"`.
- `node_modules/@anthropic-ai/claude-code/cli-wrapper.cjs` exists. (The package's `postinstall` is expected and is not run; do not check for install scripts.)
- If the package has an `exports` field, it exposes `./package.json`.

## WHERE

- Create `scripts/claude.mjs` and `tests/claude.test.ts`.
- `CHANGELOG.md`.

## WHAT

```js
// scripts/claude.mjs
/**
 * @param {string} pkgDir the package folder
 * @param {readonly string[]} args
 * @param {string} nodePath process.execPath
 * @returns {{ command: string, args: string[] }}
 */
export function claudeCommand(pkgDir, args, nodePath)

/**
 * @param {readonly string[]} args
 * @param {{ env?: NodeJS.ProcessEnv, stdio?: "inherit" | "ignore" }} [options]
 * @returns {number} the exit code
 */
export function runClaude(args, { env = process.env, stdio = "inherit" } = {})
```

`main` runs `runClaude(process.argv.slice(2))` and exits with its code, so `node scripts/claude.mjs plugin validate plugin --strict` works.

## ALGORITHM

```text
claudeCommand(pkgDir, args, nodePath):
  { command: nodePath, args: [resolve(pkgDir, "cli-wrapper.cjs"), ...args] }
runClaude(args, options):
  pkgFile = createRequire(import.meta.url).resolve("@anthropic-ai/claude-code/package.json")   // literal specifier: knip sees the dependency
  { command, args } = claudeCommand(dirname(pkgFile), args, process.execPath)
  result = spawnSync(command, args, { stdio, env: { ...env, DISABLE_AUTOUPDATER: "1" } })   // no shell
  if result.error: console.error(`claude: ${result.error.message}`); return 1   // ENOENT/EACCES would otherwise exit 1 with no output
  return result.status ?? 1
```

The spawn-error branch stays inline in `runClaude`: it is I/O, not a pure helper, so it gets no table row.

## Tests first (`tests/claude.test.ts`)

Table over `claudeCommand` with `path.resolve` for the expected paths:

- `["plugin", "validate", "plugin", "--strict"]` → `nodePath` + `[<pkgDir>/cli-wrapper.cjs, "plugin", "validate", "plugin", "--strict"]`;
- `[]` → `nodePath` + `[<pkgDir>/cli-wrapper.cjs]`;
- an argument with a space stays one element.

Plus one test that the installed package still ships the wrapper: resolve `@anthropic-ai/claude-code/package.json` as `runClaude` does and expect `cli-wrapper.cjs` next to it, so a Dependabot bump that drops the file fails with a clear message.

`runClaude` does I/O and is not unit-tested; step 4 and step 5 run it for real.

## HOW

- `node:child_process` `spawnSync` without `shell`, `node:module` `createRequire`, `node:fs`, `node:path`, `node:url` (for the `main` guard, as in the other scripts).
- ESLint security suppressions inline with the rule and a reason (for example `detect-non-literal-fs-filename`: the path comes from Node's resolver for the fixed package).
- Run `npm run deadcode`: knip must count `@anthropic-ai/claude-code` as used. If it still reports it, write one line to `pr_info/.blocked.txt` and stop.
- Run `npm run audit`: Claude Code's dependencies join the audit.

## DATA

- `claudeCommand` → `{ command, args }`.
- `runClaude` → exit code; `1`, with the spawn error on stderr, when the spawn fails; `1` when the child has no exit code.

## Checks and commit

- `npm run format`, then `npm run check`.
- `CHANGELOG.md`: Claude Code is an exact devDependency, and `scripts/claude.mjs` is the one way the repo starts it (the pinned version through the package's `cli-wrapper.cjs`, so `ignore-scripts` stays on; without a shell; `DISABLE_AUTOUPDATER=1`).
- `git_commit` with `paths`: `scripts/claude.mjs`, `tests/claude.test.ts`, `CHANGELOG.md`.
- Message: `build(scripts): start the pinned Claude Code through scripts/claude.mjs`

## LLM prompt

> Read `pr_info/steps/summary.md` and `pr_info/steps/step_2.md`. Implement step 2 only: check the preconditions on the committed install, write `tests/claude.test.ts` first and see it fail, then write `scripts/claude.mjs`. Do not run `npm install`. Follow `.claude/CLAUDE.md` (MCP tools, `npm run format` then `npm run check` before `git_commit` with `paths`). If a precondition or the knip check fails, write one line to `pr_info/.blocked.txt` and stop.
