# Commands

The mod adds seven `/gate-*` commands. `/gate-on`, `/gate-off`, `/gate-setup write` and `/gate-setup add` change something and run from the prompt only; the others only show.

## /gate-on

`/gate-on <profile>...` switches profiles on. `/gate-on git-write`:

```text
Switched on: git-write
git-write allows: Bash(git add *), Bash(git commit -m *), Bash(git checkout -b *), Bash(git push)
Active: git-write
```

## /gate-off

`/gate-off <profile>... | all` switches profiles off. It also takes them from every subagent they were assigned to; `/gate-on` does not give them back. `/gate-off git-write`:

```text
Switched off: git-write
Active: none
```

## /gate-status

`/gate-status` shows the baseline, the active profiles, the config state and the log. `/gate-status`:

```text
Baseline: 3 allow, 1 ask, 1 deny rules
Active profiles: git-write (Commit and push with git)
Config: /home/me/.config/mode-gate/config.json (loaded)
Warnings: none
Log: on, /home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl
```

- In [native mode](configuration.md#native-and-baseline-mode) the first line is `Base: native (Claude Code's own permissions; no baseline)` and the config state ends in `native mode`.
- The last line is `Log: on, <file>`, `Log: failing (<reason>), <file>` while writes fail, or `Log: failing (no home folder)` when there is no log folder.
- The file is this session's current log file. Before its first line, or when it cannot be looked up, the folder shows instead.

## /gate-check

`/gate-check` validates the config without applying it, and exits 1 on an error in a headless run. An allow rule containing a shell metacharacter gets a warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings, because such a rule never matches.

## /gate-why

`/gate-why [n]` shows this session's last n verdicts (default 10) from its [log files](logging.md), with the rule and profile that decided them. A `-` marks an absent tool, rule or profile:

```text
Last 2 verdicts (this session):
2026-10-09T10:15:00.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main
2026-10-09T10:15:07.000Z allow Bash source=rule rule=Bash(git commit -m *) profile=git-write agent=main
```

- An n that is not a positive integer prints a usage line and shows 10.
- Without a session id it says `Log: failing (no session id)`, without a log folder `Log: failing (no home folder)`.

## /gate-explain

`/gate-explain [--agent <id>] <tool> <input>` dry runs one call and shows what the gate would decide and why: verdict, source, rule, profile, message, the rule chain and notes.

- For Bash the input is the command as typed, spacing included: only the one space after the tool name is dropped. For any other tool the input is a JSON object.
- It runs the same guards and decision path as the live hooks, with a stand-in Claude Code verdict of `allow`; the notes say what that stand-in and the result leave open.
- It writes nothing: no log entry, toast or assignment.

`/gate-explain Bash npm install`:

```text
verdict: ask
source: bash-downgrade
rule: -
profile: -
message: mode-gate: no active rule allows this Bash command. Bash runs only the commands an allow rule holds. use a typed tool instead of Bash
chain: -
notes:
  - unless Claude Code denies
  - an organisation's managed settings may still ask or deny
```

`/gate-explain mcp__mcp-workspace__edit_file {"file_path": ".claude/settings.json"}`:

```text
verdict: deny
source: guard
rule: -
profile: -
message: mode-gate: .claude/settings*.json is protected: Claude Code settings can run hooks
chain:
  2 deny .claude/settings*.json is protected: Claude Code settings can run hooks
notes: -
```

`--agent <id>` explains the call as made by a subagent with no assigned profiles, so the result is an approximation: a real assignment could allow the call. A deny that a headless run converted from the mod's ask is an approximation too. `/gate-explain --agent a1 Bash git status`:

```text
verdict: deny
source: subagent-bash
rule: -
profile: -
message: mode-gate: Bash runs only the commands an allow rule holds. use a read-only git tool if one is available. stop and report this step to your parent
chain: -
notes:
  - approximation: explained as an unbound subagent; a real assignment could allow this call
```

The notes come in a fixed order:

1. The approximation: `approximation: explained as an unbound subagent; a real assignment could allow this call` for `--agent`, else `approximation: a headless run turned the mod's ask into this deny` for a headless-converted result.
2. The source notes. A result from an active allow rule: `unless Claude Code denies, or asks from a setting, hook or plugin` (in native mode `unless Claude Code denies, or asks from a rule, setting, hook or plugin`). A result from the stand-in verdict (source `claude-code`): `unless Claude Code denies or asks`, then `Claude Code's own verdict was assumed to be allow`. Any other non-deny result: `unless Claude Code denies`. A ceiling result: `the organisation's ceiling decided this call; explain passes no ceiling`. A version result: `unless Claude Code denies` when it is not a deny, then the version note.
3. The version note while the version check has not passed: `the Claude Code version check did not pass: the mod's allow rules are off`.
4. On every non-deny result: `an organisation's managed settings may still ask or deny`.
5. While the config is invalid: `config invalid: /gate-check shows the errors`.
6. In native mode: `native: Claude Code's own permissions are the base; the mod adds the path guards and the active profiles`.

## /gate-setup

`/gate-setup [write|add] [name]` builds a config from your Claude Code permission rules. Alone it previews; `write` and `add` change the file. See [Setup](configuration.md#setup).

## Band

A line above the prompt shows the rule sets in force, so a forgotten profile stays visible:

- `mode-gate: baseline + git-write, issues` with profiles active, in switch-on order.
- `mode-gate: baseline` with no profile active.
- `mode-gate: baseline (config invalid)` when the config has an error.
- `mode-gate: native` or `mode-gate: native + git-write` in [native mode](configuration.md#native-and-baseline-mode), with or without a user config.
- `mode-gate: config not loaded yet` after `/clear`, until a command or tool call loads the config.

While the Claude Code version check has not passed, the line ends with ` (version check failed)`. The band gives way to a survey. The exact rules are in [the design's decision log](../design/logging.md#decision-log).

The exact command rules are in [the design's commands](../design/commands.md).
