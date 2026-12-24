# Step 9: Development guide

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_9.md`. Implement step 9 only: write `docs/guide/development.md` for people working on the mod itself and link it with `docs/design/code-structure.md` and README. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/guide/development.md`
- Modified: `README.md` (`## Documentation` bullet), `docs/design/code-structure.md` ("Users:" line, worded for developers).

## WHAT

`docs/guide/development.md`, `# Development`:

1. **Set up**: clone the repo, run `npm ci`.
2. **Run the working copy**: `claude.bat --plugin-dir ./plugin` (Windows) or `./claude.sh --plugin-dir ./plugin`. The launchers forward their arguments (`claude.bat` passes `%*`, `claude.sh` passes `"$@"`), so this gives both the MCP tools and the working copy; say it was read from the scripts, not run. Bare `claude --plugin-dir ./plugin` (or `CLAUDE_CODE_PLUGIN_DIRS`) loads the working copy without the launcher's MCP setup.
3. **Warning**, credited to the Claude Code [plugin loading docs](https://code.claude.com/docs/en/plugins/loading.md): the working copy silently replaces an installed `mode-gate`, while `claude plugin list` still shows the installed one as enabled; `claude --plugin-dir ./plugin plugin list` shows the truth.
4. **Dev loop**: run `npm run check` before each commit; the full gate list is in [`.claude/CLAUDE.md`](../../.claude/CLAUDE.md#commands), not copied here.
5. **Security note**: a copy loaded with `--plugin-dir` is not protected by the mod's own path guards ([SECURITY.md](../../SECURITY.md#conditional-limitations)).
6. A last line links [the code structure](../design/code-structure.md) and [the architecture map](../architecture/architecture.md).

`README.md`: add `- [Development](docs/guide/development.md): work on the mod itself.` to `## Documentation`.

`docs/design/code-structure.md`: `Developers: see [Development](../guide/development.md).`

## HOW

Before writing item 2, confirm that `claude.bat` still ends with `"%CLAUDE_EXE%" %*` and `claude.sh` with `exec … "$@"`. If either no longer forwards its arguments, write one line to `pr_info/.blocked.txt` naming the script and stop.

## ALGORITHM

None.

## DATA

None.

## TESTS

- No test changes. The `--plugin-dir` warning is not tested in this repo (it needs an installed plugin), as the user accepted.
- Slow or integration tests: none.
