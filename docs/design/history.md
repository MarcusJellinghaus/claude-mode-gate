# Design: prior art and work plan

Part of the [design](../design.md).

## Prior art

| Project                | What to borrow                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| issue-board            | Match typed tools, not Bash text. Scope to one issue. Refuse sensitive tools in auto mode. |
| intact-bash-mod        | Never override a stricter verdict. Watch for commands rewritten by other mods.             |
| Flightdeck             | A decision log with credentials masked. A "what it can reach" README section.              |
| review-before-edit     | Ask instead of a flat deny. Its list of uncovered write routes.                            |
| sec-default (built in) | Canonical fail-closed patterns. Read (see below).                                          |
| cmd-guard              | Sturdier command parsing, if Bash matching grows.                                          |
| cc-bash-guard          | Policy as data with its own tests.                                                         |
| mcp-coder              | Governance, CI conventions and the agent-permissions decision record.                      |

### sec-default fail-closed patterns

The source is in the [`mods/sec-default` directory](https://github.com/anthropics/claude-code/tree/main/mods/sec-default) of the Claude Code repository (`hooks/register.ts`, `README.md`). It was read through a summarising fetch on 11 October 2026, not line by line. What it does, and how this design compares:

- Its `tool.check` `.catch` answers with the last verdict the hook already held (`HeldVerdict.caughtAnswer(last, next.trace)`), so an earlier deny survives a failure. This design gets the same result another way: the `tool.check` hook returns Claude Code's deny first, before any mod code can fail, and its handler returns a fixed answer (deny without an `approver`, else ask).
- Its `plugin.register` `.catch` is `next.called ? next(e) : { refuse: ... }`: refuse when nothing was decided yet, otherwise pass the answer on. This matches the `tool.call` handler in [Failure](security-model.md#failure).
- When a user-tier plugin loosens a deny, it reruns the chain with the user tier left out and keeps the deny if the rule stands without it. A user mod can override a deny only when `allowModsToOverrideDenyRules` is the literal `true`. This design never overrides a Claude Code deny.
- A failed read of managed settings fails closed.
- It has no input validation of its own. This design validates its input in `decide`, where malformed input asks (or denies headless).

## Work plan

Fifteen issues, #3 to #15, #50 and #52 (Drafts 01 to 15), tracked by the overview issue #16. "Draft NN" in the design docs names the issue with that plan id.

1. **Verify.** Draft 01: the small spike over the open rows of [Assumptions](assumptions.md#assumptions), the manifest shape, and how `typecheck` gets the engine's types. Done on 11 October 2026.
2. **Build.** `policy.ts` with `decide` and tests first (03), then the config (02), the state and commands (04), the shared path and hook wiring (12), the guards (05), subagent profiles (06), the band and log (07), `/gate-explain` (08), `/gate-setup` (14) and the built-in profile with the example config (09).
3. **Test.** Policy tables, protected paths, fail-closed, reset after `/clear`, band, CI with `claude plugin validate` and `claude plugin test` (10).
4. **Publish.** README with "what it can reach" and "what it allows", SECURITY.md (13), CHANGELOG, licence, topics, awesome-list submission, repo settings (11).
