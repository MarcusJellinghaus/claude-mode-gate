# claude-mode-gate

A Claude Code mod with switchable permission profiles. It starts from Claude Code's own permissions ([native mode](docs/guide/configuration.md#native-and-baseline-mode), the default without a user config) or from a baseline you set up, in which Bash that no active rule allows asks. Named profiles you switch on and off add allows, asks and denies. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** version 0, pre-release. The features of Drafts 01 to 15 are implemented: the config loader, the [commands](docs/guide/commands.md), the permission gate, the path guards and the subagent profile assignments. See [docs/design.md](docs/design.md) for goals, decisions and open points.

Requires Claude Code 2.1.334 or newer.

The mod is built for Claude Code's default permission modes. Auto and bypass mode are out of scope.

## Documentation

- [Configuration](docs/guide/configuration.md): config file, native and baseline mode, /gate-setup, profiles, what the mod allows.
- [Logging](docs/guide/logging.md): where the logs are and what they hold.
- [Commands](docs/guide/commands.md): every /gate-* command and the band.
- [Subagents and headless runs](docs/guide/subagents-headless.md): subagent profiles, MODE_GATE_PROFILES, CI.
- [Security](SECURITY.md): what the mod can reach, what it protects and its known limits.
- [Development](docs/guide/development.md): work on the mod itself.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow and ask rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: with a baseline, Bash asks unless an active rule allows that call, and a denied call says which tool to use instead. Native mode keeps Claude Code's own Bash verdict.

## Install

Add the marketplace from `MarcusJellinghaus/claude-mode-gate`, then install `mode-gate` from it:

1. `/plugin marketplace add MarcusJellinghaus/claude-mode-gate`
2. `/plugin install mode-gate@claude-mode-gate`

Then run `/gate-setup` (see [Setup](docs/guide/configuration.md#setup)).
