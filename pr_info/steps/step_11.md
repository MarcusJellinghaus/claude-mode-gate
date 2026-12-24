# Step 11: "Behaviour change updates README.md" becomes "README.md or the guide that describes it"

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_11.md`. Implement step 11 only: update the behaviour-change rule in `.claude/CLAUDE.md` and `.claude/knowledge_base/planning_principles.md`, and add that knowledge-base file to the refresh list in `.claude/README.md`. Make exactly one commit once the project's checks pass.

## WHERE

- `.claude/CLAUDE.md`, "Testing strategy", item 6 (Documentation checks).
- `.claude/knowledge_base/planning_principles.md`, the "Behaviour changes" bullet.
- `.claude/README.md`, the list after "A refresh redeploys the skills, agents and knowledge base and overwrites local edits. Re-apply:".

## WHAT

- `.claude/CLAUDE.md`: "A change that alters behaviour updates README.md and CHANGELOG.md in the same commit." becomes "A change that alters behaviour updates README.md or the guide that describes it, and CHANGELOG.md, in the same commit."
- `planning_principles.md`: "**Behaviour changes** update README.md and CHANGELOG.md in the same commit." becomes "**Behaviour changes** update README.md or the guide that describes it, and CHANGELOG.md, in the same commit."
- `.claude/README.md`: a new bullet in the re-apply list: `- the behaviour-change rule in .claude/knowledge_base/planning_principles.md ("README.md or the guide that describes it");`, matching the list's punctuation.

## HOW

Text only. If the mod's path guard denies a write to a file under `.claude/` (for example in a headless run, where its asks are denies), write one line to `pr_info/.blocked.txt` naming the denied path and stop.

## ALGORITHM

None.

## DATA

None.

## TESTS

- None (docs only).
- Slow or integration tests: none.
