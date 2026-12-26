# Logging

The mod logs every permission decision it makes, and the life of each tool call around it. The log is always on, in native mode and without a user config too.

## Where the logs are

The logs are in `~/.claude/mode-gate/logs/`. There is one file per day (in UTC) and session:

```text
tool-calls-2026-12-25-<session>.jsonl
tool-calls-2026-12-25-<session>-2.jsonl   (past 1 MiB, then -3 and so on)
```

`/gate-status` names the current file. While writes fail, it shows `Log: failing (<reason>)` with the error of the last failed write; the next write that works clears it. `/gate-why` shows this session's last decisions.

The mod never deletes log files: delete old ones yourself.

## What they hold

Each line is one JSON object with `kind`, `time` (ISO 8601, UTC) and `session`.

A `check` line is one permission decision. It names:

- the tool, its call id and agent, and the subagent's type when its start was logged;
- the verdict, its source, the matched rule and profile, and the active profiles;
- Claude Code's own verdict (`claude`), the ceiling, the approver (`none` when nobody can be asked) and the prompt id;
- the permission mode (`permissionMode`) on main-session calls, also when the call is denied. A subagent can run under a mode of its own, so its calls leave it out; their `done` and `denied` lines carry it;
- what the call works on: a Bash command (cut at 1000 characters), a file path and whether it lies inside the project, a skill name, or an MCP tool's server and arguments (each cut at 200 characters);
- the last 5 skills that ran in its loop (the main session or one subagent): a `Skill` call once it finished, and a typed `/name` that expanded its skill. A refused ask, built-in commands such as `/compact` and the `/gate-*` commands are left out.

A verdict from the gate's own failure path (the gate failed, so the call is denied or asks) is not logged.

The other lines record the rest of a call's life and its context:

| `kind`      | Written when                                                                    |
| ----------- | ------------------------------------------------------------------------------- |
| `session`   | a session starts, `/gate-on` or `/gate-off` runs, or a settings file changes    |
| `prompted`  | Claude Code shows a permission prompt, with its suggestions                     |
| `denied`    | a call is refused                                                               |
| `done`      | a call ends, with `ok`, `interrupted` and its duration                          |
| `judge`     | the classifier or a hook judges a call                                          |
| `prompt`    | a prompt is sent: its id, source and permission mode                            |
| `command`   | a slash command runs, with its arguments                                        |
| `skill`     | a skill loads: its source, file and allowed tools                               |
| `agent`     | a subagent starts: its type, model, permission mode and profiles                |
| `tools`     | the session lists its tools                                                     |
| `described` | a tool is described: who provides it, its MCP server and whether it is deferred |
| `offered`   | a loop's model is offered a tool, or not                                        |

A `session` line describes the machine, Claude Code, the mod and its state, and the permission settings and enabled plugins of the five settings layers (user, project, local, flag, policy) in full; no other setting. Each new session id gets one before its first other line, so `/clear`, `/resume` and `/branch` each start their file with one.

## What is never logged

File contents, prompt text, skill text, tool descriptions, tool output and a failed call's error text are never logged; secrets are masked in their obvious forms only (see [SECURITY.md's known limits](../../SECURITY.md#known-limits)).

## Change the folder

Set `logDir` in the user config: an absolute path, or a path relative to the session root. A `logDir` inside a project belongs in its `.gitignore`.

```json
{ "logDir": "D:/logs/mode-gate" }
```

- A `logDir` that equals or contains the project root or the home folder, such as `.` or `..`, is ignored with a warning, and the default folder is used.
- Without a home folder (or with a `HOME` the repo's settings set) and no `logDir`, nothing is logged, and `/gate-status` says `Log: failing (no home folder)`.
- The user config's `machine` key names this machine in the log. `MODE_GATE_MACHINE` wins over it; without either, `COMPUTERNAME`, `HOSTNAME` or `/etc/hostname` is used.
- A project's `.mode-gate.json` cannot set `logDir` or `machine`.

The exact rules are in [the design's decision log](../design/logging.md#decision-log), and the log's security note in [SECURITY.md](../../SECURITY.md#known-limits).
