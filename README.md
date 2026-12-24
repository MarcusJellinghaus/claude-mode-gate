# claude-mode-gate

A Claude Code mod with switchable permission profiles. It starts from Claude Code's own permissions ([native mode](#native-mode), the default without a user config) or from a baseline you set up, in which Bash that no active rule allows asks. Named profiles you switch on and off add allows, asks and denies. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** version 0, pre-release. The features of Drafts 01 to 15 are implemented: the config loader, the commands below, the permission gate, the path guards and the subagent profile assignments. See [docs/design.md](docs/design.md) for goals, decisions and open points.

Requires Claude Code 2.1.334 or newer.

The mod is built for Claude Code's default permission modes. Auto and bypass mode are out of scope.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow and ask rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: with a baseline, Bash asks unless an active rule allows that call, and a denied call says which tool to use instead. Native mode keeps Claude Code's own Bash verdict.

## Install

Add the marketplace from `MarcusJellinghaus/claude-mode-gate`, then install `mode-gate` from it:

1. `/plugin marketplace add MarcusJellinghaus/claude-mode-gate`
2. `/plugin install mode-gate@claude-mode-gate`

Then run `/gate-setup` (see [Setup](#setup)).

## Setup

Until you set it up, the mod runs in [native mode](#native-mode): Claude Code's own permissions decide, and the mod adds its path guards and the profiles you switch on. The band says `mode-gate: native`, `/gate-status` and `/gate-check` say `no file, native mode`. The [log](#decision-log) is on from the start.

`/gate-setup` reads your Claude Code allow and ask rules from each settings source and builds a mode-gate config from them. It shows what it built and every rule it left out, with the reason.

- `/gate-setup` alone is a preview and writes nothing. With a config present it shows only what `add` would change.
- `/gate-setup write [name]` creates the user config file. It refuses when one exists.
- `/gate-setup add [name]` merges this repo's profile and the new asks into an existing file. A profile of that name that exists is skipped, and the asks are still added. So numbered clones of one repo (`my-repo_1` … `my-repo_5`) share one profile: run `/gate-setup add my-repo` in each, then `/gate-on my-repo`.
- `write` and `add` run only from the prompt, print exactly what they wrote and load the new config at once: the band redraws and the mod gates from the next tool call.
- `add` rewrites the file as JSON with two-space indentation: its own formatting (indentation, CRLF, BOM) is not kept, and duplicate keys collapse to the last one.
- Writing the file switches from native mode to baseline mode in every repo: Bash that no baseline or active-profile rule allows asks. The preview and `write` say so. The reload switches off the repo profiles `/gate-on` took from `.mode-gate.json` and takes them from every subagent assignment.
- A user file with `"base": "native"` has no baseline to merge into: the preview, `write` and `add` refuse and say how to switch (remove `"base": "native"`, then run `/gate-setup add`). `add` without a user file refuses with `No config yet (native mode): run /gate-setup write to create one.`

Where the rules go:

- `user` and `policy` allows go into the baseline.
- `project` and `local` allows go into a profile for this repo, named after its folder unless you give a name. Most "don't ask again" allows are saved in local settings, so they land here.
- Asks the mod can express, from every source, go into the baseline. They become the mod's own asks, so in headless and SDK runs they are denies, where Claude Code's ask used to reach the host.
- Rules the mod cannot express, deny rules and `flag` (`--settings`) rules are not imported. An allow that an inexpressible ask narrows is left out.

Ask gaps that remain: Claude Code asks added after setup and `flag` asks are not imported, so a mod allow can override them. Plugin-supplied permission rules are not imported. Another mod can rewrite what `settings.read` returns; the preview and the written output are the defence.

An allow rule containing a shell metacharacter never matches. `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings flag such a rule.

A repo profile still needs switching on. In a headless run (mcp-coder, Jenkins) set `MODE_GATE_PROFILES=<profile>`, since nobody can type `/gate-on` there; see [Headless runs and starting profiles](#headless-runs-and-starting-profiles).

With `MODE_GATE_CONFIG` set, `write` cannot create the file: a `MODE_GATE_CONFIG` that names a missing file is a load error. Unset it, run `/gate-setup write` (it writes the default path), then move the file to the `MODE_GATE_CONFIG` path.

[`examples/config.json`](examples/config.json), this repo's own config, is a further starting point.

## Native mode

The user config's `base` key picks where the mod starts from: `"mod"` (the default) is the mod's own `baseline`, `"native"` is Claude Code's own permissions (user, project and local settings, as Claude Code evaluates them). Any other value is a config error, and so is a `baseline` in a native config. No user file at all means native mode.

In native mode the mod skips:

- the Bash downgrade: a Bash call Claude Code allows stays allowed unless an active profile asks or denies it;
- the subagent Bash rule: a subagent's Bash call Claude Code allows stays allowed;
- the risky-file asks of the [path guards](#path-guards).

What still applies: Claude Code's deny, the protected-path denies, the "cannot verify" deny, the field asks, the `.mode-gate.json` ask, the active profiles' rules, the assignment check on Agent calls, the version check, an organisation `deny` ceiling and the headless rule (the mod's own asks are denies where nobody can answer). A profile allow never lifts a Claude Code ask that comes from a rule, setting, hook or plugin. An unknown Claude Code verdict asks as malformed input.

The [log](#decision-log) is on in native mode too, with or without a user file.

The built-in profiles work without a user file: `/gate-on git-write` switches one on, and `MODE_GATE_PROFILES=git-write` starts it (see [Headless runs and starting profiles](#headless-runs-and-starting-profiles)). A start profile is not a baseline: unbound subagents and engine forks get only its deny and ask lists, and `/gate-off all` switches it off.

In native mode `/gate-on <name>` also switches on a repo profile from the project's `.mode-gate.json`, read fresh from the session root; its `Available:` list marks them `(repo)`. The mod keeps a snapshot of the profile as it was then: a later edit of the file does not change it, and `/gate-on` again answers `Already active`. `/gate-off` drops the snapshot, so the next `/gate-on` takes the edited profile. When the user config fails to load, `/gate-on` refuses every name outside the stored and active profiles, with the load's first error. A broken `.mode-gate.json` does not fail the load: it only warns, its profiles are missing, and `/gate-on` answers `Unknown: <name>` followed by the file's warnings. `MODE_GATE_PROFILES` cannot start a repo profile. In mod mode repo profiles stay proposals.

In native mode a user or built-in profile wins over a repo profile of the same name in `.mode-gate.json`: the repo profile is ignored, with a warning in `/gate-check` and `/gate-status`, and `/gate-on <name>` switches on the user or built-in profile. `/gate-check` lists the other repo profiles as `Repo profiles (switch on with /gate-on): ...`; in mod mode it keeps `Proposals: ...` and warns about no clash.

## What it can reach

**The mod's own footprint.** It reads the user config, a project `.mode-gate.json`, its log folder and files, Claude Code's settings (through `$.settings.read`) and, for the log's session line, its own `plugin.json`, `/etc/hostname`, `/.dockerenv` and `/run/.containerenv`; it calls `$.fs.stat` to resolve paths. It writes the log files, the user config only on `/gate-setup write` or `add`, and its session state in `$.state`. It reads the environment variables `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `XDG_CONFIG_HOME`, `HOME`, `USERPROFILE`, `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`, and `MCP_CODER_PROJECT_DIR` for the guard context. It registers no tools of its own and makes no network calls.

**The built-in `git-write` profile** allows `Bash(git add *)`, `Bash(git commit -m *)`, `Bash(git checkout -b *)` and the exact `Bash(git push)`. What they reach is under What it allows, git.

**`examples/config.json`** is an example, not something the mod ships. Its baseline allows:

- the mcp-workspace read tools, `github_issue_view` among them (its `body_file` writes a file, which the path guard covers);
- all six mcp-workspace write tools: `edit_file`, `save_file`, `append_file`, `move_file`, `delete_this_file` and `delete_directory`. The server confines them to the project folder. Git restores tracked files, but deleting an untracked file cannot be undone;
- the `npm run` scripts listed below;
- Skill and Agent;
- WebFetch and WebSearch, which can leak data and carry injected instructions.

The scripts, in config order:

<!-- readme-scripts -->

- `npm run check`
- `npm run typecheck`
- `npm run types:lay`
- `npm run lint:fast`
- `npm run lint`
- `npm run format`
- `npm run format:check`
- `npm run test`
- `npm run test:coverage`
- `npm run arch`
- `npm run deadcode`
- `npm run docs:lint`
- `npm run check:manifests`
- `npm run check:catch`
- `npm run check:pins`
- `npm run check:docs`
- `npm run plugin:validate`
- `npm run plugin:test`
- `npm run audit`
- `npm run test -- *`

<!-- /readme-scripts -->

The arguments of `npm run test -- *` are not restricted.

The example's `issues` profile allows the mcp-workspace GitHub writes plus `github_label_list` and `github_subissue_list`. It hardcodes the server name `mcp-workspace`, so users of another server write their own. Its `git-write` replaces the built-in one and adds `git_branch`, `git_commit` and `git_push`.

**What stays unprotected.** The working tree, Bash commands an allow rule holds and the write routes the guards do not cover are open; see [Known limits](#known-limits).

## What it allows

A Claude Code deny passes through unchanged: the mod never overrides it. Then deny beats ask beats allow across the active rule sets; within a class, guards come before rules.

Bash asks unless an active rule allows the call, and only Bash is downgraded to ask. A non-Bash tool that no rule or guard matches keeps Claude Code's own verdict (allow stays allow). In [native mode](#native-mode), the default without a user config, there is no baseline and no Bash downgrade: Claude Code decides what no active profile matches.

Where nobody can answer an ask (a headless run), only the mod's own asks become denies. The message names the profiles that would allow the call, since nobody can run `/gate-on` there. See [Headless runs and starting profiles](#headless-runs-and-starting-profiles).

The mod's Bash asks and a subagent's refused Bash call end with a redirect hint, for example `Bash runs only the commands an allow rule holds. use Glob to find files` for `ls`. Built-in hints cover `cat`, `head`, `tail`, `grep`, `rg`, `find`, `ls` and the read-only git commands; `redirectHints` overrides them (see [Redirect hints](#redirect-hints)).

The mod's allow rules override asks from Claude Code's `permissions.ask` rules, which is why `/gate-setup` imports them. They never override a Claude Code deny or a protected ask: one carrying `setting`, `hook` or `plugin`. An ask with `setting` comes from an option's own check, such as `permissions.blockReadsOutsideWorkingDirectories`, not from a settings-file ask rule. Use a deny rule for a hard stop on a non-Bash tool.

`npm ci` and `npm install` ask. No rule allows them, because they run install scripts, and a Claude Code allow rule does not lift the Bash downgrade while the mod is active.

**Rule syntax** is a subset of Claude Code's: exact rules and a trailing ` *` prefix rule. A trailing `:*` means exactly ` *` (`Bash(git push:*)` is `Bash(git push *)`, a word boundary); a `:` anywhere else is literal. These are rule errors: a mid-string `*` (`Bash(git push * --force)`), a `*` glued to a word (`Bash(git*)`), leading whitespace, an empty argument and an exact argument with trailing whitespace. Globs in deny and ask rules are a later item.

**Bash matching.** These are the Bash metacharacters:

<!-- readme-metacharacters -->

| Character | Name                |
| --------- | ------------------- |
| `&`       | ampersand           |
| `;`       | semicolon           |
| `\|`      | pipe                |
| `$`       | dollar sign         |
| `(`       | opening parenthesis |
| `)`       | closing parenthesis |
| `` ` ``   | backtick            |
| `<`       | less-than sign      |
| `>`       | greater-than sign   |
| newline   | line break          |

<!-- /readme-metacharacters -->

A command containing one never matches an allow rule. In mod mode it then asks, a subagent's unmatched Bash call is denied, and a headless run turns the ask into a deny; for example, `git commit -m "a;b"` asks. In native mode Claude Code's verdict stands, and there is no subagent Bash deny. Deny and ask rules match by a boundary-checked substring, so they fire with metacharacters present. The backslash is not a metacharacter.

**Version check.** Until the Claude Code version check at session start passes, the mod's allow rules are off; its denies and asks and Claude Code's verdict still apply. An organisation `deny` ceiling denies, in native mode too. When the gate itself fails, it denies, or asks where someone can answer.

**Git** (built-in `git-write`). Only the exact `git push` is allowed. Every other push asks, force forms (`--force-with-lease` included) and `git push -u origin HEAD` among them. An approved force push can overwrite remote history. The first push of a new branch needs `git config push.autoSetupRemote true`. `git commit -F <path>` and the heredoc form ask. A commit message with a metacharacter asks: use the `git_commit` tool for conventional `type(scope): description` messages (parentheses are metacharacters, so Bash `git commit -m "feat(x): y"` asks), and one-line messages without metacharacters for Bash.

**Staging.** `.claude/CLAUDE.md`'s rule "`git_commit`: always pass `paths`, never `all=True`" is advice, not enforcement: `git-write` allows `git add *`, and the example's `git_commit` allows `all=True`.

## Commands

- `/gate-on <profile>...` switches profiles on, from the prompt only. `/gate-on git-write`:

```text
Switched on: git-write
git-write allows: Bash(git add *), Bash(git commit -m *), Bash(git checkout -b *), Bash(git push)
Active: git-write
```

- `/gate-off <profile>... | all` switches profiles off, from the prompt only. It also takes them from every subagent they were assigned to; `/gate-on` does not give them back. `/gate-off git-write`:

```text
Switched off: git-write
Active: none
```

- `/gate-status` shows the baseline, the active profiles, the config state and the log. In native mode the first line is `Base: native (Claude Code's own permissions; no baseline)` and the config state ends in `native mode`. The last line is `Log: on, <file>`, `Log: failing (<reason>), <file>` while writes fail, or `Log: failing (no home folder)` when there is no log folder. The file is this session's current log file; before its first line, or when it cannot be looked up, the folder shows instead. `/gate-status`:

```text
Baseline: 3 allow, 1 ask, 1 deny rules
Active profiles: git-write (Commit and push with git)
Config: /home/me/.config/mode-gate/config.json (loaded)
Warnings: none
Log: on, /home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl
```

- `/gate-check` validates the config without applying it, and exits 1 on an error in a headless run. An allow rule containing a shell metacharacter gets a warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings, because such a rule never matches.
- `/gate-why [n]` shows this session's last n verdicts (default 10) from its log files, with the rule and profile that decided them. An n that is not a positive integer prints a usage line and shows 10. Without a session id it says `Log: failing (no session id)`, without a log folder `Log: failing (no home folder)`. A `-` marks an absent tool, rule or profile:

```text
Last 2 verdicts (this session):
2026-10-09T10:15:00.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main
2026-10-09T10:15:07.000Z allow Bash source=rule rule=Bash(git commit -m *) profile=git-write agent=main
```

- `/gate-explain [--agent <id>] <tool> <input>` dry runs one call and shows what the gate would decide and why: verdict, source, rule, profile, message, the rule chain and notes. For Bash the input is the command as typed, spacing included: only the one space after the tool name is dropped. For any other tool the input is a JSON object. It runs the same guards and decision path as the live hooks, with a stand-in Claude Code verdict of `allow`; the notes say what that stand-in and the result leave open. It writes nothing: no log entry, toast or assignment. `/gate-explain Bash npm install`:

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

- `/gate-setup [write|add] [name]` builds a config from your Claude Code permission rules. Alone it previews; `write` and `add` change the file. See [Setup](#setup).

## Band

A line above the prompt shows the rule sets in force, so a forgotten profile stays visible:

- `mode-gate: baseline + git-write, issues` with profiles active, in switch-on order.
- `mode-gate: baseline` with no profile active.
- `mode-gate: baseline (config invalid)` when the config has an error.
- `mode-gate: native` or `mode-gate: native + git-write` in [native mode](#native-mode), with or without a user config.
- `mode-gate: config not loaded yet` after `/clear`, until a command or tool call loads the config.

While the Claude Code version check has not passed, the line ends with ` (version check failed)`. The band gives way to a survey.

## Decision log

The log is always on, in native mode and without a user config too. The mod writes one JSON line per permission decision (`kind: "check"`) to this session's file of the day in its log folder: `tool-calls-YYYY-MM-DD-<session>.jsonl` (the day in UTC), continued in `tool-calls-YYYY-MM-DD-<session>-2.jsonl` and so on past 1 MiB. Every line has `kind`, `time` (ISO 8601, UTC) and `session`. A `check` line adds the tool, its call id and agent, the verdict, source, matched rule and profile, the active profiles, Claude Code's own verdict fields (`claude`), the ceiling, the approver (`none` when nobody can be asked), the prompt id and what the call works on: a Bash command (cut at 1000 characters), a file path and whether it lies inside the project, a skill name, or an MCP tool's server and arguments (each cut at 200 characters). It also names the last 5 skills that ran in its loop (the main session or one subagent): a `Skill` call once it finished, and a typed `/name` that expanded its skill; a refused ask, built-in commands such as `/compact` and `/gate-*` commands are left out. It also names the subagent's type when its start was logged.

Around the decisions the log records the rest of a call's life and its context, one line each:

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

A `session` line holds the machine name, the platform and OS, whether it runs in a container or interactively, the Claude Code, mod and model versions, the plugin folder, the working folder, the project root and repo, the mod's mode, config file and profiles, and the permission settings and enabled plugins of the five settings layers (user, project, local, flag, policy) in full; no other setting. A new session id gets one by itself before its first other line, so `/clear`, `/resume` and `/branch` each start their file with one.

- Never logged: file contents (`Write` content, `Edit` strings), prompt text, skill text, tool descriptions, tool output and a failed call's error text.
- Every string is masked before it is written: `Authorization` values, `*_TOKEN=`, `*_KEY=`, `*SECRET*=` and `*PASSWORD*=` values, credentials in URLs, and the whole value under a key named like a secret. Masking catches the obvious forms, not every secret.
- The mod never deletes log files: delete old ones yourself.
- The log folder is `~/.claude/mode-gate/logs/` under the home folder. The user config's `logDir` names another one: an absolute path, or a path relative to the session root. A `logDir` inside a project belongs in its `.gitignore`.
- A `logDir` that equals or contains the project root or the home folder, such as `.` or `..`, is ignored with a warning, and the default folder is used. A link to such a folder is not caught.
- Without a home folder (or with a `HOME` the repo's settings set) and no `logDir`, nothing is logged, and `/gate-status` says `Log: failing (no home folder)`.
- The user config's `machine` key names this machine in the log. `MODE_GATE_MACHINE` wins over it; without either, `COMPUTERNAME`, `HOSTNAME` or `/etc/hostname` is used. A project's `.mode-gate.json` cannot set `logDir` or `machine`.
- Older versions wrote `mode-gate.log.jsonl` in the same folder. The mod no longer writes it and leaves it in place.

- No hook waits for the log: lines are queued and written after the call goes on, in order, all lines of one round with one read and rewrite per file. `/gate-why` and `/gate-status` wait for the queue, so they show the verdict just made.
- Lines can be lost when two sessions write the same file, during a hot reload, when the config cannot be loaded, or when a write fails (that round's lines).
- A line without a clock or a session id is skipped, and `/gate-status` shows `Log: failing (no clock)` or `Log: failing (no session id)`.
- A rejected read, including a file over 4 MiB, fails the write and keeps the file as it is.
- A UNC `logDir` (`\\server\share\...`) fails.
- While writes fail, `/gate-status` shows `Log: failing (<reason>)` with the error of the last failed write. The next successful write clears it.
- A verdict from the gate's own failure path (the gate failed, call denied or asking) is not logged.

## Path guards

The guards check the paths that native `Edit` and `Write`, the mcp-workspace write tools (`edit_file`, `save_file`, `append_file`, both fields of `move_file`, `delete_this_file`, `delete_directory`) and `github_issue_view` with a `body_file` name, also through symlinks and for files not there yet.

- Denied: the mod's config file and its whole log folder, `settings*.json` in any `.claude` folder, `~/.claude/plugins/**` and the shell profiles.
- Ask: files that the allowed `npm run` scripts, git and Claude Code run or load, such as `package.json`, `scripts/**`, the tool configs, `.mcp*.json`, `.github/workflows/**`, `.git/**`, any `.npmrc`, the rest of `.claude/` and `~/.claude.json`. The project's `.mode-gate.json` asks too: it holds the repo's mode-gate profiles.
- A spelling the guard cannot check asks "cannot verify". So does a path outside the project when there is no home folder; a `HOME` set by the repo's settings is ignored.
- In a headless run, such as mcp-coder's automation, these asks are denies.
- In native mode a "cannot verify" ask is a deny, and the risky-file asks leave the call to Claude Code; the field asks and the `.mode-gate.json` ask still ask.

These lists are a summary: the ask tier is not limited to `.npmrc`, `.github/workflows/**` and `.git/**`. The full tiers are in [docs/design/protected-paths.md](docs/design/protected-paths.md#protected-paths) and in [SECURITY.md](SECURITY.md). No profile unlocks a protected path for these tools.

## Subagents

- A parent assigns profiles to a subagent with the first line of its Agent prompt, `mode-gate-profiles: a, b`. An absent or empty marker assigns no profile: the subagent gets the baseline only, under the inherited deny and ask lists below.
- The Agent call is denied when the marker names a profile the caller does not hold, a non-delegable one or an unknown one.
- The assignment applies to the spawned subagent by its agent id. A subagent's effective rules are the baseline, its assigned profiles, and the main session's deny and ask lists: those lists apply to every subagent.
- Any call with an agent id is a subagent call. Engine forks (compaction, memory) and teammates carry one, which is documented, not observed (assumption row 21 in [docs/design/assumptions.md](docs/design/assumptions.md#assumptions)).
- A subagent's Bash call needs an active allow rule. An unbound subagent gets only the deny and ask rules of the active profiles, so it needs a baseline allow rule; a bound subagent also gets the allow rules of its assigned profiles. A hook's allow does not help, so the `npm run` scripts that Bash-using agents run belong in the baseline, not in a project profile.
- A subagent's refused Bash call then ends with a profile hint: the profiles its parent could assign, the profiles only the main session can switch on (`/gate-on <names>` there), or `stop and report this step to your parent` when no profile would help. A headless subagent's converted ask carries the same hint instead of the profile list.
- `/gate-off` takes a profile from every subagent it was assigned to; `/gate-on` does not give the delegated copies back.

Agents that rely on a frontmatter `PreToolUse` allow, such as this repo's privileged agents for `git_commit`, `git_push`, `github_issue_edit` and `github_issue_set_status`, work only while no mod ask or deny rule matches their tools: no `*` rule, no server-wide `mcp__mcp-workspace` rule and no ask inherited from the main session's active profiles. Allow rules are harmless. A deny-only profile that stops them is intended. This repo's own dependency on mcp-coder is described in [.claude/README.md](.claude/README.md).

## Headless runs and starting profiles

A call is headless when its `tool.check` event has no `approver`: `-p` runs, SDK hosts without a permission callback, background subagents, `$.tool.check` queries and MCP calls that go straight to their server. There the mod's own asks become denies naming the profiles that would help. Claude Code's own asks stay asks, and SDK hosts that answer asks through a callback keep their prompts. `isInteractive` is read only for the commands.

`MODE_GATE_PROFILES` (comma-separated, for example `MODE_GATE_PROFILES=git-write`) switches profiles on at the first session start of a process, including `claude --resume`. It does not apply again after a hot reload. After `/clear` it applies again in native mode, from the first config load after the reset; in mod mode it does not. An unknown name switches nothing on and shows as a warning in `/gate-status`. Without a user file it takes the built-in names; a repo profile's name counts as unknown. The mod ignores the variable when a project's `.claude/settings.json` or `.claude/settings.local.json` sets it.

A repo's project or local settings `env` is not trusted for any of `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`, `MODE_GATE_MACHINE`, `COMPUTERNAME` and `HOSTNAME`. Set them in the shell or in your user settings.

```sh
MODE_GATE_PROFILES=git-write claude -p "commit the staged changes"
```

This example is not checked by a test; run it by hand to try it.

## Redirect hints

`redirectHints` in the user config maps a Bash command prefix to a hint, for example `"cat": "use mcp__mcp-workspace__read_file"`. The hint names the tool to use instead when the mod asks or denies that command. A bad entry is a warning and is dropped; the key is ignored in a project's `.mode-gate.json`.

## Known limits

- **Sandbox.** An allow rule also covers a Bash call with `dangerouslyDisableSandbox`, as in Claude Code.
- **Bash deny and ask rules** are boundary-checked substring matches, so wrapped or re-spelled forms (`bash -c "git push"`, `/usr/bin/git push`, `git -C . push`) miss them. In mod mode they fall back to an ask (a deny in subagents and headless runs); in native mode, the default without a user file, they fall back to Claude Code's verdict, which can be allow. A Bash deny rule is not a hard block.
- **Other write routes** are not guarded: PowerShell (a documented gap), NotebookEdit, other servers' file tools, hard links, a relocated Documents folder, and `CLAUDE_CONFIG_DIR` or `CLAUDE_CODE_PLUGIN_CACHE_DIR` moving files out of the protected locations.
- **Path spellings.** Symbolic links are resolved best effort, 8.3 short names are expanded and case aliases are normalised; hard links and volume spellings are not.
- **An allowed Bash command is not path-guarded**: an allowed `git add *` is not checked for the file it names. "No profile unlocks a protected path" holds for the covered tools only, and in native mode a Bash command that Claude Code allows can still write the mod's config.
- **Relative paths** of a tool rooted outside the project folders the guard knows (session root, working folder, `MCP_CODER_PROJECT_DIR`) are checked against the wrong folder.
- **Directory containment** checks the fixed protected entries only: a nested `.claude` or `.npmrc` inside a deleted or moved folder is not found.
- **The working tree is unprotected**: `plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/` and the root `.claude-plugin/` can be edited, and the arguments of `npm run test -- *` are not restricted.
- **Auto-memory** writes ask only through the covered tools.
- **Subagents.** The subagent deny is Bash-only: an unmatched non-Bash call keeps Claude Code's verdict, which is allow in a `bypassPermissions` agent. The permission mode is invisible to the tool hooks.
- **`tool.call`** is registered for Bash only, and costs Bash its background move, live output and Code Mode wait.
- **Git.** `--amend`, `--no-verify`, `git add -f`, `git checkout -b x -f`, `--pathspec-from-file=` and `-e` pass after an allowed prefix, and the example's `git_commit` allows `all=True`. With `--pathspec-from-file=<path>`, git prints the named file's content into Claude's context (reasoned from git's behaviour, not run).
- **`issues`** cannot restrict arguments: `reference_name` (a write to another repository) and `state: closed` pass.
- **Claude Code asks** from a tool's own check stay overridable by a mod allow, and the `/gate-setup` ask gaps remain (see [Setup](#setup)).
- **`/gate-explain`** decides with a stand-in `allow` for Claude Code; `--agent` and headless-converted results are approximations.
- **Other plugins** can read `$.state` and rewrite `gate` or a command's `args`.
- **`/clear` reset.** A reset that throws or overruns the `session.end` bound leaves profiles active after `/clear`.
- **A refused `claude -p "/gate-on x"`** exits 0, so a script cannot see the refusal.
- **`session.start` `.catch`.** If its own write fails, `headless` reads as false, so an `sdk` `/gate-on` under `claude -p` would be accepted.
- **Cached config parts.** `logDir` and the proposals stay cached after the session root changes, until the next reset.
- **Permission modes.** The mod is built for the default permission modes; auto and bypass mode are out of scope.
- **The log holds arguments and rules**, masked for the obvious secret forms only (see [Decision log](#decision-log)); the mod never deletes it.
- **Conditional limitations** (from the assumptions in [docs/design/assumptions.md](docs/design/assumptions.md#assumptions)):
  - The subagent Bash deny relies on the agent id on both tool events (row 2), and `bypassPermissions` agents are gated like any other for the calls a rule set or guard matches (row 11); an unmatched non-Bash call keeps Claude Code's verdict, which is allow there (see Subagents above).
  - Assignment binding uses `agent.spawn`; its order is observed, not guaranteed, and a lost race costs a denial, never wider access (row 10).
  - A module that fails to load leaves everything ungated; `claude plugin validate` in CI catches parse errors and `import()` (row 18).
  - The installed copy is protected only under `~/.claude/plugins/**`, which moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`; this is documented, not observed. A mod loaded with `--plugin-dir` loads in place, so its copy is not protected (row 9).
  - `/clear` and resume were not run interactively (row 20).
  - The environment values on macOS and Linux were not checked (row 22).
  - A file-tool server rooted elsewhere is a known gap (row 26).
  - A subagent's log entries may carry its own session id, so `/gate-why` in the main session would not show them (row 28).

Details: [SECURITY.md](SECURITY.md#known-limits).
