# Summary: Plugin updates — drop the version pin and allow auto-update (#100)

## Goal

Every push to `main` reaches the author as a plugin update.

- `plugin/.claude-plugin/plugin.json` pins `"version": "0.0.0"`. Claude Code takes the version from `plugin.json` first, so it never sees an update. Without `version`, the 12-character commit SHA becomes the version.
- The launchers set `DISABLE_AUTOUPDATER=1`, which also turns off plugin auto-updates. `FORCE_AUTOUPDATE_PLUGINS=1` turns them back on while the main auto-updater stays off.

## Design changes

1. **No version anywhere.** `version` is removed from `plugin.json`, `package.json` (allowed for a `private` package) and the two root entries of `package-lock.json` (edited by hand).
2. **`check:manifests` guards the decision.** `plugin.json` must have no `version`. `version` is no longer a required field, and the rule that compared the `plugin.json` and `package.json` versions is dropped without a replacement.
3. **`plugin:validate` becomes a small wrapper** (`scripts/plugin-validate.mjs`). `claude plugin validate plugin --strict` exits 1 when `plugin.json` has no version. The wrapper keeps the check strict except for that one warning:
   - a pure function `findValidateProblems(exitCode, output)` → `string[]`;
   - exit 0 passes;
   - exit 1 passes only when the counted part of the output (everything before the plugin-directory section, which `--strict` does not count) has no error and exactly one warning, the one containing `No version specified`;
   - anything else fails, including output it doesn't recognise (stop on doubt).
   - The npm script name stays `plugin:validate`, so the agent Bash guard, `.claude/settings.json`, CI, `mcp-coder.toml` and `docs/repo-settings.md` need no change.
4. **A capture mode in `scripts/claude.mjs`**, still the one way the repo starts Claude Code. The spawn moves into one private helper. `runClaude` keeps its signature, and a new `captureClaude(args)` returns `{ code, output }` (stdout plus stderr). `scripts/claude.mjs` gets no `FORCE_AUTOUPDATE_PLUGINS`.
5. **The launchers** (`claude.sh`, `claude.bat`) also set `FORCE_AUTOUPDATE_PLUGINS=1`, with a comment saying why.
6. **The log's mod version becomes null.** This is accepted and already covered by `plugin/tests/log-session.test.ts`. `pluginRoot` still names the commit's cache folder.

Not done (KISS): no fixture file (the test table holds short strings copied from the real output), no unit test of the spawn itself, no edit to assumption 9 (optional in the issue; `<version>` stays correct).

## Files

Created:

- `scripts/plugin-validate.mjs` — the wrapper (pure function plus guarded `main`).
- `tests/plugin-validate.test.ts` — table tests for `findValidateProblems`.

Modified:

- `scripts/claude.mjs` — `captureClaude` and the shared spawn helper.
- `package.json` — the `plugin:validate` script, no `version`.
- `package-lock.json` — no root `version`.
- `plugin/.claude-plugin/plugin.json` — no `version`.
- `scripts/check-manifests.mjs` — the new rule; `versionProblems` replaced.
- `tests/check-manifests.test.ts` — fixture, required-fields row, version tests.
- `tests/check.test.ts` — the expected `plugin:validate` script text.
- `claude.sh`, `claude.bat` — `FORCE_AUTOUPDATE_PLUGINS=1`.
- `.claude/CLAUDE.md` — the launcher variable list, the `plugin:validate` Commands row, Testing strategy item 5.
- `.claude/README.md` — "Repo setup for mcp-coder" records the launcher change.
- `README.md` — the update note in `### Install`.
- `CHANGELOG.md` — entries under `## Unreleased`.

## Steps

1. `plugin:validate` wrapper and capture mode (the version is still present, so the validator exits 0).
2. Drop the version and change the `check:manifests` rule, with the README update note.
3. Launchers turn on plugin auto-update.
