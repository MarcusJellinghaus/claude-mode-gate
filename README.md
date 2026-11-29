# claude-mode-gate

A Claude Code mod with switchable permission profiles: a baseline you set up and named profiles you switch on and off. Bash that no active rule allows asks. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** design stage, nothing is built yet. See [docs/design.md](docs/design.md) for goals, decisions and open points.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: Bash asks unless an active rule allows that call, and a denied call says which tool to use instead.

## What it can reach

_To be written._

## What it allows

_To be written._
