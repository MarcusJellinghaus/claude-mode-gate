# claude-mode-gate: design

Updated 5 December 2026. Owner: Marcus Jellinghaus.

## Summary

mode-gate is a Claude Code mod that limits what Claude may do. It has two base modes. In **native mode** (no user file, or `"base": "native"`) Claude Code's own permissions are the base, as each repo has them. In **mod mode** an always-on **baseline** is the user's own: `/gate-setup` builds it from their Claude Code permission rules, and Bash that no active rule allows asks. Named **profiles** add more rules (allow, ask, deny) on top of either base. The user switches profiles on and off with one command. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

The design is agreed. The mods API has been checked against Claude Code 2.1.292 (see [mods-api-notes.md](mods-api-notes.md)); the verification spike (Draft 01) has recorded the status of every row in [Assumptions](design/assumptions.md#assumptions). The rows that need an interactive terminal stay open for the owner.

Repo description: A Claude Code mod with switchable permission profiles. Starts from Claude Code's own permissions or a baseline you set up; named profiles you switch on and off add allows, asks and denies.

## Goals and non-goals

Goals, in priority order:

1. **Limited access, chosen by the user.** The baseline holds what the user always allows, started from their existing Claude Code permission rules. Before the user sets one up, native mode keeps Claude Code's own permissions and adds only the path guards and the profiles the user switches on.
2. **Profiles.** The user switches named profiles on and off. Several can be active at once.
3. **Simple, visible control.** One command per action. The active profiles are always visible.
4. **Guard against mistakes and prompt injection.** Bash needs manual approval unless a rule allows that call. Nothing is allowed by default beyond the baseline. This goal holds in mod mode only: native mode gives it up while it is on (see [Security model](design/security-model.md#security-model)). The mod is not a defence against an adversary who can write code and run it (see [Threat model](design/security-model.md#threat-model)).
5. **Guidance.** A denied Bash call tells Claude which approved tool to use instead.

Non-goals:

- The recent-skills display. It is a separate mod (claude-recent-skills).
- Sandboxing. A mod runs with the user's permissions. mode-gate gates Claude's tool calls only.
- Replacing Claude Code's permission rules. Deny rules and organisation policy keep precedence.

## Working principles

- TDD: write a failing test first, then the simplest code that passes, then refactor.
- KISS: the simplest design that works. Nothing without a present need.
- Clean code: small functions, names that state intent, no dead code, comments explain why.
- Doc comments: exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why.
- Concise writing: chat, commits, PRs, docs and comments are short and readable.

## Spec files

The detail sections live in `docs/design/`, one file per topic:

- [Concepts](design/concepts.md): base modes, profiles, where profiles live and the baseline.
- [Decision order](design/decision-order.md): how a call is decided and how rules match.
- [Commands](design/commands.md): the `/gate-*` commands and how long a switched-on profile lasts.
- [Subagents and headless runs](design/subagents-headless.md): profile assignment to subagents, `MODE_GATE_PROFILES`, the headless conversion and permission modes.
- [Protected paths](design/protected-paths.md): the path guards, what they deny and ask, and how paths are compared.
- [Decision log](design/logging.md): the log files, the write queue, masking, `/gate-why` and the band.
- [Security model](design/security-model.md): the threat model, fail-closed handling and the security table.
- [Code structure](design/code-structure.md): the modules, the events each hook handles, the repo layout and testing.
- [Assumptions](design/assumptions.md): the verified API assumptions and the supported Claude Code versions.
- [Probes](design/probes.md): how the probes ran, the findings that changed the design and their impact on the drafts.
- [History](design/history.md): prior art and the work plan.

## Later

- Mutation tests (Stryker) on the pure modules. Removed for now: its dependencies carried open Dependabot alerts with no fix in Stryker's own ranges. Bring it back with a revert of the removal commit.
- Parameterised profiles, for example `issues 123` for one issue only.
- Profiles that skills and agents declare in their definitions.
- Globs in deny and ask rules (boundary-checked), which would allow a real force-push deny and wider `git-write` push forms.
- User-configurable extra protected paths.
- Gate PowerShell like Bash.
- Replay: an offline command-line tool (`npm run replay`) that re-runs a session transcript against a config and a set of profiles and reports what each call would have been, flagged as an approximation.
- Project profiles that become usable after per-repo approval, and a command that adopts a proposal into the user config. Partly done: in native mode an explicit `/gate-on` switches a repo profile on for the session (#83); mod mode and the adopt command remain.
- Enforce mode for bypass.
- A launcher check that the module loaded.
- Official plugin directory listing.

## Open items

None.
