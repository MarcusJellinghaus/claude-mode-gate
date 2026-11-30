# Step 6: the runtime version check in `session.start`

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_6.md`) only. Steps 4 and 5 are done: `engine-version.ts` exports `versionPasses` and `versionWarning`, and `start` takes an optional `versionOk`. TDD: extend `plugin/tests/harness.ts` and `plugin/tests/gate.test.ts` first and see `npm run plugin:test` fail, then change `plugin/hooks/register.ts`, then the docs. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit. Enforcement of `versionOk` is #14's: do not change any verdict.

## WHERE

- `plugin/hooks/register.ts`
- `plugin/tests/harness.ts`, `plugin/tests/gate.test.ts`
- `SECURITY.md`, `CHANGELOG.md`, `docs/design.md` (Events, Failure, Security model)

## WHAT

`register.ts`:

```ts
import { versionPasses, versionWarning } from "./engine-version";

// Builds before $.session.version lack the call; calling it then throws synchronously, before any .catch.
interface MaybeVersioned {
  version?: () => Promise<{ version: string; base?: string }>;
}

// Reads the engine version, warns once when it is below the floor or unknown, and returns whether it passed.
async function checkVersion($: EngineInterface): Promise<boolean>;
```

`harness.ts`:

```ts
export interface HarnessOptions {
  // ...existing
  // The answer to $.session.version(); null leaves it unanswered, so the call rejects.
  version?: { version: string; base?: string } | null;
}
export interface Harness {
  // ...existing
  uiLogs: string[]; // every $.ui.log text, in order
  loggedAt: (n: number) => Promise<string>; // resolves with the n-th $.ui.log text (from 0) once it is recorded
}
```

## HOW

- In the `session.start` hook, `const versionOk = await checkVersion($);` is the first line, before the `$.command.register` loop. Pass it as the fourth argument of `start` in the hook's `transact`. The `.catch` handler stays as it is (it does not pass `versionOk`).
- `checkVersion` assigns `$.session` to a `MaybeVersioned` variable and calls `session.version?.()` as a method. Going through the widened type avoids `no-unnecessary-condition` against the pin's types.
- No new runtime import from `claude-code`, no `"gate"` or `"mode-gate"` string literal in `register.ts` (`tests/repo-structure.test.ts`); the warning text lives in `engine-version.ts`.
- Harness: default `version` is `{ version: FLOOR, base: FLOOR }` (import `FLOOR` from `../hooks/engine-version`). When `version !== null`, `on("session.version", () => ({ value: version }))`. Always `on("ui.log", (_$, e) => { h.uiLogs.push(e.text); wake(); return { value: undefined }; })`; the call's result type is `void`. `loggedAt(n)` returns a promise that resolves with `uiLogs[n]` as soon as `uiLogs.length > n` (at once if already recorded); `wake()` resolves the waiters whose `n` is now recorded. Since `$.ui.log` returns no promise, kit tests wait on `loggedAt(n)` instead of asserting right after `session.start` resolves.

## ALGORITHM

```text
checkVersion($):
  ok = false; found = undefined
  try {
    const session: MaybeVersioned = $.session; const answer: unknown = await session.version?.()
    // Another plugin may answer with null or a non-object; treat it as no version, so the warning and the registration still run.
    // `answer` is typed `unknown`, so the null check does not trip no-unnecessary-condition; the narrowed object is cast to the answer's shape.
    found = typeof answer === "object" && answer !== null ? (answer as { version: string; base?: string }) : undefined
    ok = versionPasses(found)
  } catch { found = undefined; ok = false }
  if !ok: try { $.ui.log(versionWarning(found)) } catch { /* only a synchronous throw; the state write must still happen */ }
  return ok
```

## DATA

`versionOk: boolean` from `checkVersion`, stored as `gate.versionOk` by `start`.

## Tests (`plugin/tests/gate.test.ts`)

New (wait on `h.loggedAt(n)`, since `$.ui.log` returns no promise):

- A passing version: `versionOk` is `true`; after one more awaited round trip (`await $.command.run(run("gate-status"))`), `h.uiLogs` is empty. Not checked right after `session.start` resolves, since a late `$.ui.log` would be missed.
- A version below the floor (`{ version: "2.1.300", base: "2.1.300" }`): `await h.loggedAt(0)` names `2.1.300` and `FLOOR`; `versionOk` is `false`; `started` is `true`.
- A rejected call (`version: null`): `await h.loggedAt(0)` names `unknown`; `versionOk` is `false`; `started` is `true`.
- A below-floor version with `register: false`: `await h.loggedAt(0)` still gives the warning (the check runs before the registration).
- Two `session.start`s below the floor log two warnings (a hot reload repeats it): after the second start, `await h.loggedAt(1)` names `2.1.300`, and `h.uiLogs` has length 2.

Changed (today's shape is pinned):

- The initial-state key list gains `versionOk`, and `g?.versionOk` is `true`.
- The `session.end` expectation becomes `{ active: [], started: true, logFailing: true, headless: false, versionOk: true }`.
- "a load that rejects at session.start" expects `{ active: [], started: false, headless: true, versionOk: true }` (rename the test to "stores headless and versionOk only").
- "a rejected command.register" keeps `{ active: [], started: false, headless: true }`: the `.catch` does not write `versionOk`.

If `npm run plugin:test` cannot answer `session.version` or `ui.log` in the kit at the pin, write one line to `pr_info/.blocked.txt` naming the failing call and stop.

## Docs

- `docs/design.md`:
  - Events table, `session.start` row: first checks the Claude Code version (`$.session.version()`, classified by `engine-version.ts`), stores `versionOk` and warns once via `$.ui.log` when it did not pass; then registers the commands and starts the state.
  - Failure: the check runs in its own try/catch (a build without the call throws synchronously), the warning in another; the `.catch` does not write `versionOk`. A session whose `session.start` never fired (a lazy load) or failed before its write leaves `versionOk` unset without a warning, which counts as not passed. #14 enforces it.
  - Security model, new row "Claude Code below the floor, or the module refused": below 2.1.323 `engines` is ignored; a build that does not know an event the mod uses refuses the module (stated by the declarations), and, by reasoning rather than stated, a build that lacks a runtime export the mod imports (`update`) fails the module load; either way nothing is gated; where the mod still loads, the runtime check stores `versionOk` and warns, and #14 never allows unless it passed.
- `SECURITY.md`: a new heading `## Supported Claude Code versions` (the existing "Supported versions" is about mod releases): 2.1.326 and newer, declared in `plugin.json`; below the floor the mod may not run, and then nothing is gated; where it runs, it checks `$.session.version()` at session start, records the result and warns; it does not defend against other plugins (another plugin can answer `$.session.version()` or rewrite a `ui.log` line). State only what the engine's declarations say.
- `CHANGELOG.md`: at session start the mod checks its Claude Code version against the floor, stores the result as `versionOk` in `gate` (kept across `/clear`) and warns in the transcript when it is below the floor or unknown.

## Commit

`feat(hooks): check the Claude Code version at session start and warn below the floor`
Paths: `plugin/hooks/register.ts`, `plugin/tests/harness.ts`, `plugin/tests/gate.test.ts`, `SECURITY.md`, `CHANGELOG.md`, `docs/design.md`.
