# Step 10: `log-hooks.ts` — the write queue; switch to the new log

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_10.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts` (new): the write queue, file lookup, `/gate-why` reading.
- `plugin/hooks/register.ts`: `tool.check` and `tool.call` enqueue `check` lines; `/gate-why` and
  `/gate-status` use the new files; `wiringOf($)` builds the queue's callbacks; the old writer goes
  (`logDecision`, `writeEntry`, `readLog`, `MAX_LOG_LINES`, `logChain`).
- `plugin/hooks/log-format.ts`: `logLine`, `appendLogLine` and `NOT_LOGGED` go; `whyText` takes
  `session: string` and loses its "all sessions" branch.
- `plugin/hooks/guards.ts`: `LOG_FILE_NAME` goes.
- `.dependency-cruiser.cjs`: `log-hooks.ts` is imported only by `register.ts` (the existing
  repo-structure test keeps `register.ts` the only runtime importer of `claude-code`).
- `tests/repo-structure.test.ts`: `log-hooks.ts` never writes state directly.
- `tests/log-format.test.ts`: the `logLine`, `appendLogLine`, `NOT_LOGGED` and "all sessions" tests go;
  the `whyText` tests build their lines from plain objects.
- `plugin/tests/harness.ts`, `plugin/tests/log-hooks.test.ts`, `plugin/tests/tool-hooks.test.ts`,
  `plugin/tests/gate.test.ts`, `plugin/tests/native.test.ts`: see TESTS.
- `README.md`: the Decision log section rewritten (always on, the folder, `logDir`, what is logged and
  what never is, the user deletes old files), the `/gate-why` text, and the "nothing is logged without a
  user config" sentences go.
- `docs/design.md`: Decision log with the logging reversal, the Events table (the "and no log" row),
  Code structure, the module-variable exception in the state entry (now in `log-hooks.ts`), the "no
  `$.fs.stat`" sentence, and the "Later" item on a log with arguments goes.
- `docs/architecture/architecture.md`: a `log-hooks.ts` row and rule; the `register.ts`, `guards.ts` and
  `log-format.ts` texts follow.
- `SECURITY.md` (arguments and rules are logged, masked), `CHANGELOG.md`, `.claude/CLAUDE.md`
  (Architecture rules: `log-hooks.ts`, `log-format.ts`).

## WHAT

```ts
type Fields = Record<string, unknown>;
/** The queue's callbacks, bound to one hook's `$` by register.ts, which nothing may import. */
export interface LogWiring {
  // Wraps register.ts's transact, the one writer of `gate`.
  transact: (step: (g: GateState | undefined) => GateState) => Promise<void>;
  // register.ts's loadedGate($): the stored gate, or a lazy load; logDir comes from its config.
  gate: () => Promise<LoadedGate>;
}
/** What a line is stamped with, started in the hook, so the drain cannot see a later session. */
interface Stamp {
  time: Promise<number | undefined>;
  session: Promise<string | undefined>;
}
/** One queued line. `fields` runs in the drain, in queue order, with the drain's own `$` and gate. */
interface QueuedLine {
  kind: string;
  stamp: Stamp;
  fields: ($: EngineInterface, g: LoadedGate) => Fields | Promise<Fields>;
  after?: (g: GateState | undefined) => GateState; // e.g. withSkill, applied in queue order
}
/** Queues a line behind the earlier ones; never awaited by a hook, never throws or rejects. */
export function enqueue($: EngineInterface, wiring: LogWiring, line: QueuedLine): void;
/** The clock and session id promises, started now; a rejection or a missing op is undefined. */
export function stampOf($: EngineInterface): Stamp;
/** The current prompt id, started now; undefined on a rejection or a missing op. */
export function promptIdOf($: EngineInterface): Promise<string | undefined>;
/** Resolves once the lines queued so far are handled; for commands, never for a permission check. */
export function logFlushed(): Promise<void>;
/** This session's newest file of today, or undefined (also when the folder does not exist yet or cannot be read); never rejects. */
export function currentLogFile($: EngineInterface, logDir: string): Promise<string | undefined>;
/** The texts of this session's files, oldest first; none when the folder does not exist yet. */
export function sessionLogTexts(
  $: EngineInterface,
  logDir: string,
  session: string,
): Promise<string[]>;
```

`Stamp` and `QueuedLine` are not exported: only this module names them, and knip rejects unused exports.

## HOW

- The module variables (the queue and its promise chain) hold nothing that must survive a hot reload.
- `register.ts` defines one `wiringOf($)`: `transact` wraps its own `transact($, …)`, `gate` is
  `() => loadedGate($)`. So lines from hooks that fire before `session.start` are not lost, and
  `log-hooks.ts` never spells the state key or imports `register.ts`.
- `tool.check`: `stampOf($)` and `promptIdOf($)` before `await next(e)`, not awaited. Every path (Claude
  Code's deny first, then the mod's decision) ends in one `enqueue(…)` with kind `check` and
  `fields: async ($, g) => checkFields({ …, root: await rootOf($), promptId: await promptId, skills: g.skills?.[agent] ?? [] })`.
  This inner `$` is the drain's and hides the hook's on purpose; `promptId` is the promise the hook started.
  On Claude Code's deny the hook no longer loads the gate: `active` comes from the drain's `g`. On the
  mod's own path `active` is what the decision used.
- `tool.check` passes `approver: e.approver ?? "none"`: the engine leaves it out when nobody can be asked.
- `tool.call`'s Bash deny enqueues its `check` line the same way, without an `approver`.
- `CheckFacts.root` is read inside `fields` by `rootOf($)`, a small private helper in `register.ts`: it
  calls `$.session.root()` with the drain's `$`, through `Promise.resolve().then(…)` with a `.catch` to
  undefined. A rejection then only makes `insideRoot`
  `null`; unguarded, it would make `fields` throw and lose the line.
- **Floor.** After the push, read the four `(floor)` jobs by name, as in step 1, and apply "Operations and
  fields at the floor" in `summary.md`. New here: `$.fs.list`, `$.session.waitUntil` and
  `$.session.info().promptId`. Without `$.fs.list` the current part and `/gate-why` cannot work: stop and
  report.
- `stampOf` and `promptIdOf` start their `$` calls through `Promise.resolve().then(…)` with a `.catch` to
  undefined, so a missing `$` op or a rejection only blanks its value.
- `$.session.waitUntil(chain, { label: "mode-gate log" })` on each enqueue, in a try (a missing `$` op
  throws).
- A round uses the `$` and wiring of its last enqueue, so no line relies on an older hook's `$`.
- A missing log folder lists as empty and a missing part file reads as `""`: `listOrEmpty` and
  `readOrEmpty` check `$.fs.exists` first, as today's `readLog` does. A missing path sets no `reason`; a
  rejected call does, `$.fs.exists` included (it rejects on a network location). `currentLogFile` and
  `sessionLogTexts` use the same two helpers.
- `currentLogFile` turns any rejection (clock, session id, `fs.*`) into undefined, so `/gate-status`
  still answers when the log is failing, for example with a UNC `logDir`. `sessionLogTexts` rejects, and
  `/gate-why` keeps its failure text.
- Logged in every session: no `notSetUp` check any more.
- `/gate-why` and `/gate-status` await `logFlushed()` first, so they show the verdict just made.
- `/gate-why`: session id rejects → `Log: failing (no session id)`; empty `logDir` →
  `Log: failing (no home folder)`; else `whyText(await sessionLogTexts(…), e.args, session)`.
- `/gate-status`: store the config as today, then look up the file, then
  `statusText(lg, (await currentLogFile($, logDir)) ?? logDir)`.
- Known gaps (add to the design's list): a gate that cannot be loaded drops the round's lines without a
  state write; a failed write loses the lines of its round.

## ALGORITHM

```text
enqueue: queue.push({ $, wiring, line }); chain = chain.then(drain).catch(noop); try waitUntil(chain)
drain:   items = queue.splice(0); if none: return
         { $, wiring } = last item
         g = await wiring.gate()                       (rejects -> round dropped, no state write)
         logDir = g.config.logDir
         reason = logDir == "" ? undefined : await writeRound($, g, logDir, lines)
         await wiring.transact(g0 => withLogFailing(each l.after in order over g0, reason))
writeRound: out = []; reason = undefined
         for l: t = await l.stamp.time (undefined -> reason "no clock", skip)
                s = await l.stamp.session (undefined -> reason "no session id", skip)
                f = await l.fields($, g) (throws -> reason = message, skip); g = { ...g, ...l.after?.(g) }
                out.push({ day: iso(t).slice(0,10), session: s,
                           text: JSON.stringify(maskDeep({ kind, time: iso(t), session: s, ...f })) })
         per (day, session): names = listOrEmpty(logDir); part = currentPart(names, session, day)
                  loop packLines(readOrEmpty(file), lines, MAX_PART_BYTES)
                  -> write(file, text); if rest: part++, existing ""; any throw -> reason = message
         return reason
```

`after` steps are applied twice on purpose: once locally (so later lines in the same round see the
history) and once through `transact` (the stored gate). A skipped line's `after` still runs in
`transact`. With an empty `logDir` only the writing is skipped.

## DATA

One JSON object per line: `{ kind, time, session, …fields }`, masked. `$.fs.write` creates the folders
it needs (`docs/mods-api-notes.md`, "Write a file").

## TESTS

**Harness.**

- `fs.list` answers the entries directly in a folder of the file map; `fs.exists` is also true for a
  folder that holds a known file. Today it knows files only, so every log folder would look missing.
- `fs.list` and `fs.read` refuse a path the file map does not hold, with `{ deny }`: the kit skips a test
  hook that throws. An `options.read` override keeps its meaning. A new option refuses every `fs.list`.
- `entries` (moved to `log-hooks.test.ts`) returns only the lines of kind `check`, so the lines steps 11
  and 12 add do not change the counts. Tests that count or compare log lines use it, not `linesOf`.
- A log test makes a write fail with a switch the test flips (as line 720 does), not by call number:
  later steps add writes.
- `session.info` is answered with a `promptId`; `sessionId` and the `promptId` may be functions, so a
  test can change them after `/clear`. `session.waitUntil` is answered; its event carries only the
  label, never the promise.
- `drained()` is the kit clock's `settle()` (the object `mock.clock` returns). That it covers work a hook
  left running un-awaited is not verified: the first new test checks it. If it does not, `drained()`
  awaits a `/gate-status` run, which awaits `logFlushed()`. Tests with `clock: false` have no `settle()`
  and use that `/gate-status` run.

Here and in later steps, every kit assertion on a log file or on `logFailing` awaits `drained()` first.
`/gate-why` and `/gate-status` need no `drained()`.

**New, `plugin/tests/log-hooks.test.ts`:**

- a `tool.check` writes one `check` line to `tool-calls-1970-01-01-s1.jsonl` under the default folder, in
  native mode and without a user file;
- the first write into a folder that does not exist yet lands at part 1 and leaves `logFailing` unset;
  before it, `/gate-status` shows the folder and `/gate-why` shows no rows and no error;
- the hook returns before the write finishes (hold the `fs.write` with `hold()`), and the line still
  lands;
- `/gate-why` right after a `tool.check`, without `drained()`, shows that verdict;
- parallel calls keep their order; lines queued while a write is held cause one more `fs.write`;
- a part over 1 MiB continues in `-2`; a new UTC day starts a new file at part 1;
- a refused `fs.write` sets `logFailing` and `/gate-status` shows `Log: failing (…)`; the next good write
  clears it;
- a refused `fs.list` on an existing log folder: `/gate-status` still shows the baseline and the
  profiles, with `Log: failing (…)` and the folder (negative test: not the "failed, nothing changed"
  text);
- a rejected `$.session.root()` (`root: null`) with a seeded gate that holds a config: the `check` line of an
  Edit that Claude Code denies is still written, with `insideRoot: null`, and `logFailing` stays unset
  (negative test). It must be Claude Code's deny: on the mod's own path the guard needs the root and fails
  closed first;
- a `tool.check` without an `approver` logs `approver: "none"`; a `tool.call` deny has no `approver`;
- a rejected session id skips the line and shows `Log: failing (no session id)`;
- no home folder: nothing written, `Log: failing (no home folder)`;
- a gate that cannot be loaded (`root: null`, no seed): nothing written, no state write, the verdict unchanged;
- a hook that fires before `session.start` still gets its line written;
- lines queued before a `/clear` (held `fs.write`) and drained after it, with the session id and
  `promptId` changed by then, land in the old session's file with the old ids;
- a secret in a Bash command is masked in the file (negative test: the raw secret is absent);
- `/gate-why` reads parts in order and shows only this session's check lines;
- `$` calls the queue makes after the hook returned still run (not aborted with `next.signal`);
- Claude Code's deny is still returned unchanged when the log fails.

**Changed, `plugin/tests/tool-hooks.test.ts`:** its log tests move to `log-hooks.test.ts`. These change
their expectation, not only their place:

- the one-entry tests (line 625) compare with `toMatchObject`: a line now holds more fields;
- "a full log keeps the newest 1000 lines" (652) goes;
- "a failed first write does not stop the second" (710) fails the first write with the switch;
- "a rejected log read" (676) seeds today's part file, so the read is reached;
- "without a session id the entry is written without one" (772) and "Claude Code's deny stands without a
  session id" (831): no line is written, `logFailing` is `no session id`, the deny stands;
- "Claude Code's deny is one entry without its rule string" (816): the rule is logged in `claude.rule`,
  masked; the raw secret stays absent.

**Changed, `plugin/tests/native.test.ts`:** the `NOT_LOGGED` import goes; "nothing is logged" (30)
becomes "is logged without a user file"; "a native user file logs its decisions" (39) reads the new
file; "/gate-why says nothing is logged" (58) becomes "/gate-why shows the empty text".

**Changed, `plugin/tests/gate.test.ts`:** the `/gate-why` tests follow the new file name and keep "only
this session"; "without a session id shows all sessions" (345) expects `Log: failing (no session id)`;
the rejected read (334) seeds today's part file; "/gate-explain … logs nothing" (659) awaits `drained()`
and checks that there is no new `check` line. It does not check for "no `fs.write`": step 11 writes a
`command` line for every command.

**vitest:** `tests/repo-structure.test.ts`: `log-hooks.ts` has no `$.state.set` and no `$.store`.
`tests/log-format.test.ts` as in WHERE.

- Integration: kit tests in `plugin/tests/`.
