# Configuration

Where the mod's config lives, how native and baseline mode differ, how `/gate-setup` builds a config, and what the mod allows.

## Where the config lives

- **User config:** `~/.config/mode-gate/config.json`, or `$XDG_CONFIG_HOME/mode-gate/config.json` when `XDG_CONFIG_HOME` is set. `MODE_GATE_CONFIG` overrides the path; its rules are under [Setup](#setup).
- **Project file:** `.mode-gate.json` at the project root, in the same shape. Its profiles are repo profiles (see [Profiles](#profiles)).

A short user config:

```json
{
  "baseline": { "allow": ["Read", "Bash(npm run check)"], "ask": [], "deny": [] },
  "profiles": {
    "issues": {
      "description": "GitHub issue writes",
      "allow": ["mcp__mcp-workspace__github_issue_comment"]
    }
  }
}
```

[`examples/config.json`](../../examples/config.json), this repo's own config, is a fuller starting point.

## Native and baseline mode

The user config's `base` key picks where the mod starts from:

- `"mod"` (the default): the mod's own `baseline`. Bash that no baseline or active-profile rule allows asks.
- `"native"`: Claude Code's own permissions (user, project and local settings, as Claude Code evaluates them). No user file at all means native mode too.

Any other `base` value is a config error, and so is a `baseline` in a native config.

In native mode the mod skips:

- the Bash downgrade: a Bash call Claude Code allows stays allowed unless an active profile asks or denies it;
- the subagent Bash rule: a subagent's Bash call Claude Code allows stays allowed;
- the risky-file asks of the [path guards](../../SECURITY.md#path-guards).

What still applies: Claude Code's deny, the protected-path denies, the "cannot verify" deny, the field asks, the `.mode-gate.json` ask, the active profiles' rules, the assignment check on Agent calls, the version check, an organisation `deny` ceiling and the headless rule (the mod's own asks are denies where nobody can answer). A profile allow never lifts a Claude Code ask that comes from a rule, setting, hook or plugin. An unknown Claude Code verdict asks as malformed input.

The [log](logging.md) is on in native mode too, with or without a user file.

Native mode gives up a security goal; see [the native mode trade-off](../../SECURITY.md#native-mode-trade-off).

## Setup

`/gate-setup` builds a baseline from your Claude Code allow and ask rules and shows it before writing anything.

Until you set it up, the mod runs in [native mode](#native-and-baseline-mode): Claude Code's own permissions decide, and the mod adds its path guards and the profiles you switch on. The band says `mode-gate: native`, `/gate-status` and `/gate-check` say `no file, native mode`. The [log](logging.md) is on from the start.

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

A repo profile still needs switching on. In a headless run (mcp-coder, Jenkins) set `MODE_GATE_PROFILES=<profile>`, since nobody can type `/gate-on` there; see [`MODE_GATE_PROFILES`](subagents-headless.md#mode_gate_profiles).

**`MODE_GATE_CONFIG`** must be an absolute path and must name an existing file. A missing file is a load error, not native mode, so `write` cannot create it. Unset it, run `/gate-setup write` (it writes the default path), then move the file to the `MODE_GATE_CONFIG` path.

## Profiles

A profile is a named set of `allow`, `ask` and `deny` rules you switch on and off with `/gate-on` and `/gate-off` (see [Commands](commands.md)). Several can be on at once.

- **Built-in:** `git-write` ships with the mod and works without a user file. See [Git](#what-the-mod-allows) below.
- **User profiles:** the `profiles` key of the user config. A user profile named `git-write` replaces the built-in one.
- **Repo profiles:** the `profiles` key of the project's `.mode-gate.json`.

`MODE_GATE_PROFILES=git-write` starts a profile without `/gate-on` (see [`MODE_GATE_PROFILES`](subagents-headless.md#mode_gate_profiles)). A start profile is not a baseline: unbound subagents and engine forks get only its deny and ask lists, and `/gate-off all` switches it off.

**Repo profiles in native mode.** `/gate-on <name>` also switches on a repo profile from `.mode-gate.json`, read fresh from the session root; its `Available:` list marks them `(repo)`. The mod keeps a snapshot of the profile as it was then: a later edit of the file does not change it, and `/gate-on` again answers `Already active`. `/gate-off` drops the snapshot, so the next `/gate-on` takes the edited profile.

- When the user config fails to load, `/gate-on` refuses every name outside the stored and active profiles, with the load's first error.
- A broken `.mode-gate.json` does not fail the load: it only warns, its profiles are missing, and `/gate-on` answers `Unknown: <name>` followed by the file's warnings.
- `MODE_GATE_PROFILES` cannot start a repo profile.
- In mod mode repo profiles stay proposals.

**Name clash.** In native mode a user or built-in profile wins over a repo profile of the same name in `.mode-gate.json`: the repo profile is ignored, with a warning in `/gate-check` and `/gate-status`, and `/gate-on <name>` switches on the user or built-in profile. `/gate-check` lists the other repo profiles as `Repo profiles (switch on with /gate-on): ...`; in mod mode it keeps `Proposals: ...` and warns about no clash.

## What the mod allows

A Claude Code deny passes through unchanged: the mod never overrides it. Then deny beats ask beats allow across the active rule sets; within a class, guards come before rules.

Bash asks unless an active rule allows the call, and only Bash is downgraded to ask. A non-Bash tool that no rule or guard matches keeps Claude Code's own verdict (allow stays allow). In [native mode](#native-and-baseline-mode), the default without a user config, there is no baseline and no Bash downgrade: Claude Code decides what no active profile matches.

Where nobody can answer an ask (a headless run), only the mod's own asks become denies. The message names the profiles that would allow the call, since nobody can run `/gate-on` there. See [Headless and CI runs](subagents-headless.md#headless-and-ci-runs).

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

## Redirect hints

`redirectHints` in the user config maps a Bash command prefix to a hint, for example `"cat": "use mcp__mcp-workspace__read_file"`. The hint names the tool to use instead when the mod asks or denies that command. A bad entry is a warning and is dropped; the key is ignored in a project's `.mode-gate.json`.

The exact rules are in [the design's concepts](../design/concepts.md).
