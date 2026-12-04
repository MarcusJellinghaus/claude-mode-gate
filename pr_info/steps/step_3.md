# Step 3: Kit harness answers `fs.write`, `session.id` and `clock.now`

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_3.md`. Implement only this step, test first. Extend `plugin/tests/harness.ts` so it answers `fs.write`, `session.id` and `clock.now`, each able to reject, with written files visible to `fs.exists` and `fs.read` (also under the `read` override). No production code changes. Finish in this order: `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, `git_push`, then the floor check below with `check_branch_status`.

## Acceptance criteria covered

- `plugin/tests/harness.ts` answers `fs.write`: it succeeds by default, and written files are visible to `fs.exists` and `fs.read`, also with the `read` override.
- It answers `session.id` and `clock.now`.
- Each of the three can reject.
- The existing kit rows still pass. No new kit test file.

## WHERE

- `plugin/tests/harness.ts`.
- `plugin/tests/gate.test.ts`: a few harness rows. No new file, so `eslint.config.js` needs no change.

## WHAT

```ts
// HarnessOptions additions
// Gates each fs.write (POSIX `path`, `call` from 0): true answers { deny }, so the mod's $.fs.write rejects; false stores it.
write?: (path: string, text: string, call: number) => boolean;
// The answer to $.session.id(); default "s1". null leaves it unanswered, so the call rejects.
sessionId?: string | null;
// Where mock.clock starts, in ms; default 0. false leaves clock.now unanswered, so it rejects.
clock?: number | false;

// Harness addition
// A file's current text, POSIX path: what the config seed or the last fs.write left.
file: (path: string) => string | undefined;
```

## HOW

- `import { mock } from "claude-code/testing"` in `harness.ts`.
- When `clock !== false`, call `mock.clock(on, { now: clock ?? 0 })`.
- `on("session.id", () => ({ value: sessionId }))` unless `sessionId === null`.
- `on("fs.write", (_$, e) => { ... })`:
  - Push `fs.write <posix path>` to `h.log`.
  - If `write?.(path, e.text, writes++) === true`, return `{ deny: "test: write refused" }` and store nothing. This is the `stateDeny` pattern: a refused write is an answer, never a throw, because a throwing test hook is skipped by the kit (`plugin/tests/harness.ts:53`), so a reject would not reach the mod.
  - Otherwise `files.set(path, e.text)`, add `path` to a `written` set, and return `{ value: undefined }`.
- `fs.read`: if `written.has(path)`, return `files.get(path)` without calling the `read` override and without bumping its counter. Otherwise behave as today. This keeps every existing `call`-indexed override unchanged.
- `fs.exists` already reads `files`, so written files are visible.

## ALGORITHM

```text
fs.write(e): p = posix(e.path); log "fs.write p"
  if options.write?.(p, e.text, writeCalls++) === true: return { deny: "test: write refused" }   // nothing stored
  files.set(p, e.text); written.add(p); return { value: undefined }
fs.read(e): p = posix(e.path); log "fs.read p"
  if written.has(p) return { value: files.get(p) }
  return { value: await read(p, reads++) }
```

## DATA

`Harness.file(path)` returns the stored text or `undefined`. `h.log` gains `fs.write <path>` lines.

## Tests first (`plugin/tests/gate.test.ts`)

Drive the harness from the test's own `$`. Its `fs` and `session` calls reach the hooks beneath the plugin.

1. `await $.fs.write("/repo/x.txt", "a")`; `h.file("/repo/x.txt")` is `"a"`; `$.fs.exists` is true; `$.fs.read` gives `"a"`. Repeat with a `read` override that always rejects: the read of the written file still gives `"a"`.
2. A `write` option that returns true on call 0: the first `$.fs.write` rejects and stores nothing; a second write succeeds.
3. `$.session.id()` gives `"s1"` by default; with `sessionId: null` it rejects.
4. `$.clock.now()` gives `0` by default and `1000` with `clock: 1000`; with `clock: false` it rejects.

If the test's `$` cannot reach these hooks in the kit, move the rows to step 5, where the mod's own log writes exercise them, and keep this step to the harness code with the existing rows passing.

Run `npm run plugin:test`: every existing row, including "the check writes no state" and the exact `h.gate()` checks, must still pass.

## Commit

`test(kit): answer fs.write, session.id and clock.now in the harness`

## Floor check (after the push)

This step is the first to use `session.id` and `clock.now`: the harness hooks both events, and the floor job type-checks and validates `plugin/tests/`. The issue asks to confirm that the floor in `plugin.json` (2.1.326) has them.

1. After `git_push`, call `check_branch_status` with a `ci_timeout` long enough for the run to finish.
2. Wait for the `floor-checks` job. It is not a required check, so a green required set is not enough: read that job's own result.
3. If `floor-checks` is red because the floor lacks `session.id`, `clock.now` or `mock.clock`, write one line to `pr_info/.blocked.txt` naming the missing API and stop. Report it; do not work around it.
