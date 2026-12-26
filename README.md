# claude-mode-gate

A Claude Code mod with switchable permission profiles. It starts from Claude Code's own permissions ([native mode](docs/guide/configuration.md#native-and-baseline-mode), the default without a user config) or from a baseline you set up, in which Bash that no active rule allows asks. Named profiles you switch on and off add allows, asks and denies. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

## Overview

Goals:

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow and ask rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: with a baseline, Bash asks unless an active rule allows that call, and a denied call says which tool to use instead. Native mode keeps Claude Code's own Bash verdict.

**Status:** version 0, pre-release. The features of Drafts 01 to 15 are implemented: the config loader, the commands, the permission gate, the path guards and the subagent profile assignments.

Requires Claude Code 2.1.334 or newer. The mod is built for Claude Code's default permission modes; auto and bypass mode are out of scope.

Goals, decisions and open points are in [docs/design.md](docs/design.md).

## Quick start

### Install

Add the marketplace, then install the plugin from it:

```text
/plugin marketplace add MarcusJellinghaus/claude-mode-gate
/plugin install mode-gate@claude-mode-gate
```

Run `/reload-plugins` if the install summary asks for it. Each push to `main` is an update: turn on auto-update for the `claude-mode-gate` marketplace once in `/plugin`, or update by hand with `/plugin marketplace update claude-mode-gate`, then `/reload-plugins`. Everything else about plugins is in the [Claude Code plugin docs](https://code.claude.com/docs/en/plugins/install.md).

### Check that it runs

Run `/gate-status`. Without a config it shows something like:

```text
Base: native (Claude Code's own permissions; no baseline)
Active profiles: none
Config: /home/me/.config/mode-gate/config.json (no file, native mode)
Warnings: none
Log: on, /home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl
```

### Where things are

- **User config:** `~/.config/mode-gate/config.json`. `MODE_GATE_CONFIG` overrides it with an absolute path to a file that exists; see [Configuration](docs/guide/configuration.md#where-the-config-lives).
- **Project file:** `.mode-gate.json` at the project root.
- **Logs:** `~/.claude/mode-gate/logs/`; see [Logging](docs/guide/logging.md).

### First steps

- Native mode needs no config: Claude Code's own permissions decide, and the mod adds its guards ([Configuration](docs/guide/configuration.md#native-and-baseline-mode)).
- `/gate-on git-write` switches on the built-in profile for git writes ([Commands](docs/guide/commands.md#gate-on)).
- `/gate-setup` builds a baseline from your Claude Code rules and previews it before writing ([Setup](docs/guide/configuration.md#setup)).
- `/gate-why` and `/gate-explain` show why a call was decided ([Commands](docs/guide/commands.md#gate-why)).

## Documentation

- [Configuration](docs/guide/configuration.md): config file, native and baseline mode, /gate-setup, profiles, what the mod allows.
- [Commands](docs/guide/commands.md): every /gate-* command and the band.
- [Logging](docs/guide/logging.md): where the logs are and what they hold.
- [Subagents and headless runs](docs/guide/subagents-headless.md): subagent profiles, MODE_GATE_PROFILES, CI.
- [Security](SECURITY.md): what the mod can reach, what it protects and its known limits.
- [Development](docs/guide/development.md): work on the mod itself.
