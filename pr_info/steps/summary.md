# Summary: #52 Skills and agents — mcp-coder dependency list, reference_name, privileged agents

## Goal

Document what in `.claude/skills` and `.claude/agents` still needs mcp-coder, and settle how the privileged agents (`commit-pusher`, `issue-updater`, `issue-approver`) and the Bash-using agents (`code-engineer`, `issue-analyst`, `plan-engineer`, `commit-pusher`) work once the mod gates subagents. No runtime code changes and no skill or agent changes.

Item 2 of the issue (`--repo` to `reference_name`) is already done (#41); nothing to change.

## Architectural / design changes

- **No change to `plugin/`.** `policy.ts`, `gate.ts`, `assignment.ts`, `commands.ts` and `register.ts` stay as they are. The new tests pin behaviour that already exists.
- **Design decision recorded (`docs/design.md`, Subagents):** the privileged agents are kept (option (a)). Their frontmatter `PreToolUse` hook allows `git_commit`, `git_push`, `github_issue_edit` and `github_issue_set_status`. That allow holds only while no mod **ask or deny** rule matches those tools (decision step 4). This includes `*`, a server-wide `mcp__mcp-workspace` rule and asks inherited from the main session's active profiles. Allow rules are harmless. A deny-only profile that stops `commit-pusher` is intended.
- **Bash-using agents:** a subagent's Bash call is denied unless an active mod allow rule matches, and a hook allow does not help. So the agents' `npm run` scripts belong in the mod's **baseline**. A new drift test ties the agents' `agent-bash-guard.mjs` guard lines to `examples/config.json`'s baseline.
- **New doc `.claude/README.md`:** the one place listing the mcp-coder dependencies of the skills and agents, the repo setup carried for mcp-coder, the agents' baseline scripts, and the refresh list of local adaptations. Upstream ships no `.claude/README.md`, so a refresh does not overwrite it. `.claude/CLAUDE.md` links to it.

## Files

| File                           | Change                                                                               | Step |
| ------------------------------ | ------------------------------------------------------------------------------------ | ---- |
| `tests/gate-path.test.ts`      | modified: two rows for an unbound subagent's `git_commit`, built with `effectiveSet` | 1    |
| `docs/design.md`               | modified: decision (a) and its precondition in Subagents; Work plan lists #52        | 1    |
| `tests/example-config.test.ts` | modified: drift test for the agents' guard lines; stale comment removed              | 2    |
| `.claude/README.md`            | created: mcp-coder dependencies, repo setup, agents' scripts, refresh list           | 3    |
| `.claude/CLAUDE.md`            | modified: the "Skills, agents and knowledge base" paragraph links to the README      | 3    |
| `CHANGELOG.md`                 | modified: one `## Unreleased` line for the README and the privileged-agent decision  | 3    |

No folders are created except `pr_info/steps/` (this plan).

## Steps

1. Privileged agents: two `gate-path` rows, the design decision, and #52 in the Work plan.
2. Drift test: the agents' guard-line scripts are allowed by the example baseline.
3. `.claude/README.md` and the link from `.claude/CLAUDE.md`.

Each step is one commit: `npm run format`, then `npm run check`, then `git_commit` with explicit `paths`.

## Common rules for every step

- Use the `mcp__mcp-workspace__*` tools for files and git (see `.claude/CLAUDE.md`).
- Do not change anything under `plugin/`, `.claude/skills/`, `.claude/agents/` or `examples/`.
- If a precondition named in a step does not hold, write one line to `pr_info/.blocked.txt` and stop.
- If a guard of the mod asks or denies an edit, write one line to `pr_info/.blocked.txt` and stop.
- Commit messages: conventional format, no attribution footer.
