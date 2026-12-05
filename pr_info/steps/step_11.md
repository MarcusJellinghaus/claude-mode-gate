# Step 11: design, security and metadata docs

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 11 only. Docs only: no code. Run `npm run format` and `npm run check` (markdownlint, `check:docs`, `check:manifests`, `tests/readme-examples.test.ts`); commit once with `git_commit` and explicit `paths`.

## Goal

The docs describe native mode as built in steps 1 to 10.

## WHERE and WHAT

- `docs/design.md`:
  - Summary and its "Repo description"; Goals and non-goals (goal 4 holds in mod mode only).
  - Concepts (base mode); Where profiles live: replace the "Not set up" paragraph with native mode, `base`, the native-file `baseline` error, repo profiles and snapshots, the name clash.
  - Baseline (mod only); Decision order (`mode` input, native skips, `rule` asks protected in native, version, ceiling, headless).
  - Matching (deny bypass forms fall back to Claude Code's verdict in native mode).
  - Commands (`/gate-on` repo profiles, native texts).
  - Subagents (no step 1 in native mode).
  - Lifetimes and Headless runs (start profiles after `/clear` in native mode).
  - Protected paths (`.mode-gate.json` ask; native drop of risky-file asks; cannot-verify by mode).
  - Decision log and its band table (no file: no log; the log-file deny still guards the default path); Code structure and Events (`BaseMode`, `modeOf`, `repoProfiles`, `checkPaths` `mode`, `GateInput.mode`).
  - Threat model, Security model (its known limit on cached proposals); Later ("Project profiles that become usable after per-repo approval" partly done).
- `SECURITY.md`: the security trade-off list from issue #83.
- `.claude/CLAUDE.md`, Testing strategy item 4: the reset test also covers start profiles returning in native mode.
- `package.json` and `plugin/.claude-plugin/plugin.json` `description`: replace "Bash that no active rule allows asks" with a sentence that covers both modes, e.g. "Starts from Claude Code's own permissions or a baseline you set up; switchable profiles add allows, asks and denies." Keep both equal if `check:manifests` or a test compares them.
- `README.md`: first paragraph, and any remaining "not set up" wording.
- `CHANGELOG.md`: one line for the docs.

## HOW / ALGORITHM / DATA

Not applicable (docs).

## Checks and commit

`npm run format`, `npm run check`.

Commit: `docs: describe native base mode`
