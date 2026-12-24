# Step 4: Logging guide

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_4.md`. Implement step 4 only: move README's "Decision log" section into a new plain-language guide `docs/guide/logging.md`, link it with `docs/design/logging.md`, and update every link to the old section. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/guide/logging.md`
- Modified: `README.md`, `docs/design/logging.md` (the "Users:" line), `docs/design/code-structure.md` (Repo layout `docs/` line gains `guide/`), and any file that links `README.md#decision-log` or `#decision-log` inside README.

## WHAT

`docs/guide/logging.md`, `# Logging`, short sections:

- **Where the logs are**: `~/.claude/mode-gate/logs/`, one file per UTC day and session, `tool-calls-YYYY-MM-DD-<session>.jsonl`, continued in `-2`, `-3` past 1 MiB; `/gate-status` names the current file. Always on, in native mode and without a user config too.
- **What they hold**: one `check` line per permission decision (what it names, briefly) and the event-line `kind` table from README.
- **What never**: one sentence, for example "File contents, prompt text and tool output are never logged; secrets are masked in their obvious forms only.", linking [SECURITY.md's known limits](../../SECURITY.md#known-limits). SECURITY.md's limit "The log holds arguments and rules" keeps the full text (file contents, prompt and tool output, masking, the mod never deletes log files); the guide does not repeat it. README facts that neither SECURITY.md nor `docs/design/logging.md` holds (skill text, tool descriptions, a failed call's error text) go into that one sentence.
- **Change the folder**: the user config's `logDir` (absolute, or relative to the session root; put it in `.gitignore` inside a project), the ignored values (equal to or containing the project root or home folder), no home folder means no log; `machine` and `MODE_GATE_MACHINE` with its fallbacks; a project's `.mode-gate.json` cannot set either.
- A last line linking the exact rules: [the design's decision log](../design/logging.md#decision-log), and the log's security note in [SECURITY.md](../../SECURITY.md#known-limits).

Leave out the edge cases `docs/design/logging.md` already holds (write queue, lost lines, 4 MiB reads, UNC folders, `no clock`, the old `mode-gate.log.jsonl`); keep any README fact that no design file holds.

`README.md`: delete `## Decision log`; add a `## Documentation` list (if not there yet) near the top with `- [Logging](docs/guide/logging.md): where the logs are and what they hold.`; README links to `#decision-log` point to `docs/guide/logging.md`.

`docs/design/logging.md`: under its "Part of" line, `Users: see [Logging](../guide/logging.md).`

## HOW

Follow the summary's conventions: move, don't copy; links follow the move; size check.

## ALGORITHM

```text
write docs/guide/logging.md from README "Decision log", plain, with links to design and SECURITY
delete the README section; add the Documentation bullet
search for "#decision-log" in README.md, SECURITY.md, docs/ and update README-anchor holders
add the "Users:" line to docs/design/logging.md and guide/ to the Repo layout docs/ line
run the size check
```

## DATA

None.

## TESTS

- No test changes: no pinned example lives in this section.
- Slow or integration tests: none. The CI `link-check` job checks the new links.
