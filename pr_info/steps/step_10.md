# Step 10: README overview and Quick start; CHANGELOG entry

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_10.md`. Implement step 10 only: rewrite README.md as the first read (what the mod is, a short overview, a Quick start of one screen with the native `/gate-status` example, and the Documentation list), pin that example in the docs-example test, and add one CHANGELOG entry saying where the docs moved. Test first. Make exactly one commit once the project's checks pass.

## WHERE

- Modified: `README.md`, `tests/readme-examples.test.ts` (one new pair), `CHANGELOG.md`.

## WHAT

`README.md`, in this order:

1. `# claude-mode-gate` and one paragraph on what the mod is.
2. **Overview** (short): today's Goals list, the status line, "Requires Claude Code 2.1.334 or newer", "built for Claude Code's default permission modes; auto and bypass mode are out of scope", and a link to [docs/design.md](docs/design.md).
3. **`## Quick start`**, one screen, links only, using `###` headings (not a numbered list), so the example block is unindented:
   - `### Install`: the two `/plugin` commands; run `/reload-plugins` if the install summary asks for it; everything else in the [Claude Code plugin docs](https://code.claude.com/docs/en/plugins/install.md).
   - `### Check that it runs`: run `/gate-status` and compare with the ` ```text ` block of `tests/fixtures/readme-gate-status-native.txt`, verbatim.
   - `### Where things are`: user config `~/.config/mode-gate/config.json` (`MODE_GATE_CONFIG` overrides it with an absolute path to an existing file); the project file `.mode-gate.json`; logs in `~/.claude/mode-gate/logs/`. Link the configuration and logging guides. Do not suggest that setting `MODE_GATE_CONFIG` alone is enough.
   - `### First steps`: native mode needs no config; `/gate-on git-write` for a built-in profile; `/gate-setup` to build a baseline; `/gate-why` and `/gate-explain` to see why a call was decided. Each links its guide.
4. **`## Documentation`**: the list built in steps 4 to 9, in reading order (configuration, commands, logging, subagents and headless, security, development).

No update steps (left to #100).

`tests/readme-examples.test.ts`: add `["README.md", "gate-status-native"]` to `EXAMPLES`.

`CHANGELOG.md`: one bullet at the top of `## Unreleased`: the README is now a Quick start and overview; user guides live in `docs/guide/`, the known limits and what the mod can reach in SECURITY.md, and the design's detail sections in `docs/design/`, with `docs/design.md` as the entry point. Old entries unchanged.

## HOW

Follow the summary's conventions. Every README fact left from earlier steps either moves to its guide or is dropped because a guide already says it.

## ALGORITHM

```text
add the README native pair to EXAMPLES -> the test fails
rewrite README.md with the native example block verbatim -> the test passes
confirm no README section repeats a guide; add the CHANGELOG bullet
run the size check
```

## DATA

None.

## TESTS

- Changed: `tests/readme-examples.test.ts`.
- Slow or integration tests: none.
