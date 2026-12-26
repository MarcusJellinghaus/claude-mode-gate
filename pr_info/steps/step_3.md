# Step 3: Launchers turn on plugin auto-update

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) only. Add `FORCE_AUTOUPDATE_PLUGINS=1` to both launchers and record it in the docs. One commit, all checks passing.

## WHERE

- `claude.sh`, `claude.bat`
- `.claude/CLAUDE.md`, `.claude/README.md`, `CHANGELOG.md`

## WHAT

No functions. One env line per launcher, in "Step 4: Set env vars and launch", right after `DISABLE_AUTOUPDATER`:

```bash
# DISABLE_AUTOUPDATER also stops plugin updates; this turns them back on, so mode-gate updates with each push.
export FORCE_AUTOUPDATE_PLUGINS=1
```

```bat
REM DISABLE_AUTOUPDATER also stops plugin updates; this turns them back on, so mode-gate updates with each push.
set "FORCE_AUTOUPDATE_PLUGINS=1"
```

## HOW

- `scripts/claude.mjs` gets no `FORCE_AUTOUPDATE_PLUGINS`. It starts the pinned Claude Code for the gates, not for use.
- `tests/launcher.test.ts` asserts no env vars, so it stays unchanged.

## ALGORITHM

None.

## DATA

None.

## TESTS

None new: an env line has no testable logic, and the existing `tests/launcher.test.ts` must still pass.

## Docs

- `.claude/CLAUDE.md`, "MCP tools — mandatory": add `FORCE_AUTOUPDATE_PLUGINS` to the list of variables the launcher sets.
- `.claude/README.md`, "Repo setup for mcp-coder": add a bullet recording `FORCE_AUTOUPDATE_PLUGINS=1` in `claude.bat` and `claude.sh` as a change from mcp-coder's launchers (plugin auto-update stays on while `DISABLE_AUTOUPDATER` is set).
- `CHANGELOG.md`, under `## Unreleased`: `claude.sh` and `claude.bat` set `FORCE_AUTOUPDATE_PLUGINS=1`, so plugin auto-update stays on while the main auto-updater is off.
