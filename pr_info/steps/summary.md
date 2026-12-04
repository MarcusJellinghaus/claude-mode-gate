# Summary: band, `/gate-why` and decision log (issue #9, Draft 07)

The issue (#9) is the full specification. This file sums up the design and the steps. Each step file is self-contained and names the acceptance criteria it covers.

## Goal

Make the gate visible, so a forgotten profile cannot stay active unnoticed:

- **Band:** a line above the prompt (`mode-gate: baseline + git-write`) drawn by `ui.render`.
- **Decision log:** one JSON line per verdict, a window of the newest 1000 lines in `joinPath(logDir, LOG_FILE_NAME)`.
- **`/gate-why [n]`:** shows this session's last n verdicts from the log.

## Architectural and design changes

### New pure module `plugin/hooks/log-format.ts`

- Holds every band and `/gate-why` text and the log line format. It uses no `$` and no I/O, and imports only types from `policy.ts`.
- Four exports, each used by `register.ts`, each with a `/** */` doc comment:
  - `bandText(input)`: the band text.
  - `logLine(facts)`: one JSON line. It applies the ask clamp, sets `rule` and `profile` only for sources `rule` and `version`, and never writes input.
  - `appendLogLine(existingText, line, maxLines)`: the bounded append.
  - `whyText(logText, args, session)`: the whole `/gate-why` output, with argument parsing, session filter and formatting done internally.
- Gates:
  - Two dependency-cruiser rules (`log-format-imports-only-policy`, `log-format-imports-only-types`).
  - A `tests/repo-structure.test.ts` row.
  - The 95% coverage include.
  - Two `.claude/CLAUDE.md` lines.

### `plugin/hooks/commands.ts`

- `withLogFailing(gate, failing)`: the pure `logFailing` transition. It returns the same object when nothing changes, so a successful write while the flag is not true writes no state.
- `seenIds` is removed from `GateState`. The log dedupe is dropped because it can never fire.

### `plugin/hooks/register.ts`, still thin wiring

- **`ui.render` on `AbovePrompt`:**
  - Passes with `next(e)` while `e.props.hasSurvey` is true.
  - Otherwise reads `gate` with `$.state.get`, which subscribes the render to redraws, and draws `Text` with `bandText(...)`.
  - No `.catch`.
- **Log writer:**
  - One module-level promise chain, `logChain`, and one helper, `logDecision($, g, call, d, ceiling?)`.
  - The helper skips when the mod is not set up, otherwise queues a chained step: `session.id`, `clock.now`, `fs.exists`, `fs.read`, `appendLogLine`, `fs.write`, then `transact(withLogFailing)`.
  - A failure anywhere sets `logFailing`. The chain swallows it, so the helper never rejects and no log error reaches a hook's `.catch`.
- **Logging calls:**
  - `tool.call` logs its denies.
  - `tool.check` logs every verdict it returns, after `recordSpawn`, with `effectiveCeiling(e.ceiling, claude.ceiling)` for the clamp.
  - The Claude Code deny path wraps `loadedGate` and the log call in one try/catch and always returns Claude Code's deny.
- **`/gate-why`:** a fifth `COMMANDS` entry after `gate-check` (`argumentHint: "[n]"`) and a `command.run` hook with a `.catch` that returns `failureText("gate-why")`.
- `gate.ts` is unchanged: no `log` dependency and no hook kind.

### State and type copy

- `seenIds` is removed from `GateState`, `plugin/types/index.d.ts`, `fullGate` and the `gate.test.ts` seed.
- `logFailing` is only set and cleared, inside the chained write step.

### Decisions taken in this plan

- **Neutral band text while `gate.config` is unset:** `mode-gate: config not loaded yet`.
- **Profile separator in the band:** `, `, as in `mode-gate: baseline + git-write, issues`.
- **Cleared flag:** `withLogFailing` writes `logFailing: false`; it does not delete the key.
- **Timestamps:** `logLine` turns the `clock.now()` number into ISO text with `new Date(now).toISOString()`. That is pure; a bad number throws inside the chain and counts as a failed write.
- **A subagent's `$.session.id()`:** cannot be probed with the approved tools. `docs/design.md` records it as unverified, with its effect on the "this session" filter (step 6).
- **Floor check (2.1.326):** the CI `floor-checks` job typechecks against the floor. If it fails on `AbovePrompt`, `clock` or `session.id`, the step writes one line to `pr_info/.blocked.txt` and stops.

## Steps (one commit each)

1. Band: probe, `bandText`, `ui.render`, the new module's gates.
2. Remove `seenIds`.
3. Kit harness: `fs.write`, `session.id`, `clock.now`.
4. Pure log parts: `logLine`, `appendLogLine`, `withLogFailing`.
5. Log writer and logging in the tool hooks.
6. `/gate-why`.

## Files created or modified

| Path                                 | Change                                                                           | Steps      |
| ------------------------------------ | -------------------------------------------------------------------------------- | ---------- |
| `plugin/hooks/log-format.ts`         | **new**: `bandText`, `logLine`, `appendLogLine`, `whyText`                       | 1, 4, 6    |
| `plugin/hooks/register.ts`           | `ui.render`, log chain and `logDecision`, logging in the tool hooks, `/gate-why` | 1, 5, 6    |
| `plugin/hooks/commands.ts`           | drop `seenIds`; add `withLogFailing`                                             | 2, 4       |
| `plugin/types/index.d.ts`            | drop `seenIds`                                                                   | 2          |
| `plugin/tests/harness.ts`            | `write`, `sessionId`, `clock` options; `file()` accessor                         | 3          |
| `plugin/tests/gate.test.ts`          | band rows; seed without `seenIds`; harness rows; `/gate-why` rows and count pins | 1, 2, 3, 6 |
| `plugin/tests/tool-hooks.test.ts`    | logging and writer rows                                                          | 5          |
| `tests/log-format.test.ts`           | **new**: vitest tables for the four functions                                    | 1, 4, 6    |
| `tests/fixtures/readme-gate-why.txt` | **new**: the pinned `/gate-why` example                                          | 6          |
| `tests/commands-state.test.ts`       | `withLogFailing` rows                                                            | 4          |
| `tests/commands-fixtures.ts`         | `fullGate` without `seenIds`                                                     | 2          |
| `tests/repo-structure.test.ts`       | `log-format.ts` row                                                              | 1          |
| `vitest.config.ts`                   | coverage include `plugin/hooks/log-format.ts`                                    | 1          |
| `.dependency-cruiser.cjs`            | two `log-format` rules                                                           | 1          |
| `.claude/CLAUDE.md`                  | coverage row and architecture rule                                               | 1          |
| `README.md`                          | band texts, log behaviour and limits, `/gate-why`                                | 1, 5, 6    |
| `CHANGELOG.md`                       | entries under `## Unreleased`                                                    | 1, 5, 6    |
| `docs/design.md`                     | the doc fixes listed in each step                                                | 1, 2, 5, 6 |
| `docs/architecture/architecture.md`  | new module row and rule; logging in `register.ts`                                | 1, 5       |

## Working rules for every step

- TDD: write the failing tests first, then the code.
- Use the `mcp__mcp-workspace__*` tools for files and git. Run gates only through `npm run <script>`.
- Before the commit: `npm run format`, then `npm run check`. Commit with `git_commit` and explicit `paths`, conventional message, then `git_push`.
- `check:catch` counts parentheses in `register.ts` without skipping strings or comments. Keep texts in `log-format.ts` and avoid parentheses in comments inside hook bodies.
- `vitest.config.ts`, `.dependency-cruiser.cjs` and `.claude/CLAUDE.md` are files the mode-gate guards would ask for. If a guard asks or denies, write one line to `pr_info/.blocked.txt` and stop.
- Do not edit `pr_info/TASK_TRACKER.md`.
