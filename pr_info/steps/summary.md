# Issue #7 — Guards: protected paths and the Bash redirect (Draft 05)

## Goal

Add the **path guards** and the **real redirect hint** to the mod:

- a **deny** on the files that protect the mod and the user's setup (config file, log file, `settings*.json` in any `.claude`, `~/.claude/plugins/**`, shell profiles);
- an **ask** on files that the allowed `npm run` scripts, git and Claude Code execute (`package.json`, `scripts/**`, the tool configs, `.mcp*.json`, `.github/workflows/**`, `.git/**`, any `.npmrc`, the rest of `.claude/`, `~/.claude.json`);
- a "cannot verify" ask for spellings the guard does not decode, which becomes a **deny** while the mod is not set up;
- a **redirect hint** on every Bash ask the mod returns and on the subagent-Bash deny, with user hints from a new config key `redirectHints`;
- a **toast** when the path guard denies.

The issue text (#7) is the authority for every rule. This plan adds no behaviour beyond it.

## Architectural and design changes

### New pure modules

| Module                   | Role                                                                                                                                                                                                                                  | Imports                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `plugin/hooks/paths.ts`  | Path strings without I/O: `isAbsolutePath` and `joinPath` (moved from `config.ts`), `isRooted`, `candidatesOf` (spelling → absolute spellings), `normalisePath` (compare form), `resolveField` (symlink walk with an injected `stat`) | nothing                                       |
| `plugin/hooks/guards.ts` | The guard: covered tools (`guardTargets`), the entry table and `checkPaths`, `toastFor`, `LOG_FILE_NAME`, `redirectHint` with its default hint table                                                                                  | `paths.ts` at runtime, types from `policy.ts` |

Both join the 95% coverage list, get dependency-cruiser rules and are covered by `.claude/CLAUDE.md` and `docs/architecture/architecture.md`. `paths.ts` joins the "free of `$` and imports" check in `tests/repo-structure.test.ts`.

### Data flow of one `tool.check` call

```text
register.ts tool.check
  call = callFromToolCheck(e)
  hit  = await pathGuard($, call, setUp, g.config)          // new async helper
           guardTargets(call)            -> undefined: return (no $ call)
                                         -> { paths, asks }: asks = ordinary ask per missing/non-string field
                                            (no paths: return asks[0], no $ call)
           ctx = guardContext($, config)  // root, cwd, MCP_CODER_PROJECT_DIR, trusted home,
                                          // config file, log file + their walked realPaths
           per path: candidatesOf -> resolveField(candidate, p => $.fs.stat(p, { resolve: true }))
           checkPaths({ targets, ctx, setUp }) ?? asks[0] -> PathHit | undefined
  d = gateDecision({ ..., deps: depsFor(g, hit ? [hit.result] : []) })
  toast = toastFor(hit, guards, d, tool)  -> $.ui.toast in try/catch
```

`tool.call` (Bash only) keeps `guards: []`; it gets the real `redirectHint`.

### Key design decisions (KISS, agreed in review)

1. **One compare form.** `normalisePath` turns every path (tool path, resolved path, context folders, config and log file) into `{ root, segments, shortName }` or `{ unverifiable: reason }`: NFC, then lower case; both separators; MSYS `/c/…` → `c:`; `.`/`..` folded with a root clamp; rooted = drive, `\\server\share` UNC, or a leading separator (which takes the project's drive). All matching compares segment lists. Exactly two leading separators are UNC only (as the issue says); `realPath` covers the POSIX `//x` case.
2. **`~` and relative paths are handled once**, in `candidatesOf`: `~`/`~/x` → under the home folder (no home → unverifiable), `~name` → unverifiable, rooted → itself, relative → joined to every project folder. `register.ts` calls `stat` on exactly these candidates.
3. **One entry table, no glob engine.** Each entry: `base` (`project`, `home`, `config`, `log`), `at` (fixed segments), `tree` (`/**`), optional `name` predicate on the last segment (`settings*.json`, `*profile*.ps1`, `.mcp.*.json`), `kind`, `label`, `reason`. Two rules in code: any `.claude` segment at any depth under a project or home folder (settings directly inside → deny, else ask), and the basename `.npmrc` anywhere → ask.
4. **Containment on every covered path.** A path whose segments are a prefix of an entry's fixed location (`base + at`) hits that entry. This also covers `delete_directory` and both `move_file` fields. The only extra hits are nonsense calls, such as `Edit` on `.`. Over-matching is safe.
5. **Precedence by rank.** deny = 3, cannot verify = 2, ordinary ask = 1; the highest over all fields, spellings and resolved paths wins (first on a tie). Not set up: a rank-2 result becomes a deny. Ordinary asks are never converted.
6. **Context as lists.** `GuardContext = { projectDirs, homeDirs, configFiles, logFiles }`, the spelled form first, then the walked `realPath`. `projectDirs[0]` is `$.session.root()` (the "inside the project" test for a missing home). An empty or unusable `homeDirs[0]` means no home.
7. **`redirectHints` lives in `LoadResult.config`.** An `ok: false` result has no `config`, so hints come only from an `ok: true` config. `register.ts` passes `config.redirectHints`; a stored config from before this change has none, and `redirectHint`'s default `{}` covers it.
8. **Toast decision is pure.** `toastFor(hit, guards, decision, tool)` in `guards.ts` holds the condition (including the #8 clause) and the text; `register.ts` only calls `$.ui.toast` in a `try`/`catch`.

### Hint placement in `gate.ts`

`reasonOf` appends `deps.redirectHint(command)` when the call is Bash, the verdict before any headless conversion is `ask`, and the source is `rule`, `bash-downgrade` or `version`: `<source text>. <hint>[. <headless note>]`. The subagent-Bash deny already uses `hint(...) ?? SUBAGENT_BASH`. `malformed` and Claude Code asks get no hint.

## Files

### Created

- `plugin/hooks/paths.ts`
- `plugin/hooks/guards.ts`
- `tests/paths.test.ts` (split into `tests/paths-*.test.ts` if it nears 600 lines)
- `tests/guards-fixtures.ts`
- `tests/guards.test.ts`, `tests/guards-containment.test.ts`, `tests/guards-verify.test.ts`, `tests/guards-hints.test.ts`
- `tests/config-hints.test.ts`
- `tests/gate-hints.test.ts` (hint placement in `gate.ts`; `tests/gate-path.test.ts` is at the 750-line limit)
- `plugin/tests/guard-hooks.test.ts` (kit wiring rows for guards and toasts)

### Modified

- `plugin/hooks/config.ts`: imports from `paths.ts`, exports `homeDirOf`, validates and carries `redirectHints`
- `plugin/hooks/gate.ts`: hint on the mod's Bash asks
- `plugin/hooks/register.ts`: real `redirectHint`, guard helper and context, toast
- `plugin/types/index.d.ts`: `ModeGateConfig.redirectHints`
- `plugin/tests/harness.ts`: `fs.stat`, `session.cwd`, `ui.toast`
- `plugin/tests/tool-hooks.test.ts`: reasons now carry the hint
- `mode-gate.schema.json`, `examples/config.json`
- `.dependency-cruiser.cjs`, `vitest.config.ts`
- `tests/config-paths.test.ts`, `tests/repo-structure.test.ts`, `tests/config-not-set-up.test.ts`, `tests/commands-fixtures.ts` (and other tests that compare a whole `config` object)
- `.claude/CLAUDE.md`, `docs/architecture/architecture.md`, `docs/design.md`, `README.md`, `CHANGELOG.md`

## Steps

| Step | Commit                                                                    |
| ---- | ------------------------------------------------------------------------- |
| 1    | Move `isAbsolutePath` and `joinPath` into `paths.ts` (pure move, gates)   |
| 2    | `isRooted`, `candidatesOf` and `normalisePath`                            |
| 3    | `resolveField`: the symlink walk                                          |
| 4    | `homeDirOf` in `config.ts`                                                |
| 5    | `guards.ts`: `guardTargets` (covered tools, gates)                        |
| 6    | `guards.ts`: entry table and direct hits in `checkPaths`                  |
| 7    | `guards.ts`: containment                                                  |
| 8    | `guards.ts`: cannot verify, resolved paths, missing home, not-set-up deny |
| 9    | `guards.ts`: `redirectHint`                                               |
| 10   | `redirectHints` config key                                                |
| 11   | `gate.ts`: hint on the mod's Bash asks                                    |
| 12   | `register.ts`: real `redirectHint`                                        |
| 13   | Kit harness: `fs.stat`, `session.cwd`, `ui.toast`, ENOENT probe           |
| 14   | `register.ts`: guard wiring                                               |
| 15   | `register.ts`: toast                                                      |
| 16   | `docs/design.md` follows the guards                                       |

Every step: tests first, then code; `npm run format`, then `npm run check`; one `git_commit` with explicit `paths`; conventional commit message without attribution.
