# Step 10: `log-hooks.ts` — the write queue; switch to the new log

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_10.md`) only. Follow
TDD: write the kit tests and the `whyText` tests first, then the code. This step makes exactly one
commit.

## WHERE

- `plugin/hooks/log-hooks.ts` (new): the write queue, file lookup, `/gate-why` reading.
- `plugin/hooks/register.ts`: `tool.check` and `tool.call` enqueue `check` lines; `/gate-why` and
  `/gate-status` use the new files; the old writer goes (`logDecision`, `writeEntry`, `readLog`,
  `MAX_LOG_LINES`, `logChain`).
- `plugin/hooks/log-format.ts`: `whyText` reads this session's check lines; `logLine`,
  `appendLogLine` and `NOT_LOGGED` go.
- `plugin/hooks/guards.ts`: `LOG_FILE_NAME` goes.
- `.dependency-cruiser.cjs`: `log-hooks.ts` is imported only by `register.ts`, and imports
  `claude-code` as types only (the existing repo-structure test keeps `register.ts` the only runtime
  importer).
- `plugin/tests/harness.ts`: answers `fs.list` from its file map, `session.waitUntil`, `session.info`.
- `plugin/tests/log-hooks.test.ts`; `plugin/tests/tool-hooks.test.ts` (its log tests move to
  `log-hooks.test.ts`); `tests/log-format.test.ts`; `tests/fixtures/readme-gate-why.txt` if its
  header changes.
- `README.md` (Decision log section rewritten: always on, the folder, `logDir`, what is logged and
  what never is, the user deletes old files; the "nothing is logged without a user config" sentences
  go), `docs/design.md` (Decision log with the logging reversal, Events table, Code structure, the
  "no `$.fs.stat`" sentence), `SECURITY.md` (arguments and rules are logged, masked), `CHANGELOG.md`,
  `.claude/CLAUDE.md` (Architecture rules: `log-hooks.ts`).

## WHAT

```ts
type Fields = Record<string, unknown>;
/** The one writer of `gate` the queue may use, handed in by register.ts (only it imports update). */
export type Transact = (step: (g: GateState | undefined) => GateState) => Promise<void>;
/** One queued line: its kind, its clock promise, its fields (read against the gate in queue order). */
export interface QueuedLine {
  kind: string;
  time: Promise<number | undefined>;
  fields: (g: GateState | undefined) => Fields | Promise<Fields>;
  after?: (g: GateState | undefined) => GateState; // e.g. withSkill, applied in queue order
}
/** Queues a line behind the earlier ones; never awaited by a hook, never rejects. */
export function enqueue(
  $: EngineInterface,
  transact: Transact,
  logDir: string,
  line: QueuedLine,
): void;
/** A clock promise started now, so the line's time is the hook's, not the write's. */
export function clockOf($: EngineInterface): Promise<number | undefined>;
/** This session's newest file of today, or undefined. */
export function currentLogFile($: EngineInterface, logDir: string): Promise<string | undefined>;
/** The texts of this session's files, oldest first. */
export function sessionLogTexts(
  $: EngineInterface,
  logDir: string,
  session: string,
): Promise<string[]>;
```

`log-format.ts`:

```ts
/** The /gate-why text: the last n check lines of this session, from its files in order. */
export function whyText(texts: readonly string[], args: string): string;
```

## HOW

- The one module variable (the queue and its promise chain) moves from `register.ts` to
  `log-hooks.ts`; it holds nothing that must survive a hot reload.
- `tool.check`: `const time = clockOf($)` before `await next(e)`. Every path (Claude Code's deny
  first, then the mod's decision) ends in one `enqueue(…, { kind: "check", time, fields: (g) =>
checkFields({ …, skills: g?.skills?.[agent] ?? [] }) })`, not awaited. `promptId` from
  `$.session.info()` is read inside `fields` (in the queue), wrapped in a try.
- `tool.call`'s Bash deny enqueues its `check` line the same way.
- `$.session.waitUntil(chain, { label: "mode-gate log" })` on each enqueue, in a try (a missing `$` op
  throws).
- Every `$` use that may be missing at the floor is wrapped in a try.
- Logged in every session: no `notSetUp` check any more.
- `/gate-why`: session id rejects → `Log: failing (no session id)`; empty `logDir` →
  `Log: failing (no home folder)`; else `whyText(await sessionLogTexts(…), e.args)`. The
  "all sessions" mode goes, since files are per session.
- `/gate-status`: `statusText(lg, (await currentLogFile($, logDir)) ?? logDir)`.

## ALGORITHM

```text
enqueue: queue.push(line); chain = chain.then(drain).catch(noop); try waitUntil(chain)
drain:   lines = queue.splice(0); if logDir == "" return
         session = await $.session.id() (reject -> reason "no session id", skip all)
         g = (await $.state.get(GATE)).value; out = []
         for l: t = await l.time (undefined -> reason "no clock", skip); f = await l.fields(g); g = l.after?.(g) ?? g
                out.push({ day: iso(t).slice(0,10), text: JSON.stringify(maskDeep({ kind, time: iso(t), session, ...f })) })
         per day: names = list(logDir); part = currentPart(...); loop packLines(read(file), lines, MAX_PART_BYTES)
                  -> write(file, text); if rest: part++, existing "" ; any throw -> reason = message
         await transact(g0 => apply each l.after in order, then withLogFailing(reason))
```

`after` steps are applied twice on purpose: once locally (so later lines in the same round see the
history) and once through `transact` (the stored gate).

## DATA

One JSON object per line: `{ kind, time, session, …fields }`, masked. A missing folder is created by
`$.fs.write` (check in the kit test; if not, `$.fs.mkdir` first, in the try).

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - a `tool.check` writes one `check` line to `tool-calls-1970-01-01-s1.jsonl` under the default
    folder, in native mode and without a user file;
  - the hook returns before the write finishes (hold the `fs.write` with `hold()`), and the line still
    lands;
  - parallel calls keep their order; many queued lines cause one `fs.write` per file;
  - a part over 1 MiB continues in `-2`; a new UTC day starts a new file at part 1;
  - a rejected `fs.write` sets `logFailing` and `/gate-status` shows `Log: failing (…)`; the next good
    write clears it;
  - a rejected session id skips the line and shows `Log: failing (no session id)`;
  - no home folder: nothing written, `Log: failing (no home folder)`;
  - a secret in a Bash command is masked in the file (negative test: the raw secret is absent);
  - `/gate-why` reads parts in order and shows only this session's check lines;
  - `$` calls the queue makes after the hook returned still run (not aborted with `next.signal`);
  - Claude Code's deny is still returned unchanged when the log fails.
- `tests/log-format.test.ts`: `whyText` over several texts, kind filter, usage and empty texts.
- Integration: kit tests in `plugin/tests/`.
