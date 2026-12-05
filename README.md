# claude-mode-gate

A Claude Code mod with switchable permission profiles: a baseline you set up and named profiles you switch on and off. Bash that no active rule allows asks. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** in development. The config loader, the commands below, the permission gate, the path guards and the subagent profile assignments work. See [docs/design.md](docs/design.md) for goals, decisions and open points.

Requires Claude Code 2.1.326 or newer.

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

- `/gate-status` shows the baseline, the active profiles and the config state. `/gate-status`:

```text
Baseline: 3 allow, 1 ask, 1 deny rules
Active profiles: git-write (Commit and push with git)
Config: /home/me/.config/mode-gate/config.json (loaded)
Warnings: none
```

- `/gate-check` validates the config without applying it, and exits 1 on an error in a headless run. An allow rule containing a shell metacharacter gets a warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings, because such a rule never matches.
- `/gate-why [n]` shows this session's last n verdicts (default 10) from the decision log, with the rule and profile that decided them. An n that is not a positive integer prints a usage line and shows 10. A `-` marks an absent tool, rule or profile:

```text
Last 2 verdicts (this session):
2026-10-09T10:15:00.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main
2026-10-09T10:15:07.000Z allow Bash source=rule rule=Bash(git commit -m *) profile=git-write agent=main
```

- `/gate-explain [--agent <id>] <tool> <input>` dry runs one call and shows what the gate would decide and why: verdict, source, rule, profile, message, the rule chain and notes. For Bash the input is the command as typed; for any other tool a JSON object. It runs the same guards and decision path as the live hooks, assuming Claude Code allows the call; the notes say what that assumption and the result leave open. It writes nothing: no log entry, toast or assignment. `/gate-explain Bash npm install`:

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

`--agent <id>` explains the call as made by a subagent with no assigned profiles, so the result is an approximation: a real assignment could allow the call. `/gate-explain --agent a1 Bash git status`:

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

- `/gate-setup [write|add] [name]` builds a config from your Claude Code permission rules. Alone it previews; `write` and `add` change the file. See [Setup](#setup).

## Setup

`/gate-setup` reads your Claude Code allow and ask rules from each settings source and builds a mode-gate config from them. It shows what it built and every rule it left out, with the reason.

- `/gate-setup` alone is a preview and writes nothing. With a config present it shows only what `add` would change.
- `/gate-setup write [name]` creates the user config file. It refuses when one exists.
- `/gate-setup add [name]` merges this repo's profile and the new asks into an existing file. A profile of that name that exists is skipped, and the asks are still added. So numbered clones of one repo (`my-repo_1` … `my-repo_5`) share one profile: run `/gate-setup add my-repo` in each, then `/gate-on my-repo`.
- `write` and `add` run only from the prompt, print exactly what they wrote and load the new config at once: the band redraws and the mod gates from the next tool call.
- `add` rewrites the file as JSON with two-space indentation: its own formatting (indentation, CRLF, BOM) is not kept, and duplicate keys collapse to the last one.

Where the rules go:

- `user` and `policy` allows go into the baseline.
- `project` and `local` allows go into a profile for this repo, named after its folder unless you give a name. Most "don't ask again" allows are saved in local settings, so they land here.
- Asks the mod can express, from every source, go into the baseline. They become the mod's own asks, so in headless and SDK runs they are denies, where Claude Code's ask used to reach the host.
- Rules the mod cannot express, deny rules and `flag` (`--settings`) rules are not imported. An allow that an inexpressible ask narrows is left out.

Ask gaps that remain: Claude Code asks added after setup and `flag` asks are not imported, so a mod allow can override them. Plugin-supplied permission rules are not imported. Another mod can rewrite what `settings.read` returns; the preview and the written output are the defence.

A repo profile still needs switching on. In a headless run (mcp-coder, Jenkins) set `MODE_GATE_PROFILES=<profile>`, since nobody can type `/gate-on` there.

With `MODE_GATE_CONFIG` set, `write` cannot create the file: a `MODE_GATE_CONFIG` that names a missing file is a load error. Unset it, run `/gate-setup write` (it writes the default path), then move the file to the `MODE_GATE_CONFIG` path.

## Band

A line above the prompt shows the rule sets in force, so a forgotten profile stays visible:

- `mode-gate: baseline + git-write, issues` with profiles active, in switch-on order.
- `mode-gate: baseline` with no profile active.
- `mode-gate: baseline (config invalid)` when the config has an error.
- `mode-gate: not set up — run /gate-setup` without a user config.
- `mode-gate: config not loaded yet` after `/clear`, until a command or tool call loads the config.

While the Claude Code version check has not passed, the line ends with ` (version check failed)`. The band gives way to a survey.

## Decision log

The mod writes one JSON line per verdict to `logs/mode-gate.log.jsonl` (or the folder `logDir` names). The log is a window of the last 1000 verdicts, not a full history. Every verdict is logged, Claude Code's denies and calls without a tool-call id included, with the time, verdict, source, matched rule and profile, agent, tool and session; no arguments are recorded. Nothing is logged while the mod is not set up. Add the log folder to your `.gitignore`.

- Each verdict costs an exists check, a read of up to about 1000 lines and a full rewrite. Writes within a session are serialised.
- Entries can be lost when two sessions share the folder, or briefly during a hot reload.
- A malformed line is kept until it ages out.
- A rejected read, including a file over 4 MiB, fails the write and keeps the file as it is.
- A UNC `logDir` (`\\server\share\...`) fails.
- Waiting for queued log writes can push the permission check over Claude Code's hook budget; the call then fails closed.
- While writes fail, `/gate-status` shows `log: failing`. The next successful write clears it.
- A verdict from the gate's own failure path (the gate failed, call denied or asking) is not logged.

## What the gate does with each call

- Bash asks unless an active rule allows the call. Deny and ask rules win over allow rules, and the mod never overrides a deny from Claude Code.
- Where nobody can answer an ask (a headless run), the mod's own asks become denies. The message names the profiles that would allow the call, since nobody can run `/gate-on` there.
- A subagent's Bash call needs an allow rule. An unbound subagent gets only the deny and ask rules of the active profiles, so it needs a baseline allow rule; a bound subagent also gets the allow rules of its assigned profiles.
- The mod's Bash asks and a subagent's refused Bash call end with a redirect hint, for example `Bash runs only the commands an allow rule holds. use Glob to find files` for `ls`. Built-in hints cover `cat`, `head`, `tail`, `grep`, `rg`, `find`, `ls` and the read-only git commands; `redirectHints` (below) overrides them.
- A subagent's refused Bash call then ends with a profile hint: the profiles its parent could assign, the profiles only the main session can switch on (`/gate-on <names>` there), or `stop and report this step to your parent` when no profile would help. A headless subagent's converted ask carries the same hint instead of the profile list.
- A parent assigns profiles to a subagent with the first line of its Agent prompt, `mode-gate-profiles: a, b`. The Agent call is denied when the marker names a profile the caller does not hold, a non-delegable one or an unknown one.
- The assignment applies to the spawned subagent by its agent id. A subagent's effective rules are the baseline, its assigned profiles, and the main session's deny and ask lists.
- Until the Claude Code version check at session start passes, the mod's allow rules are off. Its deny and ask rules still apply.
- An organisation ceiling of `deny` denies the call, also when the mod is not set up.
- Without a user config (not set up) the mod adds no rules, and Claude Code decides.
- When the gate itself fails, it denies the call, or asks where someone can answer.

## Path guards

The guards check the paths that `Edit`, `Write` and the mcp-workspace write tools name, also through symlinks and for files not there yet.

- Denied: the mod's config and log files, `settings*.json` in any `.claude` folder, `~/.claude/plugins/**` and the shell profiles.
- Ask: files that the allowed `npm run` scripts, git and Claude Code run or load, such as `package.json`, `scripts/**`, the tool configs, `.mcp*.json`, `.github/workflows/**`, `.git/**`, any `.npmrc`, the rest of `.claude/` and `~/.claude.json`.
- A spelling the guard cannot check asks "cannot verify". So does a path outside the project when there is no home folder; a `HOME` set by the repo's settings is ignored.
- In a headless run, such as mcp-coder's automation, these asks are denies.
- Not set up, a "cannot verify" ask is a deny; the other asks leave the call to Claude Code.

## Starting profiles

`MODE_GATE_PROFILES` (comma-separated, for example `MODE_GATE_PROFILES=git-write`) switches profiles on at the first session start of a process, including `claude --resume`. It does not apply again after a hot reload or `/clear`. An unknown name switches nothing on and shows as a warning in `/gate-status`. The mod ignores the variable when a project's `.claude/settings.json` or `.claude/settings.local.json` sets it.

## Redirect hints

`redirectHints` in the user config maps a Bash command prefix to a hint, for example `"cat": "use mcp__mcp-workspace__read_file"`. The hint names the tool to use instead when the mod asks or denies that command. A bad entry is a warning and is dropped; the key is ignored in a project's `.mode-gate.json`.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow and ask rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: Bash asks unless an active rule allows that call, and a denied call says which tool to use instead.

## What it can reach

**The mod's own footprint.** It reads the user config, a project `.mode-gate.json`, the decision log and Claude Code's settings (through `$.settings.read`), and calls `$.fs.stat` to resolve paths. It writes the log file, the user config only on `/gate-setup write` or `add`, and its session state in `$.state`. It reads the environment variables `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `XDG_CONFIG_HOME`, `HOME`, `USERPROFILE`, and `MCP_CODER_PROJECT_DIR` for the guard context. It registers no tools of its own and makes no network calls.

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

## What it allows

A Claude Code deny passes through unchanged. Then deny beats ask beats allow across the active rule sets; within a class, guards come before rules.

Only Bash is downgraded to ask. A non-Bash tool that no rule or guard matches keeps Claude Code's own verdict (allow stays allow). In a headless run only the mod's own asks become denies.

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

A command containing one never matches an allow rule, so it asks. A subagent's unmatched Bash call is denied, and a headless run turns the ask into a deny. For example, `git commit -m "a;b"` asks. Deny and ask rules match by a boundary-checked substring, so they fire with metacharacters present. The backslash is not a metacharacter.

**Version check.** Until it passes, the mod's allow rules are off; its denies and asks and Claude Code's verdict still apply. An organisation `deny` ceiling denies, also when the mod is not set up. When the gate itself fails, it denies, or asks where someone can answer.

**Git** (built-in `git-write`). Only the exact `git push` is allowed. Every other push asks, force forms (`--force-with-lease` included) and `git push -u origin HEAD` among them. An approved force push can overwrite remote history. The first push of a new branch needs `git config push.autoSetupRemote true`. `git commit -F <path>` and the heredoc form ask. A commit message with a metacharacter asks: use the `git_commit` tool for conventional `type(scope): description` messages (parentheses are metacharacters, so Bash `git commit -m "feat(x): y"` asks), and one-line messages without metacharacters for Bash.

**Staging.** `.claude/CLAUDE.md`'s rule "`git_commit`: always pass `paths`, never `all=True`" is advice, not enforcement: `git-write` allows `git add *`, and the example's `git_commit` allows `all=True`.
