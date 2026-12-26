# Skills and agents: what needs mcp-coder

`.claude/skills`, `.claude/agents` and `.claude/knowledge_base` come from mcp-coder (`mcp-coder init --just-skills`) and are adapted locally. The skills below are kept as they are and work only with mcp-coder's setup. Upstream ships no README here, so a refresh keeps this file.

## mcp-coder dependencies

### mcp-coder CLI

- `implement_direct`: `mcp-coder gh-tool checkout-issue-branch` (frontmatter allow and step).
- `implementation_needs_rework`: `mcp-coder implement`.
- `rebase` (`rebase/rebase_design.md`): `mcp-coder rebase`.
- `epic_run` (`epic_run/watch_list_mode.md`) and `jenkins_watch`: `mcp-coder watch` (the watcher and its `--follow` Monitor) and `mcp-coder verify`.
- `epic_run`: `mcp-coder config get`, and the `epic-run-operator` agent with `mcp-coder gh-tool merge-pr` and its frontmatter hook `mcp-coder gh-tool epic-run-hook`.

### Status labels and the GitHub Action behind them

- The status labels in general: the skills use `status-0x` and also `status-10`, `status-17`, `status-17f`, `status-91` and `status-99`.
- `epic_run/SKILL.md`: mcp-coder's `labels.json` (`vscodeclaude.commands`).

### VSCodeClaude file (fallback)

- `.vscodeclaude_status.txt`, read only as a fallback after `$ARGUMENTS`, in `implement_direct`, `issue_analyse`, `issue_approve` and `issue_analyse_supervisor`; also named in `agents/issue-analyst.md`.

### Jenkins

- `jenkins_watch`, whole. Its `--repo` names a coordinator section, not a GitHub repo.

### mcp-coder docs read through `reference_name`

- `epic_run/SKILL.md`: `docs/processes-prompts/processes/failure-handling.md`.
- `issue_update`: `docs/repository-setup/github.md`.
- `pr_comment_triage`: mcp-coder's automated notes (lines with ❌).
- `jenkins_watch`: `docs/processes-prompts/development-process.md` and `docs/processes-prompts/processes/failure-handling.md`.

## Repo setup for mcp-coder

- the `mcp-coder gh-tool` allow in `.claude/settings.json`;
- `mcp-coder.toml`;
- the `approve-command.yml` and `label-new-issues.yml` workflows;
- the launcher's `MCP_CODER_*` variables and `mcp-coder setup --check` in `claude.bat` and `claude.sh`;
- `FORCE_AUTOUPDATE_PLUGINS=1` in `claude.bat` and `claude.sh`, a change from mcp-coder's launchers: plugin auto-update stays on while `DISABLE_AUTOUPDATER` is set;
- the `mcp-coder` reference project in `.mcp*.json`;
- `.mcp-file-access` (read-only `.vscodeclaude_status.txt`);
- the `.gitignore` entries `/.mcp-coder/*` and `.vscodeclaude_*`;
- `pr_info/`, with its entries in `.markdownlint-cli2.jsonc` and `.prettierignore` and CI's `check-forbidden-folders` job.

## Agents under a gated config

- Privileged agents (`commit-pusher`, `issue-updater`, `issue-approver`): their frontmatter hook's allow holds only while no mode-gate ask or deny rule matches `git_commit`, `git_push`, `github_issue_edit` or `github_issue_set_status`; see "Subagents" in `docs/design/subagents-headless.md`.
- Bash-using agents (`code-engineer`, `issue-analyst`, `plan-engineer`, `commit-pusher`): a subagent's Bash call is denied unless an active mode-gate allow rule matches; a hook allow does not help. Their scripts, from the `agent-bash-guard.mjs` lines in their frontmatter: `format`, `format:check`, `typecheck`, `lint`, `lint:fast`, `arch`, `deadcode`, `docs:lint`, `check:manifests`, `check:catch`, `check:pins`, `check:docs`, `plugin:validate`, `plugin:test`, `test`, `test:coverage` and `check`, plus `test -- tests/<name>.test.ts`. `format` is the only one that writes source files.
- When reviewing a generated config, keep these `Bash(npm run …)` rules in the baseline, not in a project profile. `tests/example-config.test.ts` checks them against `examples/config.json`.
- The example baseline has no `Bash(mcp-coder gh-tool checkout-issue-branch *)`, so `implement_direct` asks under a gated config.

## Refresh list

A refresh redeploys the skills, agents and knowledge base and overwrites local edits. Re-apply:

- the npm-script mapping in `.claude/CLAUDE.md` ("Skills, agents and knowledge base": format, ruff, pylint, mypy, pytest, vulture and import-linter to their `npm run` scripts);
- `python.md` dropped;
- in the four Bash-using agents, Bash plus the `scripts/agent-bash-guard.mjs` hook in place of upstream's `mcp-tools-py` tools;
- the behaviour-change rule in `.claude/knowledge_base/planning_principles.md` ("README.md or the guide that describes it");
- re-run the dependency grep over `.claude/skills` and `.claude/agents` with the pattern `mcp-coder|mcp_coder|vscodeclaude_status` and update this README.

Chores go to the chore list issue #40.
