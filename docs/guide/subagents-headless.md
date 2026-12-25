# Subagents and headless runs

How subagents get their rules, how to start profiles without typing `/gate-on`, and what changes where nobody can answer a prompt.

## Subagent profiles

A parent assigns profiles to a subagent with the first line of its Agent prompt:

```text
mode-gate-profiles: git-write, issues
Commit the staged changes and open an issue for the failing test.
```

- A subagent gets the baseline, its assigned profiles, and the main session's deny and ask lists: those lists apply to every subagent. An absent or empty marker assigns no profile, so the subagent gets the baseline only, under those lists.
- The Agent call is denied when the marker names a profile the caller does not hold, a non-delegable one or an unknown one.
- The assignment applies to the spawned subagent by its agent id. Any call with an agent id is a subagent call. Engine forks (compaction, memory) and teammates carry one, which is documented, not observed (assumption row 21 in [the assumptions](../design/assumptions.md#assumptions)).
- A subagent's Bash call needs an active allow rule. An unbound subagent gets only the deny and ask rules of the active profiles, so it needs a baseline allow rule; a bound subagent also gets the allow rules of its assigned profiles. A hook's allow does not help, so the `npm run` scripts that Bash-using agents run belong in the baseline, not in a project profile.
- A start profile from `MODE_GATE_PROFILES` is not a baseline: unbound subagents and engine forks get only its deny and ask lists, and `/gate-off all` switches it off.
- A subagent's refused Bash call ends with a profile hint: the profiles its parent could assign, the profiles only the main session can switch on (`/gate-on <names>` there), or `stop and report this step to your parent` when no profile would help. A headless subagent's converted ask carries the same hint instead of the profile list.
- `/gate-off` takes a profile from every subagent it was assigned to; `/gate-on` does not give the delegated copies back.

**Privileged agents.** Agents that rely on a frontmatter `PreToolUse` allow, such as this repo's privileged agents for `git_commit`, `git_push`, `github_issue_edit` and `github_issue_set_status`, work only while no mod ask or deny rule matches their tools: no `*` rule, no server-wide `mcp__mcp-workspace` rule and no ask inherited from the main session's active profiles. Allow rules are harmless. A deny-only profile that stops them is intended. This repo's own dependency on mcp-coder is described in [.claude/README.md](../../.claude/README.md).

## `MODE_GATE_PROFILES`

`MODE_GATE_PROFILES` switches profiles on without `/gate-on`, comma-separated, for example `MODE_GATE_PROFILES=git-write,issues`. It applies:

- at the first session start of a process, including `claude --resume`, but not again after a hot reload;
- after `/clear` in native mode, from the first config load after the reset; in mod mode it does not apply again.

An unknown name switches nothing on and shows as a warning in `/gate-status`. Without a user file it takes the built-in names; a repo profile's name counts as unknown.

A repo's project or local settings `env` cannot set it: the mod ignores the variable there. Set it in the shell or in your user settings. [SECURITY.md's threat model](../../SECURITY.md#threat-model) lists every variable the mod does not take from a repo.

```sh
MODE_GATE_PROFILES=git-write claude -p "commit the staged changes"
```

This example is not checked by a test; run it by hand to try it.

## Headless and CI runs

A call is headless when nobody can answer a prompt: its `tool.check` event has no `approver`. That covers `-p` runs, SDK hosts without a permission callback, background subagents, `$.tool.check` queries and MCP calls that go straight to their server.

- The mod's own asks become denies. The message names the profiles that would allow the call, since nobody can run `/gate-on` there; start them with `MODE_GATE_PROFILES` instead.
- Claude Code's own asks stay asks, and SDK hosts that answer asks through a callback keep their prompts.
- `isInteractive` is read only for the commands.

The exact rules are in [the design](../design/subagents-headless.md).
