# Design: commands and lifetimes

Part of the [design](../design.md).

Users: see [Commands](../guide/commands.md).

## Commands

| Command                                       | Purpose                                                                                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/gate-on <profile>...`                       | Switch profiles on (in native mode repo profiles too). Prints a short summary of what they allow.                                                              |
| `/gate-off <profile>...`                      | Switch profiles off. `all` switches every profile off.                                                                                                         |
| `/gate-status`                                | Baseline summary (or the native base), active profiles, config path, and a `Log:` line: `on` or `failing (<reason>)` with the log path.                        |
| `/gate-why [n]`                               | The last n verdicts with the rule and profile that fired.                                                                                                      |
| `/gate-check`                                 | Validate the config: conflicts, unknown tools, over-broad rules. Also lists project proposals (in native mode the switchable repo profiles).                   |
| `/gate-explain [--agent <id>] <tool> <input>` | Dry run one call and show the verdict and the rule chain.                                                                                                      |
| `/gate-setup [write\|add] [name]`             | Show a starter config built from your Claude Code allow and ask rules; `write` saves it, `add` merges the repo's profile and new asks into an existing config. |

Commands are registered with `$.command.register({ name, description, argumentHint?, immediate? })` in the `session.start` hook and served by `command.run` hooks. The hook gets the raw argument text in `e.args` and returns `{ text?, context?, exitCode?, isTextDisplayOnly? }`.

`/gate-explain [--agent <id>] <tool> <input>` decides with the stand-in Claude Code verdict `allow`, so it shows what the mod does when Claude Code allows. For Bash the input is the command as typed; for any other tool a JSON object. It runs the live guards and decision path and writes nothing: no log entry, toast, pending record or binding. A result is exact for a `deny` from a rule or a guard on a main-session call, also headless when the deny rule or guard fired, in both modes. Every result for `--agent` or converted by the headless rule is flagged as an approximation, whatever its verdict: `--agent` explains the id as an unbound subagent (a real assignment could allow the call). The note on a non-deny result depends on its source: a result from an active allow rule is shown with "unless Claude Code denies, or asks from a setting, hook or plugin" (in native mode "from a rule, setting, hook or plugin"; an active allow overrides Claude Code's other asks), and a result from the stand-in verdict (an unmatched call that Claude Code's verdict decides, source `claude-code`) with "unless Claude Code denies or asks" and the assumed-allow note. Other non-deny results (an ask from a rule, guard, Bash downgrade or malformed input) say "unless Claude Code denies". The notes come in a fixed order: the approximation, the source notes (ceiling, the "unless" note, assumed allow), the version note while the version check has not passed, the managed-settings note on every non-deny, config invalid, native mode. The pinned examples are `tests/fixtures/readme-gate-explain-*.txt`, copied in docs/guide/commands.md.

Only the user switches profiles. The mod registers no tool that Claude could call to switch.

`/gate-on` and `/gate-off` act only for the origin kinds `composer` and `bridge`, and for `sdk` in an interactive session (`gate.headless` not true). Every other or unknown kind, and `sdk` under `claude -p`, changes nothing. `/gate-status` and `/gate-check` change nothing, so they need no check. `/gate-check` sets `exitCode` 1 when the config has errors.

**Native texts.** In native mode `/gate-status` starts with `Base: native (Claude Code's own permissions; no baseline)` and the config state reads `no file, native mode` or `loaded, native mode` (`valid, native mode` in `/gate-check`). `/gate-check` lists the switchable repo profiles as `Repo profiles (switch on with /gate-on): ...` instead of `Proposals: ...`, and `/gate-on`'s available-profiles list marks them `(repo)`; the proposal note ("copy them into your user config") stays mod-mode only. `/gate-off` with nothing active and no file answers `Nothing is active (native mode, no user file).` `/gate-on`, `/gate-off`, `/gate-status`, the band and the decision path read the mode from the stored config; `/gate-check` and `/gate-setup` decide on a fresh load.

**`/gate-setup` in native mode.** With no file, the preview and `write` add a line that writing switches from native to baseline mode in every repo, and `add` refuses. On a native file, the preview, `write` and `add` refuse and say how to switch: remove `"base": "native"`, then `/gate-setup add`. The reload after `write` or `add` always ends in mod mode (or a failed load), so `replaceConfig` drops every repo-profile snapshot and its name from `active`, and `register.ts` revokes them from subagent assignments and pending records with `revoke(after, switchedOff(before, after))`.

## Lifetimes

- A profile the user switches on lasts the session.
- A profile that a skill declares lasts until the next prompt.
- Profiles are cleared when a session ends (`session.end`, which is how `/clear` shows up) and never restored on resume: profiles switched on in an earlier session do not come back. Repo-profile snapshots are cleared with them. In native mode the start profiles come back after `/clear` (below).
- The band shows profile names, so a forgotten profile stays visible.

`/clear` fires `session.end` with reason `clear` and **no** `session.start`. `session.start` has no reason field. A hot reload re-fires `session.start` and wipes module variables, so all state lives in `$.state`, and starting profiles apply only while the state is not yet started. The one exception is native mode after a reset: `reset()` drops the stored config and `session.end` has a tight time bound, so the start profiles cannot be re-applied inside the reset. Instead `withConfig` stores a native config into a started gate without one (which exists only after `reset()`) and adds the config's `startProfiles` to `active`. So they return from the first config load after the reset, also after several `/clear`s in a row, and the mode of that load governs: a file switched to mod mode before the reload brings none back. A hot reload keeps the snapshots and the start profiles.
