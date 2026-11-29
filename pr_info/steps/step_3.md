# Step 3: Required-check note in `ci.yml` and CLAUDE.md

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) exactly. Replace the required-check line in the `.github/workflows/ci.yml` header and add one bullet to the Workflow section of `.claude/CLAUDE.md`. Change nothing else in either file. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`.

## WHERE

- Modify `.github/workflows/ci.yml`: the header comment only.
- Modify `.claude/CLAUDE.md`: the `## Workflow` section.

## WHAT

No functions. Comment and doc text only. No job, step or trigger changes.

## HOW

1. In `.github/workflows/ci.yml`, replace this header line:

   ```yaml
   # Job names are required-check names: don't rename them, and never skip a check with a step-level `if`.
   ```

   with:

   ```yaml
   # Job names, matrix `name:` values included, are check names: changing `node: [24]` renames
   # two required contexts. Renaming or removing a required job, or adding one that should be
   # required, also needs the main ruleset (admin step) and docs/repo-settings.md updated.
   # Never skip a check with a step-level `if`.
   ```

   If that line is not found, write one line to `pr_info/.blocked.txt` and stop.

2. In `.claude/CLAUDE.md`, under `## Workflow`, add this bullet after "Run `npm run check` before committing. …":

   ```markdown
   - Job and matrix `name:` values in `.github/workflows/ci.yml` are check names. Renaming or removing a required job, or adding one that should be required, also needs the `main` ruleset (an admin step) and `docs/repo-settings.md` updated; changing `node: [24]` renames two required contexts. Never skip a check with a step-level `if`.
   ```

3. Run `npm run format`, then `npm run check`, and fix any failing gate.
4. Commit with `git_commit(paths=[".github/workflows/ci.yml", ".claude/CLAUDE.md"], message="docs(ci): note that required checks follow the main ruleset")`.

## ALGORITHM

None: two text edits, format, check.

## DATA

None.

## Notes

- No CHANGELOG entry: this step changes no behaviour, only comments and contributor docs.
- `check-sensitive-files` flags every `ci.yml` change on the PR. That is expected.
