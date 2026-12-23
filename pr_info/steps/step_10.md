# Step 10: `log-hooks.ts` — the write queue; switch to the new log

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_10.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts` (new): the write queue, file lookup, `/gate-why` reading.
- `plugin/hooks/register.ts`: `tool.check` and `tool.call` enqueue `check` lines; `/gate-why` and
  `/gate-status` use the new files; the old writer goes (`logDecision`, `writeEntry`, `readLog`,
  `MAX_LOG_LINES`, `logChain`). It supplies `transact` and `logDirOf` to the queue.
- `plugin/hooks/log-format.ts`: `logLine`, `appendLogLine` and `NOT_LOGGED` go (`whyText` was
  reworked in step 6).
- `plugin/hooks/guards.ts`: `LOG_FILE_NAME` goes.
- `plugin/tests/gate.test.ts`: the `/gate-why` tests follow the new file location; "/gate-why
  without a session id shows all sessions" (gate.test.ts:349) becomes "/gate-why without a session
  id shows `Log: failing (no session id)`"; every `/gate-why` test that runs right after
  `await $.tool.check(...)` awaits the harness's `drained()` first.
- `.dependency-cruiser.cjs`: `log-hooks.ts` is imported only by `register.ts`, and imports
  `claude-code` as types only (the existing repo-structure test keeps `register.ts` the only runtime
  importer).
- `tests/repo-structure.test.ts`: `log-hooks.ts` never writes state directly.
- `plugin/tests/harness.ts`: answers `fs.list` from its file map and `session.info` (with a
  `promptId`); `fs.list` and `fs.read` reject on a path the file map does not hold (as the real
  engine may), so a test of a missing folder can fail; `sessionId` and the `promptId` may be functions, so a test can change them after
  `/clear`; it answers `session.waitUntil` and keeps every promise passed to it, and offers
  `drained()`, which resolves once all kept promises have settled (looping until no new one was
  added).
- `plugin/tests/log-hooks.test.ts`; `plugin/tests/tool-hooks.test.ts` (its log tests move to
  `log-hooks.test.ts`); `tests/log-format.test.ts` (the `logLine` and `appendLogLine` tests go).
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
/** The log folder for a gate, handed in by register.ts like Transact; "" means nothing is logged. */
export type LogDirOf = (g: GateState | undefined) => Promise<string>;
/** The trusted env names the session line needs, read by register.ts's loadDeps and trustedEnv. */
export type SessionDeps = () => Promise<
  Pick<ModeGateEnv, "MODE_GATE_MACHINE" | "COMPUTERNAME" | "HOSTNAME">
>;
/** What a line is stamped with, started in the hook so the drain cannot see a later session or prompt. */
export interface Stamp {
  time: Promise<number | undefined>;
  session: Promise<string | undefined>;
  promptId: Promise<string | undefined>;
}
/** One queued line: its kind, its stamp, its fields (read against the gate in queue order). */
export interface QueuedLine {
  kind: string;
  stamp: Stamp;
  fields: (g: GateState | undefined, promptId: string | undefined) => Fields | Promise<Fields>;
  after?: (g: GateState | undefined) => GateState; // e.g. withSkill, applied in queue order
  deps: SessionDeps; // the trusted env of the hook that queued it (step 12's session lines read it)
}
/** Queues a line behind the earlier ones; never awaited by a hook, never rejects. */
export function enqueue(
  $: EngineInterface,
  transact: Transact,
  logDirOf: LogDirOf,
  deps: SessionDeps,
  line: Omit<QueuedLine, "deps">,
): void;
/** The clock, session id and prompt id promises, started now; each rejection or missing op is undefined. */
export function stampOf($: EngineInterface): Stamp;
/** This session's newest file of today, or undefined (also when the folder does not exist yet). */
export function currentLogFile($: EngineInterface, logDir: string): Promise<string | undefined>;
/** The texts of this session's files, oldest first; none when the folder does not exist yet. */
export function sessionLogTexts(
  $: EngineInterface,
  logDir: string,
  session: string,
): Promise<string[]>;
```

## HOW

- The one module variable (the queue and its promise chain) moves from `register.ts` to
  `log-hooks.ts`; it holds nothing that must survive a hot reload.
- `register.ts` builds `logDirOf` per hook: the stored config's `logDir`, else the config from its
  own lazy load (so lines from hooks that fire before `session.start` are not lost). `log-hooks.ts`
  only calls the callback; it never imports `register.ts`.
- `tool.check`: `const stamp = stampOf($)` before `await next(e)`. Every path (Claude Code's deny
  first, then the mod's decision) ends in one `enqueue(…, { kind: "check", stamp, fields: (g,
promptId) => checkFields({ …, promptId, skills: g?.skills?.[agent] ?? [] }) })`, not awaited.
- `tool.call`'s Bash deny enqueues its `check` line the same way.
- `stampOf` starts `$.clock.now()`, `$.session.id()` and `$.session.info()` (for `promptId`) at once,
  each through `Promise.resolve().then(…)` with a `.catch` to undefined, so a missing `$` op or a
  rejection only blanks its value.
- `$.session.waitUntil(chain, { label: "mode-gate log" })` on each enqueue, in a try (a missing `$` op
  throws).
- Every `$` use that may be missing at the floor is wrapped in a try.
- A missing log folder lists as empty and a missing part file reads as `""`, so the first write of a
  new folder or day succeeds: `listOrEmpty` and `readOrEmpty` guard with `$.fs.exists` first, as
  today's `readLog` does. Only a rejection on a path that exists sets `reason`. `currentLogFile`
  and `sessionLogTexts` use the same two helpers (a missing folder → no file, no texts).
- Logged in every session: no `notSetUp` check any more.
- A round uses the `$`, `transact` and `logDirOf` of its last enqueue; each line keeps the `deps`
  of its own enqueue (`enqueue` stores them on the `QueuedLine`).
- `register.ts` builds `deps` as `async () => trustedEnv((await loadDeps($)).env, …untrusted).env`
  (only the three names from step 7) and hands it to every `enqueue`, so `log-hooks.ts` never
  imports `register.ts`. This step only passes it on; step 12's session lines read it.
- `/gate-why`: session id rejects → `Log: failing (no session id)`; empty `logDir` →
  `Log: failing (no home folder)`; else `whyText(await sessionLogTexts(…), e.args, session)` (the
  signature from step 6, session filter kept).
- `/gate-status`: `statusText(lg, (await currentLogFile($, logDir)) ?? logDir)`.

## ALGORITHM

```text
enqueue: queue.push({ ...line, deps }); chain = chain.then(drain).catch(noop); try waitUntil(chain)
drain:   lines = queue.splice(0)
         g = (await $.state.get(GATE)).value; logDir = await logDirOf(g); if logDir == "" return
         out = []
         for l: t = await l.stamp.time (undefined -> reason "no clock", skip)
                s = await l.stamp.session (undefined -> reason "no session id", skip)
                f = await l.fields(g, await l.stamp.promptId); g = l.after?.(g) ?? g
                out.push({ day: iso(t).slice(0,10), session: s,
                           text: JSON.stringify(maskDeep({ kind, time: iso(t), session: s, ...f })) })
         per (day, session): names = listOrEmpty(logDir); part = currentPart(names, session, day)
                  loop packLines(readOrEmpty(file), lines, MAX_PART_BYTES)
                  -> write(file, text); if rest: part++, existing "" ; any throw -> reason = message
         await transact(g0 => apply each l.after in order, then withLogFailing(reason))
```

`after` steps are applied twice on purpose: once locally (so later lines in the same round see the
history) and once through `transact` (the stored gate).

## DATA

One JSON object per line: `{ kind, time, session, …fields }`, masked. `$.fs.write` creates the folders
it needs (`docs/mods-api-notes.md`, "Write a file").

## TESTS

Every kit assertion on a log file, on `logFailing` or on `/gate-why` output awaits the harness's
`drained()` first (a `/gate-why` run right after a `tool.check` included): the moved
`tool-hooks.test.ts` log tests, the `gate.test.ts` `/gate-why` tests, and the new tests here and in
steps 11 and 12.

- `plugin/tests/log-hooks.test.ts`:
  - a `tool.check` writes one `check` line to `tool-calls-1970-01-01-s1.jsonl` under the default
    folder, in native mode and without a user file;
  - the first write into a log folder that does not exist yet (the harness rejects `fs.list` and
    `fs.read` there) lands at part 1 and leaves `logFailing` unset; `/gate-status` shows the folder
    and `/gate-why` shows no rows (no error) before that first write;
  - the hook returns before the write finishes (hold the `fs.write` with `hold()`), and the line still
    lands;
  - parallel calls keep their order; many queued lines cause one `fs.write` per file;
  - a part over 1 MiB continues in `-2`; a new UTC day starts a new file at part 1;
  - a rejected `fs.write` sets `logFailing` and `/gate-status` shows `Log: failing (…)`; the next good
    write clears it;
  - a rejected session id skips the line and shows `Log: failing (no session id)`;
  - no home folder: nothing written, `Log: failing (no home folder)`;
  - a hook that fires before `session.start` still gets its line written (through `logDirOf`);
  - lines queued before a `/clear` (held `fs.write`) and drained after it, with the session id and
    `promptId` changed by then, land in the old session's file with the old session id and
    `promptId`;
  - a secret in a Bash command is masked in the file (negative test: the raw secret is absent);
  - `/gate-why` reads parts in order and shows only this session's check lines;
  - `$` calls the queue makes after the hook returned still run (not aborted with `next.signal`);
  - Claude Code's deny is still returned unchanged when the log fails.
- `plugin/tests/gate.test.ts`: the `/gate-why` tests keep their "only this session" expectations
  from step 6, follow the new file location and await `drained()` after each `tool.check`; the
  "without a session id shows all sessions" test (gate.test.ts:349) becomes one that expects
  `Log: failing (no session id)`.
- `tests/repo-structure.test.ts`: `plugin/hooks/log-hooks.ts` never writes state directly (no
  `$.state.set`, no `$.store`).
- `tests/log-format.test.ts`: the `logLine` and `appendLogLine` tests go with the code.
- Integration: kit tests in `plugin/tests/`.
