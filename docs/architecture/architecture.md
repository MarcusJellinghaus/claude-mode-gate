# Architecture

claude-mode-gate is a Claude Code mod: one hooks module that the engine loads from `plugin/`. Only `plugin/` ships; the root holds the marketplace and the dev tooling. Goals, the decision order and the security model are in [design.md](../design.md). This page is the map of the code and the rules that keep it in shape. `/implementation_review` checks changes against it.

## Modules

| Path                               | Role                                                                                                                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugin/hooks/policy.ts`           | The decision: a pure function from a tool call, the active profiles and Claude Code's verdict to a verdict                                                                                                                                     |
| `plugin/hooks/register.ts`         | Thin wiring: registers the hooks with the engine and calls `policy.ts`. After the decision it queues the `check` line through `log-hooks.ts`, with the callbacks of `wiringOf($)`                                                              |
| `plugin/hooks/log-hooks.ts`        | The logging wiring: the write queue, the current log file for `/gate-status` and the `/gate-why` reads, with `$.fs`. It imports only types from `claude-code`, and only `register.ts` imports it                                               |
| `plugin/hooks/config.ts`           | Config parser, validator and loader. It imports only `policy.ts` (types and `decide`), `builtin-profiles.ts` and `paths.ts`                                                                                                                    |
| `plugin/hooks/paths.ts`            | Pure path strings without I/O: `isAbsolutePath`, `joinPath`, `isRooted`, `candidatesOf`, `normalisePath`, `isUnder` and `driveOf` (shared by the guard and the log) and `resolveField` (the symlink walk, `stat` injected). It imports nothing |
| `plugin/hooks/guards.ts`           | The path guard and `redirectHint`: `guardTargets` (covered tools), the entry table and `checkPaths`, `toastFor`. It imports `paths.ts` and only types from `policy.ts`                                                                         |
| `plugin/hooks/commands.ts`         | The `gate` state type, its transitions, the command texts and the live helpers (held profiles, the effective-set input, available profiles, drop allow lists). It imports only types from `policy.ts` and `config.ts`                          |
| `plugin/hooks/gate.ts`             | The shared decision path of the tool hooks: normalisers, ceiling, answer and fail-closed `.catch` choice. It imports only `policy.ts`                                                                                                          |
| `plugin/hooks/assignment.ts`       | The subagent assignment logic: marker, check, effective set, revoke. It imports only types from `policy.ts` and uses no `$`                                                                                                                    |
| `plugin/hooks/log-format.ts`       | The band text, the log file names and parts (`logFileName`, `parseLogFileName`, `sessionFiles`, `currentPart`, `packLines`) and the `/gate-why` text. It imports nothing and uses no `$`                                                       |
| `plugin/hooks/explain.ts`          | The `/gate-explain` argument parsing and the text of a dry-run decision with its notes. It imports only types from `policy.ts` and uses no `$`                                                                                                 |
| `plugin/hooks/setup.ts`            | The `/gate-setup` decision and its texts. It imports `config.ts` and only types from `policy.ts`, and uses no `$`                                                                                                                              |
| `plugin/hooks/log-lines.ts`        | The log's masking (`maskText`, `maskDeep`), value cutting (`cutText`) and line builders (`checkFields`). It imports only `paths.ts` and `policy.ts` and uses no `$`                                                                            |
| `plugin/hooks/builtin-profiles.ts` | The shipped profile (`git-write`), as rule strings keyed by name                                                                                                                                                                               |
| `plugin/hooks/engine-version.ts`   | The Claude Code floor and the pure version check `register.ts` runs at `session.start`                                                                                                                                                         |
| `plugin/hooks/hooks.json`          | Names the one hooks module                                                                                                                                                                                                                     |
| `plugin/types/`                    | The engine's `PluginState` contract: a self-contained, test-checked copy of the `gate` state types                                                                                                                                             |
| `plugin/.claude-plugin/`           | Plugin manifest; `types/` there is laid by Claude Code and never committed                                                                                                                                                                     |
| `plugin/tests/`                    | Kit tests (`claude-code/testing`), run by the engine, never by vitest                                                                                                                                                                          |
| `.claude-plugin/`                  | Marketplace manifest; its one plugin's source is `./plugin`                                                                                                                                                                                    |
| `examples/`                        | `config.json`: an example user file (this repo's baseline, `issues`, a `git-write` override); not shipped                                                                                                                                      |
| `scripts/`                         | Repo gates run by `npm run` (full gate, audit, manifests, fail-closed catch, action pins, docs, engine types)                                                                                                                                  |
| `tests/`                           | vitest tests, one file per module                                                                                                                                                                                                              |
| `mode-gate.schema.json`            | The JSON Schema for editors                                                                                                                                                                                                                    |

## Rules

Enforced by `npm run arch` (dependency-cruiser) and `tests/repo-structure.test.ts`:

- `plugin/hooks/policy.ts` is pure. It imports nothing and has no state or I/O, so it is tested with tables.
- `plugin/hooks/register.ts` is thin wiring that calls `policy.ts`. Nothing imports it.
- The data file `plugin/hooks/builtin-profiles.ts` imports nothing at runtime; it may import types from `policy.ts` only.
- `plugin/hooks/config.ts` may import only `policy.ts`, `builtin-profiles.ts` and `paths.ts`.
- `plugin/hooks/paths.ts` is pure: it imports nothing and uses no `$`. It holds the path string helpers.
- `plugin/hooks/guards.ts` is pure: it imports `paths.ts` at runtime and only types from `policy.ts`, and uses no `$`. It holds the path guard and the redirect hint.
- `plugin/hooks/commands.ts` is pure: it imports only types from `policy.ts` and `config.ts`, and uses no `$`. It holds the `gate` state type, the transitions, the command texts and the live helpers (held profiles, the effective-set input, available profiles, drop allow lists).
- `plugin/hooks/engine-version.ts` is pure: it imports nothing and uses no `$`. It holds the Claude Code floor and the version check.
- `plugin/hooks/gate.ts` is pure: it imports only `policy.ts` and uses no `$`. It holds the shared decision path of the tool hooks and is tested with tables.
- `plugin/hooks/assignment.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the subagent assignment logic: marker, check, effective set, revoke.
- `plugin/hooks/log-format.ts` is pure: it imports nothing and uses no `$`. It holds the log file names and parts, the `/gate-why` text and the band text.
- `plugin/hooks/log-hooks.ts` is the logging wiring: only `register.ts` imports it, and it never writes `$.state` or `$.store`. It reaches `gate` only through the `LogWiring` callbacks `register.ts` binds.
- `plugin/hooks/explain.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the `/gate-explain` argument parsing and the text of a dry-run decision with its notes.
- `plugin/hooks/setup.ts` is pure: it imports `config.ts` and only types from `policy.ts`, and uses no `$`. It holds the `/gate-setup` decision and its texts.
- `plugin/hooks/log-lines.ts` is pure: it imports only `paths.ts` and `policy.ts`, and uses no `$`. It holds the masking, the value cutting and the log line builders.
- `plugin/types/index.d.ts` is the engine's `PluginState` contract. It imports nothing and holds a copy of the state types from `plugin/hooks/`; change both in the same commit (`tests/commands-types.test.ts` fails while they differ).
- Production code (`plugin/hooks/`, `plugin/types/`) never imports from `tests/` or from devDependencies.
- No circular imports.
- Every gating hook has a `.catch` that fails closed (`ask` or `deny`, never `allow`), checked by `npm run check:catch`. Two exceptions: the `agent.spawn` `.catch` passes through with `next(e)`, so the subagent starts unbound, the restrictive side for assignment; and the catch-all `command.run` logging hook, which decides nothing, has no `.catch` (`check:catch` exempts a `command.run` without a matcher). The engine hands an error inside `next` to the outermost `.catch` of the mod's chain, so one there would answer in place of the `gate-*` hooks' own.

dependency-cruiser runs with `tsPreCompilationDeps: true`, so type-only imports count.

knip (`npm run deadcode`) rejects unused files, exports and dependencies, because dead code in a security gate is attack surface.
