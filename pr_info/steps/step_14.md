# Step 14 — `register.ts`: guard wiring

## LLM prompt

Read `pr_info/steps/summary.md` ("Data flow" and decisions 2 and 6) and this file. Implement step 14 only, kit rows first in `plugin/tests/guard-hooks.test.ts`. Keep the `tool.check` body free of unbalanced parentheses (`scripts/check-gating-catch.mjs` counts them without skipping strings). Never swallow a guard failure: it must reach the hook's fail-closed `.catch`. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): guard protected paths in tool.check`.

## WHERE

`plugin/hooks/register.ts`, `plugin/tests/guard-hooks.test.ts`, `README.md`, `CHANGELOG.md`

## WHAT

```ts
// register.ts, not exported
async function guardContext($: EngineInterface, config: LoadResult): Promise<GuardContext>;
async function pathGuard(
  $: EngineInterface,
  call: Call,
  setUp: boolean,
  config: LoadResult,
): Promise<PathHit | undefined>;
function depsFor(gate: LoadedGate, guards: GuardResult[]): GateDeps; // guards replace the []
```

## HOW

- `tool.check`: `const call = callFromToolCheck(e)`, `const setUp = !notSetUp(g.config)`, `const hit = await pathGuard($, call, setUp, g.config)`, then `gateDecision({ ..., deps: depsFor(g, hit === undefined ? [] : [hit.result]) })`. The guards go in before `gateDecision`, so the headless profile probe sees them.
- `tool.call` (Bash only) passes `depsFor(g, [])`.
- `stat = (p: string) => $.fs.stat(p, { resolve: true })`.
- `guardContext`: `root = await $.session.root()`, `cwd = await $.session.cwd()`, `mcp = await $.env.get("MCP_CODER_PROJECT_DIR")` (unfiltered: it only adds project folders); home = `homeDirOf(trustedEnv(deps.env, deps.untrustedEnv).env)` with `deps = await loadDeps($)` (a repo-set `HOME` is withheld; a failed `$.settings.read` withholds all, so no home). `projectDirs = [root, cwd, mcp] ++ their realPaths`, keeping only rooted strings (`isRooted` from `paths.ts`): a relative or empty value, such as a repo-set relative `MCP_CODER_PROJECT_DIR`, is dropped before the context is built, so it cannot turn every relative write into a "cannot verify" ask; `homeDirs = home ? [home, realPath] : []`; `configFiles = configPath ? [configPath, realPath] : []`; `logFiles = [logFile, realPath]` with `logFile = joinPath(config.logDir, LOG_FILE_NAME)`. Each realPath comes from `resolveField(p, stat)`; an `Unverifiable` result adds nothing (the spelled folder still applies).
- Nothing is written to `$.state`; the context is rebuilt per covered call.

## ALGORITHM

```text
pathGuard: targets = guardTargets(call); if undefined -> return undefined   // no $ call
           if targets.paths is empty -> return targets.asks[0]                // no $ call
           ctx = await guardContext($, config); home = ctx.homeDirs[0]
           for path of targets.paths: c = candidatesOf(path, ctx.projectDirs, home)
             resolved = "unverifiable" in c ? [] : await all(c.map(p => resolveField(p, stat)))
           return checkPaths({ targets: [{ path, resolved }…], asks: targets.asks, ctx, setUp })
```

`checkPaths` (step 8) ranks the field asks with the string fields, so it alone returns the single result over all path fields: deny, then cannot verify, then an ordinary ask. `register.ts` has no fallback of its own. The early return for a call with no string field returns `asks[0]` without any `$` call; with no string field, that is the result `checkPaths` would return.

## DATA

`PathHit | undefined`; `GuardResult[]` of length 0 or 1 to `gate.ts`.

## Tests (first)

Kit rows (harness `HOME = /home/u`, root `/repo`; on Windows the kit rewrites to `C:\…`, so compare through the harness's `posix()` or a regex):

- an uncovered tool (`Read`, `Bash`) makes no `fs.stat`, `session.cwd` or `env.get MCP_CODER_PROJECT_DIR` call;
- `Edit` of `/repo/.claude/settings.json` with an approver → deny with the guard message; `fs.stat` logged with `resolve=true` only for covered tools;
- `Edit` of `/repo/package.json` with an approver → ask whose reason carries the guard message;
- a relative `mcp__mcp-workspace__save_file` path is stat'ed under each project folder (root, `cwd` option, `MCP_CODER_PROJECT_DIR`);
- a relative `MCP_CODER_PROJECT_DIR` (`rel/dir`) is ignored: no `fs.stat` under it, and a relative `mcp__mcp-workspace__save_file` of `src/a.ts` does not ask "cannot verify" (Claude Code's allow stands);
- `mcp__mcp-workspace__move_file` with a non-string `source_path` and `destination_path: "/repo/.claude/settings.json"` → deny (the field ask does not hide the deny on the other field);
- a `stat` that echoes a different `realPath` for the root (another spelling) still lets `.claude/settings.json` under it deny;
- a `stat` refusal on a context folder skips that spelling and the spelled folder still applies;
- a missing path denies only through the walk: `Edit /repo/link/new/x.ts`, where the `stat` option answers `{ deny: "stat <path> failed: ENOENT" }` for `/repo/link/new/x.ts` and `/repo/link/new`, and `{ realPath: "/home/u/.claude/plugins" }` for `/repo/link`, is denied with the `~/.claude/plugins/**` message (the spelled path alone hits nothing);
- a repo-set `HOME` (`settings: { project: { env: { HOME: "/evil" } } }`, env `HOME=/evil`, no `USERPROFILE`) does not become the home: `Edit /evil/.bashrc` asks "cannot verify";
- an NFD-spelled protected path denies (root `/répo` precomposed, path `/re\u0301po/.claude/settings.json`) — pins NFC in the engine runtime;
- not set up (`files: {}`): `Edit /repo/.claude/settings.json` denies, `Edit /repo/package.json` passes Claude Code's verdict;
- headless (no approver), set up: `Edit /repo/package.json` → deny;
- no `state.set gate` is logged by the check itself.

README: short lines on the guards, the headless deny of ask paths (mcp-coder automation runs headless) and the not-set-up "cannot verify" deny outside the project; CHANGELOG: one entry.
