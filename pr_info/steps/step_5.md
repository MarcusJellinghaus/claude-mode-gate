# Step 5: Close the marketplace-name item and add the changelog entry

See [summary.md](summary.md). One commit. Documentation only; step 2's `tests/readme-examples.test.ts` release check also scans `CHANGELOG.md` and `.claude/CLAUDE.md` for placeholders.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_5.md`). Make the three edits below in `docs/design.md`, `.claude/CLAUDE.md` and `CHANGELOG.md`, and nothing else in those files. Run `npm run docs:lint`, `npm run format`, then `npm run check`; commit with `git_commit` (explicit `paths`) and push with `git_push`.

## Precondition

`docs/design.md` contains "Nothing is built yet.", the line "Known limits (for `SECURITY.md`, Draft 13):", and `## Open items` with the single entry "- The marketplace name."; `.claude/CLAUDE.md` contains "Do not pick the marketplace name without asking. It is an open item in `docs/design.md`. The licence is MIT."; `SECURITY.md` has a `## Known limits` heading (step 4). If any does not hold, write one line to `pr_info/.blocked.txt` and stop.

## WHERE and WHAT

1. **`docs/design.md`** (Boy Scout, nothing else):
   - Summary: delete the sentence "Nothing is built yet."
   - Security model: "Known limits (for `SECURITY.md`, Draft 13):" → "Known limits (also in [SECURITY.md](../SECURITY.md#known-limits)):".
   - Open items: replace "- The marketplace name." with "None." Keep the `## Open items` heading (`.claude/CLAUDE.md`'s KISS principle refers to it).
   - Do not touch the fixes #9, #10 and #50 own.
2. **`.claude/CLAUDE.md`**, Workflow: replace the marketplace line with "The marketplace is `claude-mode-gate` and the plugin `mode-gate`. The licence is MIT." (not a protected file).
3. **`CHANGELOG.md`**: one bullet at the top of `## Unreleased`, for example: "README restructured around what the mod can reach, what it allows and its known limits, with an install line, the `/gate-on`, `/gate-off` and `/gate-status` examples and the example baseline's scripts; SECURITY.md gains the threat model, the path tiers, the known limits and the conditional limitations, and a reporting scope that excludes documented limits. `tests/readme-examples.test.ts` keeps the README examples, script list and metacharacter table in step with the fixtures, `examples/config.json` and `BASH_METACHARACTERS`, and runs the release docs check. The `/gate-why` example shows `Bash(git commit -m *)`. The marketplace name `claude-mode-gate` is decided." The entry must not contain the literal placeholder `_To be written._` (the release check would fail).

## Checks and commit

- `npm run docs:lint`, `npm run format`, then `npm run check`.
- `git_commit(message="docs: close the marketplace-name item and add the changelog entry", paths=["docs/design.md", ".claude/CLAUDE.md", "CHANGELOG.md"])`, then `git_push`.
