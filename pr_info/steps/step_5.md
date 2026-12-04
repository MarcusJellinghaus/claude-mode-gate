# Step 5: Log writer and logging on the normal `tool.check` path

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_5.md`. Implement only this step, test first. In `plugin/hooks/register.ts`, add the module-level write chain, `readLog`, `writeEntry` and `logDecision`, and log every verdict of the normal `tool.check` path, after `gateDecision`. The `tool.call` deny and the Claude Code deny path are step 6. Add the kit rows to `plugin/tests/tool-hooks.test.ts` and update the docs listed below. Finish with `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, and `git_push`.

## Acceptance criteria covered

- **Log file path:** `joinPath(logDir, LOG_FILE_NAME)`, with `logs` by default, a custom relative or absolute `logDir`, `logs` when the user file itself is invalid, and the user's `logDir` when a valid user file's load fails for another reason.
- `tool.check` adds one entry for each of allow, ask and deny on its normal path.
- Under an `ask` ceiling, a passed-through Claude Code allow is logged as `ask`.
- While the mod is not set up, no entry is written.
- **Writer:**
  - Reads the existing file (missing counts as empty), writes the whole text back, and creates a missing folder.
  - Earlier lines stay unchanged; a malformed line is kept; more than 1000 lines keep the newest 1000.
  - Makes no `$.fs.stat` call.
  - A read that rejects sets `logFailing` and leaves the file unchanged.
  - A rejecting `$.clock.now()` sets `logFailing` and writes no entry.
- **Concurrency:** two overlapping writes both land; a failed first write does not stop the second.
- **Failed write:**
  - Sets `logFailing` and leaves the verdict unchanged (allow stays allow, deny stays deny).
  - No error reaches the `.catch`, and `/gate-status` shows `log: failing`.
  - The next successful write clears the flag; `session.end` leaves it set.
  - A successful write while the flag is not true writes no `gate` state.

## WHERE

- `plugin/hooks/register.ts`, `plugin/tests/tool-hooks.test.ts`.
- `README.md`, `CHANGELOG.md`, `docs/design.md`, `docs/architecture/architecture.md`.

## WHAT

```ts
// register.ts
const MAX_LOG_LINES = 1000;
// The one module variable: it serialises log writes in-process and holds nothing that must survive a hot reload.
let logChain: Promise<void> = Promise.resolve();

// A missing log reads as empty.
async function readLog($: EngineInterface, path: string): Promise<string>;

// Queues one entry behind the earlier writes; never rejects, so a log error cannot reach a hook's .catch.
function logDecision(
  $: EngineInterface,
  g: LoadedGate,
  call: Call,
  decision: Decision,
  ceiling?: Verdict,
): Promise<void>;

// One chained write: read, append, rewrite, then set or clear logFailing.
async function writeEntry(
  $: EngineInterface,
  path: string,
  call: Call,
  decision: Decision,
  ceiling: Verdict | undefined,
): Promise<void>;
```

## HOW

- **Imports:**
  - `logLine` and `appendLogLine` from `./log-format`.
  - `withLogFailing` from `./commands`.
  - `effectiveCeiling` from `./gate`.
  - `Decision` and `Verdict` types from `./policy`.
  - `LOG_FILE_NAME` and `joinPath`, which are already imported.
- **`tool.check`, normal path:** after the toast and after `recordSpawn`, call `await logDecision($, g, call, d, effectiveCeiling(e.ceiling, claude.ceiling));`, then return as today. The Claude Code deny branch stays as it is until step 6.
- **Keep the log call in the hook bodies only.** Not in `depsFor`, `gateDecision` or the guard list: `/gate-explain` (#10) must write no entry.
- **`check:catch`** counts parentheses in `register.ts` without skipping comments or strings, so keep comments inside hook bodies free of parentheses.
- **The `.catch` paths do not log.** That is a known gap, documented in step 6.

## ALGORITHM

```text
logDecision: if notSetUp(g.config) return Promise.resolve()
  path = joinPath(g.config.logDir, LOG_FILE_NAME)
  logChain = logChain.then(() => writeEntry($, path, call, decision, ceiling)).catch(() => undefined)
  return logChain

writeEntry: ok = true
  try { session = await $.session.id().catch(() => undefined)
        line = logLine({ decision, ceiling, call, session, now: await $.clock.now() })
        await $.fs.write(path, appendLogLine(await readLog($, path), line, MAX_LOG_LINES)) }
  catch { ok = false }
  await transact($, (g) => ({ gate: withLogFailing(g, !ok), message: "" }))
```

## DATA

- `writeEntry` resolves to nothing. All of its errors end in the chain's `.catch`.
- The log file is JSON Lines with the newest 1000 entries, always ending in `\n`.

## Tests first (`plugin/tests/tool-hooks.test.ts`)

Helpers:

```ts
const LOG = "/repo/logs/mode-gate.log.jsonl";
const entries = (h: Harness) =>
  (h.file(LOG) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
```

Where possible, table-drive the rows over (setup, call, expected entries).

1. **Every `tool.check` verdict:**
   - A `git-write` profile with `allow: ["Bash(git commit *)"]` gives allow, source `rule`, rule and profile set, `session` `"s1"`, and `time` `"1970-01-01T00:00:00.000Z"`.
   - An unmatched Bash gives ask, `bash-downgrade`, rule and profile null.
   - A deny rule gives deny.
   - One entry each, with exact keys.
2. **Ask ceiling:** `ceiling: "ask"` with Claude Code allowing gives an entry with verdict `ask`.
3. **Version:** `version: { version: "2.1.300", base: "2.1.300" }` with the `git-write` allow gives `source: "version"`, verdict ask, and the rule and profile of that allow.
4. **Not set up:** with `files: {}`, a deny and an allow write no `fs.write` to the log.
5. **`logDir` rows:**
   - `{"logDir":"out"}` gives `/repo/out/mode-gate.log.jsonl`.
   - `{"logDir":"/var/l"}` gives `/var/l/mode-gate.log.jsonl`.
   - An invalid user file `"{"` gives `/repo/logs/...`.
   - A valid user file with `"logDir":"out"` plus an invalid `/repo/.mode-gate.json` gives `/repo/out/...`.
6. **Writer:**
   - Seed `LOG` via `files` with 1000 lines: line 1 `old-1`, line 2 `{oops`, then valid lines. One check leaves 1000 lines: `old-1` gone, `{oops` kept, the new entry last, and the other lines unchanged.
   - No `fs.stat` line for a Bash check in `h.log`.
   - A missing log is created with one line.
7. **Read rejects:** seed `LOG` via `files`, with a `read` override that rejects for `LOG`. `h.gate()?.logFailing` is true and `h.file(LOG)` is unchanged.
8. **Clock rejects:** `clock: false` sets `logFailing` and writes no log.
9. **Overlapping writes:**
   - Seed `LOG` with one line. A `read` override holds the first `LOG` read (`hold()`).
   - Start two `$.tool.check` calls, await `reached`, release, await both. The file has 3 lines.
   - Second case: a `write` option that returns true on call 0. The second check's entry is still written.
10. **Failed write:**
    - With a `write` option that always returns true, an allowed call stays allow and a denied call stays deny. Neither reason is the `.catch` text.
    - `logFailing` is true, and `/gate-status` text contains `log: failing`.
    - `$.session.end(clear)` keeps `logFailing: true`.
    - A later successful write sets it to false.
11. **No extra state writes:** the existing "the check writes no state" row in `guard-hooks.test.ts` and the exact `h.gate()` rows must still pass unchanged.
12. **Harness rows, moved from step 3** (the test's own `$` has no `fs`, `clock` or `session.id` in the kit, so the mod's log writes drive them):
    - Two checks in a row: the second reads the first's written log back, also under a `read` override that rejects for `LOG`, and the file has 2 lines.
    - `clock: 1000` gives `time` `"1970-01-01T00:00:01.000Z"`.
    - `sessionId: null` still writes the entry, without a session.

## Docs (same commit)

- **`docs/design.md`, Decision log:**
  - `rule` is only for sources `rule` and `version` (`version` keeps the rule and profile of the allow that did not apply); `profile` is `baseline` for a baseline rule; both are null otherwise.
  - Every verdict the mod decides in `tool.check` is logged (step 6 widens this to every verdict).
  - Nothing resets the whole file: a malformed line ages out, and a rejected read (a file over 4 MiB, a Windows lock) fails the write and keeps the file. There is no `$.fs.stat` call.
  - A rejected `clock.now` counts as a failed write.
  - Known gaps:
    - Awaiting the chain can push a queued `tool.check` over the 10 s budget; that fails closed.
    - A hot reload briefly runs two chains.
    - Two sessions sharing a folder can lose entries.
    - A UNC `logDir` fails.
- **`docs/design.md`, Code structure, State bullet:** change "never in module variables" to name the log write chain as the one exception, since it holds no state that must survive a hot reload.
- **`docs/architecture/architecture.md`:** the `register.ts` row also writes the decision log, through the `$.fs` chain, after the decision.
- **`README.md`, a "Decision log" section:**
  - The log is a window of the last 1000 verdicts.
  - Every verdict the mod decides in `tool.check` is logged (step 6 widens this); no arguments are recorded.
  - Cost per verdict: an exists check, a read of up to about 1000 lines and a full rewrite, serialised.
  - Gitignore the log folder.
  - The lost-entry cases: shared folder, hot reload.
  - A malformed line is kept.
  - A rejected read, a file over 4 MiB included, fails the write and keeps the file.
  - A UNC `logDir` fails.
  - The hook-budget gap fails closed.
  - `/gate-status` shows `log: failing`.
- **`CHANGELOG.md`:** "Decision log: the verdicts of the permission check are written to `logs/mode-gate.log.jsonl`, the newest 1000 kept, without arguments." Step 6 turns it into "every verdict".

## Commit

`feat(log): write every tool.check verdict to the decision log`
