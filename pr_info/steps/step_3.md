# Step 3: `.claude/README.md` and the link from `.claude/CLAUDE.md`

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_3.md` exactly. Create `.claude/README.md` with the sections below and link it from the "Skills, agents and knowledge base" paragraph of `.claude/CLAUDE.md`, and add the `CHANGELOG.md` line. Change no skill or agent. Verify the dependency grep against the README. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`. If a precondition below does not hold, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- `.claude/README.md` (new).
- `.claude/CLAUDE.md`: the paragraph under `### Skills, agents and knowledge base`.
- `CHANGELOG.md`: one new line at the top of `## Unreleased`.

## WHAT

### `.claude/README.md`

Plain headings and bullet lists, no tables. It must pass markdownlint (MD013, MD033, MD038 and MD041 are off; the other rules apply) and Prettier. Content:

```text
# Skills and agents: what needs mcp-coder

Intro (2-3 sentences): `.claude/skills`, `.claude/agents` and `.claude/knowledge_base` come from
mcp-coder (`mcp-coder init --just-skills`) and are adapted locally. The skills below are kept as
they are and work only with mcp-coder's setup. Upstream ships no README here, so a refresh keeps
this file.

## mcp-coder dependencies

### mcp-coder CLI
- `implement_direct`: `mcp-coder gh-tool checkout-issue-branch` (frontmatter allow and step).
- `implementation_needs_rework`: `mcp-coder implement`.
- `rebase` (`rebase/rebase_design.md`): `mcp-coder rebase`.
- `epic_run` (`epic_run/watch_list_mode.md`) and `jenkins_watch`: `mcp-coder verify`.

### Status labels and the GitHub Action behind them
- The status labels in general: the skills use `status-0x` and also `status-10`, `status-17`,
  `status-17f`, `status-91` and `status-99`.
- `epic_run/SKILL.md`: mcp-coder's `labels.json` (`vscodeclaude.commands`).

### VSCodeClaude file (fallback)
- `.vscodeclaude_status.txt`, read only as a fallback after `$ARGUMENTS`, in `implement_direct`,
  `issue_analyse`, `issue_approve` and `issue_analyse_supervisor`; also named in
  `agents/issue-analyst.md`.

### Jenkins
- `jenkins_watch`, whole. Its `--repo` names a coordinator section, not a GitHub repo.

### mcp-coder docs read through `reference_name`
- `epic_run/SKILL.md`: `docs/processes-prompts/processes/failure-handling.md`.
- `issue_update`: `docs/repository-setup/github.md`.
- `pr_comment_triage`: mcp-coder's automated notes (lines with ❌).
- `jenkins_watch`: `docs/processes-prompts/development-process.md` and
  `docs/processes-prompts/processes/failure-handling.md`.

## Repo setup for mcp-coder
- the `mcp-coder gh-tool` allow in `.claude/settings.json`;
- `tools/jenkins_watch*.py` and their pytest tests `tests/tools/*.py`;
- `mcp-coder.toml`;
- the `approve-command.yml` and `label-new-issues.yml` workflows;
- the launcher's `MCP_CODER_*` variables and `mcp-coder setup --check` in `claude.bat` and `claude.sh`;
- the `mcp-coder` reference project in `.mcp*.json`;
- `.mcp-file-access` (read-only `.vscodeclaude_status.txt`);
- the `.gitignore` entries `/.mcp-coder/*` and `.vscodeclaude_*`;
- `pr_info/`, with its entries in `.markdownlint-cli2.jsonc` and `.prettierignore` and CI's
  `check-forbidden-folders` job.

## Agents under a gated config
- Privileged agents (`commit-pusher`, `issue-updater`, `issue-approver`): their frontmatter hook's
  allow holds only while no mode-gate ask or deny rule matches `git_commit`, `git_push`,
  `github_issue_edit` or `github_issue_set_status`; see "Subagents" in `docs/design.md`.
- Bash-using agents (`code-engineer`, `issue-analyst`, `plan-engineer`, `commit-pusher`): a
  subagent's Bash call is denied unless an active mode-gate allow rule matches; a hook allow does
  not help. Their scripts, from the `agent-bash-guard.mjs` lines in their frontmatter: `format`,
  `format:check`, `typecheck`, `lint`, `lint:fast`, `arch`, `deadcode`, `docs:lint`,
  `check:manifests`, `check:catch`, `check:pins`, `check:docs`, `plugin:validate`, `plugin:test`,
  `test`, `test:coverage` and `check`, plus `test -- tests/<name>.test.ts`. `format` is the only one
  that writes source files.
- When reviewing a generated config, keep these `Bash(npm run …)` rules in the baseline, not in a
  project profile. `tests/example-config.test.ts` checks them against `examples/config.json`.
- The example baseline has no `Bash(mcp-coder gh-tool checkout-issue-branch *)`, so
  `implement_direct` asks under a gated config.

## Refresh list
A refresh redeploys the skills, agents and knowledge base and overwrites local edits. Re-apply:
- the npm-script mapping in `.claude/CLAUDE.md` ("Skills, agents and knowledge base": format, ruff,
  pylint, mypy, pytest, vulture and import-linter to their `npm run` scripts);
- `python.md` dropped;
- in the four Bash-using agents, Bash plus the `scripts/agent-bash-guard.mjs` hook in place of
  upstream's `mcp-tools-py` tools;
- re-run the dependency grep over `.claude/skills` and `.claude/agents` with the pattern
  `mcp-coder|mcp_coder|vscodeclaude_status` and update this README.

Chores go to the chore list issue #40.
```

Write real Markdown (no code fence around the file); headings as shown, list items as `-`.

### `.claude/CLAUDE.md`

In the paragraph under `### Skills, agents and knowledge base`, replace

`A refresh redeploys them and re-applies those adaptations (wiki: `Processes/Chore Implementation`, step 3).`

with

`A refresh redeploys them and re-applies those adaptations: see the refresh list in [README.md](README.md), which also lists what still needs mcp-coder (wiki: `Processes/Chore Implementation`, step 3).`

Keep the rest of the paragraph, including the npm-script mapping, unchanged.

### `CHANGELOG.md`

Add one line at the top of `## Unreleased`, in the style of the existing `docs/repo-settings.md` entry:

```text
- [.claude/README.md](.claude/README.md) lists what the skills and agents still need from mcp-coder, the repo setup carried for it, the agents' baseline scripts and the refresh list. `docs/design.md` (Subagents) keeps the privileged agents, on the precondition that no mod ask or deny rule matches `git_commit`, `git_push`, `github_issue_edit` or `github_issue_set_status`.
```

## HOW

- Pure documentation. `npm run docs:lint` and `npm run format:check` (inside `npm run check`) cover `.claude/README.md`; lychee does not check `.claude/*.md`.

## ALGORITHM (verification)

```text
hits = search_files(pattern="mcp-coder|mcp_coder|vscodeclaude_status", glob=".claude/skills/**")
     + search_files(same pattern, glob=".claude/agents/**")
for each hit: the README names its skill or agent in the matching group
if a hit has no group: add it to the closest group
```

## DATA

- At 1e7e971 the grep has 19 hits, in `agents/issue-analyst.md` and the skills `epic_run` (`SKILL.md`, `watch_list_mode.md`), `implementation_needs_rework`, `implement_direct`, `issue_analyse`, `issue_analyse_supervisor`, `issue_approve`, `issue_update`, `jenkins_watch`, `pr_comment_triage` and `rebase` (`rebase_design.md`). All fall into the groups above.

## Preconditions

- `.claude/README.md` does not exist yet. If it does, write one line to `pr_info/.blocked.txt` and stop.

## Commit

- `npm run format`, `npm run check`.
- `git_commit(paths=[".claude/README.md", ".claude/CLAUDE.md", "CHANGELOG.md"], message="docs(claude): list the mcp-coder dependencies and the refresh list")`.
