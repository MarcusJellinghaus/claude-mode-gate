# Step 9: design, API notes, CLAUDE.md and SECURITY.md

See `pr_info/steps/summary.md` and issue #14, section "Gates and docs" (the `docs/design.md`, `.claude/CLAUDE.md`, `docs/mods-api-notes.md` and `SECURITY.md` lists). This is a docs-only step. No tests are needed, because `docs:lint` and `check:docs` run in `npm run check`.

## LLM prompt

> Read `pr_info/steps/summary.md`, this file (`pr_info/steps/step_9.md`) and the "Gates and docs" section of issue #14 (`github_issue_view(14, body_file=".scratch/issue_14_body.md")`, then `read_file`; delete the scratch file afterwards). Make only the doc edits listed, in short, complete sentences, describing the code as it now is. Run `npm run format`, then `npm run check`, then write the commit message `docs: describe the shared gate path, tool hooks and headless behaviour` to `pr_info/.commit_message.txt`. Do not commit: the workflow commits.

## WHERE

- `docs/design.md`
- `docs/mods-api-notes.md`
- `.claude/CLAUDE.md` (testing strategy item 4 only; the rules and coverage rows were done in step 4)
- `SECURITY.md`

## WHAT

### `docs/design.md`

- **Decision order:**
  - The `source` list gains `version` and `ceiling`.
  - Add the ceiling rule: a `deny` or unknown ceiling gives a mod deny, also when the mod is not set up; an `ask` ceiling passes a mod allow through.
  - Add the version rule: the mod's allow rules are off, in both hooks.
  - Add a note that `isCeilingUnread` is ignored.
  - Add the not-set-up exception to "an unknown `decision` is never passed through".
- **Headless runs:**
  - `approver` absent replaces `isInteractive` for the conversion.
  - It is per call, so a background subagent in an interactive session is converted too.
  - `$.tool.check` queries and MCP calls that go straight to their server are converted as well (stricter, intended).
- **Failure:**
  - Remove the closure-variable text and the `next.error.kind === 're-entry'` text.
  - "#14 enforces it" becomes: when `versionOk` is not true, the mod's allow rules are off, while Claude Code's own verdict and the mod's denies and asks still apply.
  - Add the `tool.check` `.catch`: a fixed deny without an `approver`, else a fixed ask.
  - Remove the re-entry paragraph ("Re-entry passes through"): there is no re-entry branch.
- **Code structure and result shapes:**
  - `gate.ts`'s injected parts, with no `hook` kind and no `log`.
  - `gate.ts` returns only the final Decision.
  - A pass-through is a Decision with `source` `claude-code`; `answerOf` maps any other Decision to `{ decision, reason }` with no `rule`.
  - `log`, the guard context and the record write move to their owners.
  - The effective set: the main-session helper and the no-record subagent set live in `commands.ts` until #8.
- **"Where profiles live"** (Not set up paragraph) and the Events note on not set up: add the ceiling deny.
- **Events rows:**
  - `tool.call` (matcher `Bash` only; subagent-Bash deny).
  - `tool.check` (the shared path).
  - The `session.start` row: "Draft 12 applies the starting profiles" becomes "`start()` applies them".
- **Security model:**
  - "handlers return constants" becomes: the `tool.call` handler returns `next(e)` when the tool ran; the `tool.check` handler picks its fixed deny or ask by `approver`.
  - "#14 never allows unless it passed" becomes "the mod's allow rules are off".
- **Assumption 12:** headless is decided by `approver`, not `isInteractive`.
- **"Impact on the drafts"** row 12: drop the re-entry no-op.
- **"Prior art" (sec-default):**
  - sec-default keeps the verdict; this design returns Claude Code's deny first, and its handler returns a fixed answer (deny without an `approver`, else ask).
  - Fix the last bullet ("agrees with the pass-through in Failure").
- **Every `source` list** in the document gains `version` and `ceiling`.

### `docs/mods-api-notes.md`

- Record `approver` on `ToolCheckInput`, and `setting` and `plugin` on `ToolCheckResult`; update the "Tool events (verbatim)" block.
- Remove the re-entry text in the intro, in claim 8, in "Hook plumbing" (`next.error.kind ('re-entry')`) and in "Behaviour notes".
- Remove the `next.error.cause` mention in "Hook plumbing": it is not in `HookFailure`.
- Record what the kit tests of step 8 showed (`plugin/tests/tool-hooks.test.ts`, probe rows 2 and 3):
  - A `tool.check` refusal reached through `$.tool.call` resolves as an errored result, `{ ref, result: "Error: …", text, isError: true }`, not `{ deny }`. The hook's reason appears in both `result` and `text`.
  - A `tool.run` hook's `{ result: "bottom: ran" }` comes back from `$.tool.call` unchanged.
  - `$.tool.call` never reaches the test's own `tool.call` hook (build #3369).

### `.claude/CLAUDE.md`

Testing strategy item 4: "a guard that throws produces a deny" becomes: `tool.call` denies; `tool.check` denies without an `approver` and asks with one.

### `SECURITY.md`

The version-check text says that while the check has not passed, the mod's allow rules are off. Claude Code's own verdict and the mod's denies and asks still apply.

## HOW / ALGORITHM / DATA

Not applicable: text only. Keep the existing style. markdownlint must pass, and Prettier may reflow tables.

## Done when

`npm run check` passes, and no doc still says re-entry, `isInteractive` for the headless conversion, or "never allows unless it passed".
