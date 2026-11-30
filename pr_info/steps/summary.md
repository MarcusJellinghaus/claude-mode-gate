# Summary: support a Claude Code version range (#65)

## Goal

The mod runs on whatever Claude Code the user has installed. Today the repo claims exactly the version pinned in `package.json`. After this change it supports a range: a floor (2.1.326) and no upper bound. The range is declared in `plugin.json`, checked by `check:manifests`, tested by CI on the floor and on the latest release, checked by the launchers, and checked by the mod itself at `session.start`.

Owner decisions in the issue are fixed; do not re-ask them. In particular: **never raise the floor**. If a gate fails on 2.1.326, write one line to `pr_info/.blocked.txt` and stop.

## Architectural and design changes

1. **One source for the floor: `plugin.json`.** `"engines": { "claude-code": ">=2.1.326" }`. CI, the launchers and `check:manifests` read it from there. The mod holds a copy (`FLOOR` in `plugin/hooks/engine-version.ts`), and a vitest test fails while the two differ.
2. **Two small version parsers, by necessity.** A `scripts/*.mjs` file cannot import the mod's `.ts` (TS5097). So:
   - `scripts/claude-version.mjs` (new) holds the repo-side parser, `atLeast`, `floorOf` and the launcher verdict. `check-manifests.mjs` and the launchers use it.
   - `plugin/hooks/engine-version.ts` (new) holds the mod-side parser and classifier. It is pure: it imports nothing and uses no `$`, under the same arch, coverage and mutation gates as `policy.ts`.
     Both compare the numeric `<major>.<minor>.<patch>` core with the regex `^(\d+)\.(\d+)\.(\d+)(?:-|$)`, so a `-dev` build compares by its core.
3. **Launchers delegate the comparison.** `claude.bat` and `claude.sh` pass only the installed version to `node scripts/claude-version.mjs <have>`. Exit 0 means no pause; any other code (including a missing `node`) pauses. The launchers no longer read the pin themselves.
4. **New `gate` field `versionOk?: boolean`.** `true` only when the runtime check passed. `start(gate, config, headless, versionOk?)` writes it when given; the `session.start` `.catch` omits it, so the `.catch` never writes it. `reset()` keeps it like `headless`. The `PluginState` copy in `plugin/types/index.d.ts` changes with it.
5. **Runtime check in the existing `session.start` hook.** A helper `checkVersion($)` in `register.ts` reads `$.session.version()` through a local widened type (the call is optional), each `$` call in its own try/catch, classifies the result with `versionPasses`, and writes one `$.ui.log` warning when it does not pass. It runs first, before `$.command.register`. Enforcement of `versionOk` is #14's, not this issue's.
6. **CI:**
   - `ci.yml` gets a job `floor-checks`: a matrix of `typecheck`, `lint`, `plugin:validate`, `plugin:test`, named `<gate> (floor)`, same trigger as `push-checks`. It sets the pin to the floor with `npm install --save-dev --save-exact`. Not a required check.
   - A new workflow `.github/workflows/claude-code-latest.yml`: daily cron and `workflow_dispatch`, `permissions: contents: read`, no secrets, the same four gates named `<gate> (latest)`, each row resolving `latest` to a concrete version first. It is a separate file because `ci.yml`'s `schedule` also starts the mutation tests.
   - No npm script is added and no repo script changes for CI.

## Files

Created:

- `scripts/claude-version.mjs`
- `tests/claude-version.test.ts`
- `plugin/hooks/engine-version.ts`
- `tests/engine-version.test.ts`
- `.github/workflows/claude-code-latest.yml`

Modified:

- `plugin/.claude-plugin/plugin.json` (`engines`)
- `scripts/check-manifests.mjs`, `tests/check-manifests.test.ts`
- `claude.bat`, `claude.sh`, `tests/launcher.test.ts`
- `plugin/hooks/commands.ts`, `plugin/types/index.d.ts`, `tests/commands-state.test.ts`
- `plugin/hooks/register.ts`, `plugin/tests/harness.ts`, `plugin/tests/gate.test.ts`
- `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`, `vitest.config.ts`, `stryker.config.json`
- `.github/workflows/ci.yml`
- Docs: `README.md`, `CHANGELOG.md`, `SECURITY.md`, `docs/design.md`, `docs/architecture/architecture.md`, `docs/repo-settings.md`, `.claude/CLAUDE.md`

Not touched: `package.json` (no new script, the pin stays), `.claude/settings.json`, `scripts/lay-types.mjs`, `scripts/claude.mjs`, `pr_info/TASK_TRACKER.md`.

## Steps

Each step is one commit: tests first, then code, then its docs, then `npm run format`, `npm run check`, `git_commit` with explicit `paths`.

1. `scripts/claude-version.mjs`: parser, `atLeast`, `floorOf`, launcher verdict and `main`.
2. `engines` in `plugin.json` and the `check:manifests` rule; README minimum line.
3. Launchers call the script; `tests/launcher.test.ts` covers five cases.
4. `plugin/hooks/engine-version.ts`: the pure classifier, the floor test and the arch, coverage and mutation gates.
5. `versionOk` in the `gate` state: `start`, `reset` and the contract copy.
6. The runtime check in `session.start`, the harness and the kit tests; SECURITY.md.
7. The `floor-checks` CI job; push and check the floor result.
8. The `claude-code-latest.yml` workflow.

## Rules for every step

- MCP tools for all file, git and GitHub work; `npm run <script>` via Bash for gates (see `.claude/CLAUDE.md`).
- Never raise the floor, never skip or weaken a test to pass the floor. Write one line to `pr_info/.blocked.txt` and stop instead.
- A change that alters behaviour updates README.md and CHANGELOG.md in the same commit. Docs are short and state only what the engine's declarations say.

## After merge (not part of the steps)

- Run `claude-code-latest.yml` once by `workflow_dispatch` and check that it passes.
- Optional: start a session on a Claude Code below the floor and check that the warning appears.
