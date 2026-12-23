# Step 9: state — `logFailing` reason, skill history, the `/gate-status` `Log:` line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_9.md`) only. Follow
TDD: change the commands tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/commands.ts`: `GateState`, `reset`, `withLogFailing`, new `withSkill`, `statusText`.
- `plugin/types/index.d.ts`: the `ModeGateState` copy.
- `plugin/hooks/register.ts`: the old writer passes a reason; `/gate-status` passes the log path.
- `tests/commands-state.test.ts`, `tests/commands-status.test.ts`, `tests/commands-fixtures.ts`,
  `tests/commands-types.test.ts`, `tests/fixtures/readme-gate-status.txt`, `plugin/tests/gate.test.ts`
  (the reset seed), `plugin/tests/tool-hooks.test.ts` (the `logFailing` asserts, rewritten).
- `tests/commands-gate-on.test.ts` (127) and `tests/commands-gate-off.test.ts` (89): `logFailing: true`
  becomes a reason string. `tests/commands-check.test.ts` (168) and `tests/commands-native.test.ts` (109):
  `statusText` gets its new `log` argument.
- `README.md` (the `/gate-status` example), `CHANGELOG.md`, `docs/design.md` (state keys).

## WHAT

```ts
export interface GateState {
  // …
  logFailing?: string; // the reason; absent while writes succeed
  skills?: Record<string, string[]>; // loop ("main" or agent id) → last 5 skills, newest first
}
/** Sets or clears the log failure reason; the same gate comes back when nothing changes. */
export function withLogFailing(gate: GateState | undefined, reason: string | undefined): GateState;
/** Puts a skill first in its loop's history, keeping the newest 5; returns a new gate. */
export function withSkill(gate: GateState | undefined, loop: string, skill: string): GateState;
/** The /gate-status text; `log` is the current file, or the folder when no file exists yet. */
export function statusText(gate: LoadedGate, log: string): string;
```

## HOW

- `reset` keeps `logFailing` (as today) and drops `skills` (the whitelist does that by default).
- `statusText` always ends with one `Log:` line:
  - `logDir` empty → `Log: failing (no home folder)`;
  - `logFailing` set → `Log: failing (<reason>), <log>`;
  - else `Log: on, <log>`.
- Until step 10, `register.ts` passes `joinPath(logDir, LOG_FILE_NAME)` to `statusText` and
  `e instanceof Error ? e.message : "write failed"` as the reason.

## ALGORITHM

```text
withSkill: list = [skill, ...(skills[loop] ?? [])].slice(0, 5); return { ...gate, skills: { ...skills, [loop]: list } }
withLogFailing: same reason as stored (both absent or equal) -> same gate; else set or delete logFailing
```

## DATA

`skills` keys are loop names; `Object.fromEntries`-style own keys only (an agent id is never a
prototype key: build the record with spread of an own-key object, as `assignments` does).

## TESTS

- `tests/commands-state.test.ts`: `withLogFailing` set, change, clear, same gate when unchanged;
  `withSkill` order, cap at 5, per loop; `reset` keeps `logFailing`, drops `skills`.
- `tests/commands-status.test.ts`: the three `Log:` forms; the README fixture follows.
- `tests/commands-types.test.ts`: the copy matches.
- `plugin/tests/tool-hooks.test.ts` (rewrite, lines 676–828): every `logFailing` assert changes
  from `toBe(true)` to a defined reason string (`toEqual(expect.any(String))`) and from
  `toBe(false)` to `toBeUndefined()`; `toContain("log: failing")` becomes
  `toContain("Log: failing (")`. This keeps `npm run check` green after step 9; step 10 moves these
  tests to `log-hooks.test.ts`.
- Integration: kit tests in `plugin/tests/` (`gate.test.ts` reset seed now a reason string).
