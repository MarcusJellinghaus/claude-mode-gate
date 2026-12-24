# Issue #89: tool call and approval logging — summary

## Goal

Replace the thin decision log (`mode-gate.log.jsonl`, verdicts only, newest 1000 lines, only with a
user file) with a complete log that is always on. It covers every tool call with how its permission
was decided, the context it ran in (session, loop, skill, agent, permission mode) and how each ask
ended. The full requirements are in issue #89. This plan implements them in the simplest form that
keeps every requirement.

## Simplifications applied (all keep the issue's requirements)

1. **One new pure module, `log-lines.ts`,** for masking, value cutting and every line builder. File
   naming, parts and `/gate-why` go into the existing pure `log-format.ts`.
2. **One shared pass-through helper** (`logged` in `log-hooks.ts`) for the logging hooks. Each event
   only supplies a small field builder. The registrations stay spelled out by name in `register.ts`,
   so the floor check and `check:catch` see them.
3. **Mask everything at the end:** the write queue masks every string of every line just before writing,
   so no field can be missed. Cutting (1000 characters for a Bash command, 200 per MCP argument)
   stays in the input builder, which masks each value before it cuts, since a cut can hide a secret's
   closing quote from the pattern. So the patterns see the whole command and must run in linear time;
   step 2 holds the probed ones, which also cover escaped quotes and credentials in URLs.
4. **Common fields in one place:** the queue adds `kind`, `time` and `session` to every line. The
   builders return only their own fields.
5. **`check` lines keep today's field names** (`verdict`, `source`, `rule`, `profile`, `agent`,
   `tool`), so the `/gate-why` row format and its README example stay.
6. **The current part is found by listing the folder** (`$.fs.list`) with the same parser `/gate-why`
   uses. That needs no new module variable or state field.
7. **Reuse:** the session line reads the settings layers with the existing `readSettings` (moved out of
   `register.ts`) and the env names through `loadDeps`.
8. **No hook awaits logging:** the per-loop skill history and the agent types are read and written inside
   the write queue, in queue order, not in the hook. Only the commands `/gate-why` and `/gate-status`
   wait for the queue, so they show the verdict just made.
9. **A new session id writes its own session line:** the queue remembers the ids it has seen, so
   `session.end` queues nothing and `/clear`, `/resume` and `/branch` need no code of their own.

## Architectural and design changes

- **Logging is always on** (native mode and no user file included). The log lives in one central
  folder: `logDir`, defaulting to `<home>/.claude/mode-gate/logs/` (an absolute `logDir` names the
  folder, a relative one resolves against the session root, and with no home folder `logDir` is empty
  and nothing is logged). There is one file per UTC day and session,
  `tool-calls-YYYY-MM-DD-<session>.jsonl`, continued in `…-<session>-2.jsonl` past 1 MiB. The mod no
  longer writes old `mode-gate.log.jsonl` files and never deletes them.
- **13 line kinds:** `session`, `tools`, `described`, `offered`, `prompt`, `skill`, `command`, `agent`,
  `check`, `judge`, `prompted`, `denied`, `done`. Each carries `kind`, `time` (ISO 8601, UTC) and
  `session`; lines about a call add `toolCallId` and `agent`.
- **Security reversal:** rules, `permission_suggestions`, settings rules and arguments are now logged
  after masking with our own pure function. Content fields (`Write` content, `Edit` strings),
  prompt text, `tool_response` and a failure's error text are never logged.
- **Write path:** a module-level write queue in the new wiring module `log-hooks.ts`. Hooks enqueue
  synchronously and never await. `time`, the session id and (for `check` lines) the prompt id are
  promises started in the hook before `next(e)`, so a late drain cannot see a later session, and
  `$.session.waitUntil` is called on each enqueue. Each round writes all queued lines with one read
  and rewrite per file. A failed write sets `logFailing` (now a reason string), which `/gate-status`
  shows.
- **New hooks** (all pass-through, each returning the exact object `next(e)` gave, each with a
  `.catch` that passes on with `next(e)`): `classic.PermissionRequest`, `classic.PermissionDenied`,
  `classic.PostToolUse`, `classic.PostToolUseFailure`, `classic.ConfigChange`,
  `classic.UserPromptSubmit`, `classic.SubagentStart`, `skill.prompt`, `tool.judge`, `tool.list`,
  `tool.describe`, `tool.offer` (`{ for: "list" }`), and a catch-all `command.run` registered before
  the `gate-*` command hooks. `tool.check`, `tool.call` and `agent.spawn` keep their registration
  (a repeat would throw); their bodies enqueue the `check` and `agent` lines. The catch-all
  `command.run` is the second documented exception to the fail-closed `.catch` rule, after
  `agent.spawn`.
- **Config:** new user-file-only key `machine` (ignored in a project file). New env names
  `MODE_GATE_MACHINE`, `COMPUTERNAME` and `HOSTNAME`, not trusted from project or local settings. A
  `logDir` that equals or contains the project root or the home folder gives a warning and falls back to
  the default folder, so the folder deny never locks the project.
- **Guard:** the log deny protects the whole `logDir` folder (`tree: true`), not one file.
- **State:** `GateState.logFailing` becomes a reason string, and a new `skills` field holds the last 5
  skills per loop. Both change `commands.ts` and the copy in `plugin/types/index.d.ts`. The queue, the
  seen session ids and the agent types are module variables of `log-hooks.ts`; a hot reload empties
  them, which costs at most an agent type.
- **Commands:** `/gate-status` always shows a `Log:` line (`Log: on, <file>` or
  `Log: failing (<reason>), <path>`), with the folder as path when the file cannot be looked up.
  `/gate-why` lists the folder and reads this session's files in order (date, then part number).
- **Module structure:**
  - `log-lines.ts` (new, pure): imports `paths.ts` and `policy.ts` only.
  - `log-hooks.ts` (new): the logging wiring. It takes `$` and one `LogWiring` object as parameters
    (`transact` and `gate` from step 10, `env` from step 12), which `register.ts` builds per hook in
    `wiringOf($)`. It imports only types from `claude-code`, and only `register.ts` imports it.
  - `paths.ts` gains `isUnder` and `driveOf`, moved from `guards.ts`, for the config check and the
    `insideRoot` fact.
  - `register.ts` stays the only runtime importer of `claude-code`, keeps every `on(...)` call, and
    gets smaller: the old log writer and `readSettings` leave it.

## Operations and fields at the floor

Step 1 checks the new events. Steps 10 to 12 use new `$` operations and event fields, which may also be
missing at the floor (2.1.334). A runtime guard alone does not make the floor `typecheck` pass, and
`floor-checks` is not a required check. So each of these steps reads the `(floor)` jobs by name after its
push. When an operation or field is unknown there:

1. Keep the runtime guard, so the value is logged as null or skipped.
2. Type it through a small local type with the item optional, so `typecheck` and `lint` pass at the floor and
   at the pin. This is a separate fix commit, as in step 1.
3. Only when that is not possible, or the missing item makes a required line impossible: write one line to
   `pr_info/.blocked.txt` (`<item> missing at the floor (issue #89)`), and stop.

The floor was raised from 2.1.326 to 2.1.331 for `tool.offer` (step 1), then to 2.1.334 (the pin, user
decision) for `$.session.waitUntil`: a `$` call the engine does not know refuses the whole module at
load, so a local type (point 2) does not help for a `$` operation, only for an event field. Never raise
it further without asking.

## Folders, modules and files

Created:

- `plugin/hooks/log-lines.ts`: pure masking, cutting, line builders, machine-name choice.
- `plugin/hooks/log-hooks.ts`: the write queue, the `logged` helper, file lookup, agent types, session
  facts, settings reads.
- `tests/log-lines-mask.test.ts`, `tests/log-lines-check.test.ts`, `tests/log-lines-events.test.ts`,
  `tests/log-lines-session.test.ts`: unit tests of `log-lines.ts`.
- `tests/log-files.test.ts`: unit tests of the file functions in `log-format.ts`.
- `plugin/tests/log-hooks.test.ts`: kit tests of the logging wiring.

Modified:

- `plugin/hooks/register.ts`, `plugin/hooks/log-format.ts`, `plugin/hooks/config.ts`,
  `plugin/hooks/guards.ts`, `plugin/hooks/paths.ts`, `plugin/hooks/commands.ts`,
  `plugin/types/index.d.ts`.
- `mode-gate.schema.json`.
- `plugin/tests/harness.ts`, `plugin/tests/gate.test.ts`, `plugin/tests/tool-hooks.test.ts`,
  `plugin/tests/native.test.ts`, `plugin/tests/guard-hooks.test.ts`.
- `tests/log-format.test.ts`, `tests/config*.test.ts` (those on `logDir` and keys),
  `tests/guards*.test.ts` and `tests/guards-fixtures.ts`, `tests/paths.test.ts`,
  `tests/commands-*.test.ts` and `tests/commands-fixtures.ts`, `tests/repo-structure.test.ts`,
  `tests/fixtures/readme-gate-status.txt`, `tests/fixtures/readme-gate-why.txt` (if its header
  changes).
- `.dependency-cruiser.cjs`, `vitest.config.ts`.
- `README.md`, `CHANGELOG.md`, `SECURITY.md`, `docs/design.md`, `docs/architecture/architecture.md`,
  `.claude/CLAUDE.md` (Architecture rules, the `test:coverage` row).

## Steps

1. Register the new events as bare pass-through hooks and check them at the floor.
2. `log-lines.ts`: masking and cutting.
3. `log-lines.ts`: the `check` line; `isUnder` and `driveOf` move to `paths.ts`.
4. `log-lines.ts`: the event lines.
5. `log-lines.ts`: the session line and the machine name.
6. `log-format.ts`: file names, parts, and `/gate-why` over several files.
7. Config: `machine`, the new env names, the default `logDir`, and a too broad `logDir` ignored.
8. Guard: deny the whole log folder.
9. State: `logFailing` reason, skill history, and the `/gate-status` `Log:` line.
10. `log-hooks.ts`: the write queue; switch `check` lines, `/gate-why` and `/gate-status` to the new
    log; remove the old log.
11. Wire the event lines into the pass-through hooks, plus the skill history and the agent types.
12. Wire the session line, one per new session id included.

Docs (README, CHANGELOG, SECURITY, design, architecture, CLAUDE.md) change in the step whose behaviour or
structure they describe, as the project rules require.
