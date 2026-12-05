# Summary: README, SECURITY.md and CHANGELOG — reach, limits and threat model (#15)

Issue #15 is Draft 13, the last step of epic #16. It is documentation only: no change to the mod's behaviour.

## Goal

Document what the mod can reach, what it allows, how to use it and where its limits are, so that neither `README.md` nor `SECURITY.md` promises more than the mod does. Source of truth: `docs/design.md` and the merged code. Full scope: issue #15 (`github_issue_view(15, body_file=".scratch/issue_15_body.md")`).

Never claim that force pushes are blocked, that PowerShell is gated, that a Bash deny rule is a hard block, that everything outside the baseline asks, or that Claude cannot rewrite "the policy" in general. Never advise an ask rule `Bash(dangerouslyDisableSandbox:true)`.

## Architectural / design changes

- **No runtime change.** Nothing under `plugin/` changes. No new module, dependency, cruiser rule, coverage entry or kit test.
- **The README becomes a tested contract.** A new vitest file, `tests/readme-examples.test.ts`, ties the README to the code:
  - every README example is a `text` code block whose content equals its pinned fixture in `tests/fixtures/readme-gate-*.txt` (the same fixtures the command unit tests pin, so code, fixture and README cannot drift apart);
  - the README's script list equals the `Bash(npm run …)` rules of `examples/config.json`'s baseline;
  - the README's metacharacter table equals `BASH_METACHARACTERS` from `plugin/hooks/policy.ts`;
  - `findDocProblems({ release: true })` from `scripts/check-docs.mjs` passes on the real files, so the release placeholder check now runs on every `npm run check` (nothing ran `RELEASE=1` before).
- **KISS choices in the test.**
  - Examples are found by content (`readme` contains the fenced fixture), not by a marker: drift makes the block unfindable, so the test fails. No extraction code, no markers.
  - Only the script list and the metacharacter table carry an HTML-comment marker pair (`<!-- readme-scripts -->` … `<!-- /readme-scripts -->`, `<!-- readme-metacharacters -->` … `<!-- /readme-metacharacters -->`), because there the test must also catch extra or missing entries.
  - Order-sensitive `toEqual` comparisons (README follows the config's and the constant's order).
  - `\r` is stripped from the README (CRLF on a Windows checkout); fixtures are LF without a trailing newline.
- **README restructured** into a fixed order of 13 sections (see step 3; step 2 first adds the parts the test checks, in place). Existing paragraphs move mostly verbatim; new text is added around them. No fact is dropped.
- **Limits live in one full place.** `SECURITY.md` holds the threat model, the full path tiers, every known limit and the conditional limitations. The README states each limit in one line and links `SECURITY.md`; for path guards it keeps a summary with a pointer to `docs/design.md`, Protected paths.
- **`/gate-why` fixture corrected** to `Bash(git commit -m *)`, the rule `git-write` actually holds.
- **Marketplace name decided** (`claude-mode-gate`): it leaves `docs/design.md` Open items (which becomes `None.`) and `.claude/CLAUDE.md`'s Workflow.

## Files

Created:

- `tests/readme-examples.test.ts`

Modified:

- `tests/log-format.test.ts` (one rule string in `whyText` › "prints the pinned README example")
- `tests/fixtures/readme-gate-why.txt`
- `README.md`
- `SECURITY.md`
- `docs/design.md`
- `.claude/CLAUDE.md`
- `CHANGELOG.md`

Read only (sources of facts): `docs/design.md`, `examples/config.json`, `plugin/hooks/policy.ts`, `plugin/hooks/builtin-profiles.ts`, `plugin/hooks/guards.ts`, `plugin/hooks/explain.ts`, `plugin/hooks/register.ts`, `plugin/hooks/config.ts`, `plugin/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.claude/README.md`, `scripts/check-docs.mjs`, `tests/fixtures/readme-gate-*.txt`.

## Steps

| Step | Commit                                                                    | Content                                                                                                       |
| ---- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1    | `fix(tests): pin the /gate-why example to Bash(git commit -m *)`          | Test input, fixture, README copy                                                                              |
| 2    | `docs(readme): add reach, allows and command examples, guarded by a test` | `tests/readme-examples.test.ts` first, then in place: three examples, What it can reach, What it allows       |
| 3    | `docs(readme): restructure around reach, allows and limits`               | README reorder, Install, Setup additions, Subagents, Headless runs (manual `claude -p` example), Known limits |
| 4    | `docs(security): add threat model, path tiers and known limits`           | `SECURITY.md`                                                                                                 |
| 5    | `docs: close the marketplace-name item and add the changelog entry`       | `docs/design.md`, `.claude/CLAUDE.md`, `CHANGELOG.md`                                                         |

Each step: `npm run format`, then `npm run check`, then `git_commit` with explicit `paths`, then `git_push`.

## Working rules (all steps)

- Files and git through the `mcp__mcp-workspace__*` tools; Bash only for the approved `npm run` scripts. One test file: `npm run test -- tests/<name>.test.ts`.
- If a precondition named in a step does not hold, write one line to `pr_info/.blocked.txt` and stop.
- Do not edit `pr_info/TASK_TRACKER.md`.
- Concise writing, complete sentences, conventional commit messages without attribution footers.

## After merge (owner, not part of these steps)

- lychee checks the README anchors on push (CI only).
- Confirm GitHub private vulnerability reporting is on.
- Try the install line in a real session (assumption row 16).
- Confirm the route of Claude Code's auto-memory writes and whether they ask under the mod.
