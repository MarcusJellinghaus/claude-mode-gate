# Step 6: `log-format.ts` — file names, parts and `/gate-why` over several files

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_6.md`) only. Follow
TDD: write `tests/log-files.test.ts` and the `whyText` tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-format.ts`: new exports (the module stays pure, type imports from `policy.ts`
  only).
- `tests/log-files.test.ts` (new).
- `plugin/hooks/log-format.ts`: `whyText` reworked to read several file texts; the old `logLine`
  gains `kind: "check"`.
- `plugin/hooks/register.ts`: `/gate-why` calls `whyText([text], e.args, session)` on the old file.
- `tests/log-format.test.ts`: the `whyText` tests; `tests/fixtures/readme-gate-why.txt` if its
  header changes.
- `tests/log-format.test.ts` (the exact line at 82 and `BASE_KEYS`) and `plugin/tests/tool-hooks.test.ts`
  (`entryOf`, compared exactly at 631 and 820): both gain `kind: "check"`.
- `docs/design.md` "Code structure" and `docs/architecture/architecture.md`: the `log-format.ts` entries
  name the file functions.

## WHAT

```ts
/** A session file past this many UTF-8 bytes continues in the next part. */
export const MAX_PART_BYTES = 1024 * 1024;
/** `tool-calls-<day>-<session>.jsonl` for part 1, `…-<session>-<part>.jsonl` after; day is YYYY-MM-DD (UTC). */
export function logFileName(day: string, session: string, part: number): string;
/** The day and part of one of this session's file names; undefined for any other name. */
export function parseLogFileName(
  name: string,
  session: string,
): { day: string; part: number } | undefined;
/** This session's file names, oldest first: by day, then by part number (not by name). */
export function sessionFiles(names: readonly string[], session: string): string[];
/** The newest part of one day for this session, 1 when none exists yet. */
export function currentPart(names: readonly string[], session: string, day: string): number;
/** Splits queued lines into those that fit the current part and the rest, by UTF-8 byte length. */
export function packLines(
  existing: string,
  lines: readonly string[],
  maxBytes: number,
): { text: string; rest: string[] };
/** The /gate-why text: the last n check lines of this session, from its files in order. */
export function whyText(
  texts: readonly string[],
  args: string,
  session: string | undefined,
): string;
```

`whyText` replaces `whyText(logText, args, session)`: it reads the texts in order and keeps only
lines with `kind: "check"`. The session filter stays as today (harmless with per-session files),
so `/gate-why` on the old shared file still shows only this session's check lines between this
step and step 10. Step 10 then drops the "all sessions" branch for an unknown session id.

## HOW

- No regex is built from the session id: parse by fixed prefix `tool-calls-`, a 10-character day,
  `-`, then the rest must equal `<session>.jsonl` or `<session>-<n>.jsonl` with `n` ≥ 2, no leading
  zero.
- Byte length with `new TextEncoder().encode(text).length` (a global, no import).
- A single line larger than `maxBytes` still goes into an empty part, so the writer always moves on.

## ALGORITHM

```text
packLines(existing, lines, max):
  text = existing; size = bytes(existing); rest = []
  for each line (in order) while rest is empty:
    add = bytes(line) + 1
    if size > 0 and size + add > max: rest = remaining lines from here; break
    text += line + "\n"; size += add
  return { text, rest }
```

## DATA

`logFileName` returns a file name only; the caller joins it to `logDir`. `packLines.text` is the full
new file text, ending in `\n`.

## TESTS

- `tests/log-files.test.ts`:
  - names for part 1, 2 and 10; a session id that contains `-`;
  - `parseLogFileName` rejects other sessions, `mode-gate.log.jsonl`, part `1`, `01`, missing
    `.jsonl` (negative tests);
  - `sessionFiles` orders `-2` after the part-1 name and `-10` after `-2`, and days before parts;
  - `currentPart` with none, one and several parts, other days ignored;
  - `packLines`: all fit, overflow into `rest`, the 1 MiB boundary in bytes with multi-byte
    characters, an oversized single line into an empty part.
- `tests/log-format.test.ts`: `whyText` over several texts in order, the kind filter (a line of
  another kind is not shown), malformed lines skipped, the usage line, empty texts, another
  session's check line not shown (negative test); `logLine` carries `kind: "check"`; the README
  fixture still matches.
- Integration: kit tests in `plugin/tests/` (`gate.test.ts` `/gate-why` tests stay unchanged,
  "only this session" expectations included; step 10 changes only the file they read).
