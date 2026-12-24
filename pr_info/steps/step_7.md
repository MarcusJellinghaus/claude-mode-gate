# Step 7: Configuration guide

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_7.md`. Implement step 7 only: move README's "Setup", "Native mode", "What it allows" and "Redirect hints" into `docs/guide/configuration.md` (with the metacharacter table and its markers), point the docs-example test at the new file, and update every link. Test first. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/guide/configuration.md`
- Modified: `tests/readme-examples.test.ts` (`METACHARACTERS_FILE`), `README.md`, `docs/design/concepts.md` ("Users:" line), `SECURITY.md` (its `README.md#native-mode` link), `docs/guide/commands.md` (its `../../README.md#setup` link) and any other holder of `#setup`, `#native-mode`, `#what-it-allows` or `#redirect-hints`.

## WHAT

`docs/guide/configuration.md`, `# Configuration`:

- **Where the config lives**: the user config `~/.config/mode-gate/config.json` (or under `$XDG_CONFIG_HOME`); `MODE_GATE_CONFIG` overrides it (link the Setup part below for its rules, which are not repeated here); the project file `.mode-gate.json`; a short shape example; a link to [`examples/config.json`](../../examples/config.json).
- **Native and baseline mode**: from README "Native mode", plain; repo profiles and the name clash; a link to [the native mode trade-off](../../SECURITY.md#native-mode-trade-off).
- **Setup**: opens with one line, "`/gate-setup` builds a baseline from your Claude Code allow and ask rules and shows it before writing anything.", then README's Setup details (preview, `write`, `add`, where the rules go, ask gaps). Setup also says, as the issue asks, that `MODE_GATE_CONFIG` must be an absolute path and must name an existing file (a missing one is a load error, not native mode), followed by the `MODE_GATE_CONFIG` workaround for `write`.
- **Profiles**: built-in `git-write`, user profiles, repo profiles, switching with `/gate-on` (link [Commands](commands.md)).
- **What the mod allows**: README "What it allows", including rule syntax, the version check, git and staging. The metacharacter table moves here with its `<!-- readme-metacharacters -->` markers, unchanged.
- **Redirect hints**: README "Redirect hints".
- A last line links [the design's concepts](../design/concepts.md).

`tests/readme-examples.test.ts`: `METACHARACTERS_FILE = "docs/guide/configuration.md"`.

`README.md`: delete the four sections; add `- [Configuration](docs/guide/configuration.md): config file, native and baseline mode, /gate-setup, profiles, what the mod allows.` to `## Documentation`. Install's "Then run `/gate-setup`" points to the guide.

`docs/design/concepts.md`: `Users: see [Configuration](../guide/configuration.md).`

## HOW

Follow the summary's conventions. The four facts the issue lists as user-doc-only stay in SECURITY.md's known limits, so the guide may omit them.

## ALGORITHM

```text
set METACHARACTERS_FILE to the guide -> the test fails
write the guide, moving the table and markers verbatim -> the test passes
delete the README sections; add the Documentation bullet
search for "#setup", "#native-mode", "#what-it-allows", "#redirect-hints"; update holders
add the "Users:" line to docs/design/concepts.md; run the size check
```

## DATA

None.

## TESTS

- Changed: `tests/readme-examples.test.ts`.
- Slow or integration tests: none.
