# Step 1: Widen the CI link check

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_1.md`. Implement step 1 only: widen the lychee link check in CI to every Markdown file, so the later moves are link-checked on each push. Make exactly one commit once the project's checks pass.

## WHERE

- `.github/workflows/ci.yml`, job `link-check`, the `args` of the lychee step.

## WHAT

Replace the input `"./*.md"` with `"./**/*.md"` and add `--exclude-path pr_info` (plan files are committed there on feature branches; `.markdownlint-cli2.jsonc` already ignores that folder). Keep every other flag and exclude (`node_modules`, `.claude/skills`, `.claude/agents`, `coverage`) and keep the job name `link-check` unchanged: it is a required check.

```yaml
args: >-
  --no-progress --offline --include-fragments
  --exclude-path node_modules --exclude-path .claude/skills
  --exclude-path .claude/agents --exclude-path coverage
  --exclude-path pr_info
  "./**/*.md"
```

## HOW

The wider input now also checks `docs/*.md`, `docs/architecture/`, `.claude/CLAUDE.md`, `.claude/README.md` and `.claude/knowledge_base/`. Before committing, look at the relative links and `#fragment` links in those files (`search_files` with pattern `\]\((?!https?:)[^)]+\)`) and fix any that do not resolve. The knowledge base has no relative links today, so it needs no exclude.

If the mod's path guard denies the write to `.github/workflows/ci.yml` (for example in a headless run, where its asks are denies), write one line to `pr_info/.blocked.txt` naming the denied path and stop.

## ALGORITHM

None.

## DATA

None.

## TESTS

- Unit tests: none (CI configuration only).
- Slow or integration tests: none. The `link-check` job runs in CI on the branch push. If a link it reports cannot be fixed by correcting its path or anchor, write one line to `pr_info/.blocked.txt` naming the link and stop.
