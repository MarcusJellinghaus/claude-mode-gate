# Step 3: launchers call `scripts/claude-version.mjs`

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) only. Steps 1 and 2 are done: `scripts/claude-version.mjs` prints the launcher messages and `plugin.json` holds the floor. TDD: rewrite `tests/launcher.test.ts` first and see it fail, then change `claude.bat` and `claude.sh`. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit.

## WHERE

- `claude.bat`, `claude.sh` (the "Warn, never stop" block at the top only)
- `tests/launcher.test.ts`
- `CHANGELOG.md`

## WHAT / HOW

`claude.bat`, replacing the `CLAUDE_PIN` / comparison block (keep `CLAUDE_EXE` and the `--version` read):

```bat
REM === Warn, never stop, when Claude Code is missing or below the floor in plugin.json ===
if not defined CLAUDE_EXE set "CLAUDE_EXE=C:\Users\%USERNAME%\.local\bin\claude.exe"
set "CLAUDE_HAVE="
for /f "tokens=1" %%v in ('"!CLAUDE_EXE!" --version 2^>nul') do set "CLAUDE_HAVE=%%v"
REM Exit 0 means no pause; any other code pauses, a missing node (9009) included.
node scripts\claude-version.mjs "!CLAUDE_HAVE!"
if not "!errorlevel!"=="0" (
    echo Press a key to continue ^(continuing in 5 s^).
    timeout /t 5 >nul 2>&1
)
```

`claude.sh`, same idea:

```bash
CLAUDE_BIN="${CLAUDE_BIN:-$HOME/.local/bin/claude}"
CLAUDE_HAVE="$("$CLAUDE_BIN" --version 2>/dev/null | awk '{print $1}' || true)"
# Exit 0 means no pause; any other code pauses, a missing node included.
if ! node scripts/claude-version.mjs "$CLAUDE_HAVE"; then
    echo "Press a key to continue (continuing in 5 s)."
    read -r -s -n 1 -t 5 || true
fi
```

Keep the "Claude Code clears the screen as it starts" comment beside the pause. Nothing else in the launchers changes.

## ALGORITHM

None beyond the block above: the comparison lives in the script.

## DATA

Exit code of the script: 0 = no pause, anything else = pause. Messages as in Step 1.

## Tests (`tests/launcher.test.ts`)

- Read `FLOOR` from `plugin/.claude-plugin/plugin.json` (`engines["claude-code"].slice(2)`) beside the existing `PIN`.
- Five cases, each with the existing `fakeClaude` / `launcherOutput` helpers and the `PAUSE` constant:
  1. Below the floor (`0.0.1`): output contains `WARNING: Claude Code 0.0.1 is not supported: mode-gate needs ${FLOOR} or newer. Fix: claude install ${PIN}`, and `PAUSE` comes after it.
  2. Equal to the floor: no `WARNING:`, no `Note:`, no `PAUSE`; output contains `mcp-workspace` (it ran past the check).
  3. Equal to the pin: same as 2.
  4. Above the pin (`999.0.0`): contains `Note: Claude Code 999.0.0 is newer than ${PIN}`, no `PAUSE`, contains `mcp-workspace`.
  5. Missing binary: contains `WARNING: Claude Code not found.` and `PAUSE`.

## Docs

- `CHANGELOG.md`: rewrite the existing launcher line (it says they warn when the version differs from the pin): the launchers now pass the installed version to `scripts/claude-version.mjs`; they warn and pause below the floor in `plugin.json` or when Claude Code is missing (fix: `claude install <pin>`), stay silent from the floor to the pin, and note "newer than tested" above the pin without pausing. Keep the `CLAUDE_EXE` / `CLAUDE_BIN` sentence and name the five test cases.

## Commit

`feat(launcher): warn below the Claude Code floor, note versions newer than the pin`
Paths: `claude.bat`, `claude.sh`, `tests/launcher.test.ts`, `CHANGELOG.md`.
