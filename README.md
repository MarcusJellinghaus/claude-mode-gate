# claude-mode-gate

A Claude Code mod with switchable permission profiles: a baseline you set up and named profiles you switch on and off. Bash that no active rule allows asks. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** in development. The config loader and the commands below work; the permission gate itself is not wired yet, so switching a profile changes no tool decision. See [docs/design.md](docs/design.md) for goals, decisions and open points.

Requires Claude Code 2.1.326 or newer.

## Commands

- `/gate-on <profile>...` switches profiles on, from the prompt only.
- `/gate-off <profile>... | all` switches profiles off, from the prompt only.
- `/gate-status` shows the baseline, the active profiles and the config state.
- `/gate-check` validates the config without applying it, and exits 1 on an error in a headless run.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: Bash asks unless an active rule allows that call, and a denied call says which tool to use instead.

## What it can reach

_To be written._

## What it allows

_To be written._
