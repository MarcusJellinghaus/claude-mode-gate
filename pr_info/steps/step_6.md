# Step 6: native texts (band, `/gate-status`, `/gate-check`, `/gate-off`, `/gate-why`)

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 6 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

The not-set-up texts give way to native texts. The band reads the mode; an invalid config keeps `mode-gate: baseline (config invalid)`. `/gate-why` without a user file says nothing is logged. Exact wording is free; the tests pin it.

## WHERE

- `plugin/hooks/log-format.ts`, `plugin/hooks/commands.ts`, `plugin/hooks/register.ts`
- Tests: `tests/log-format.test.ts`, `tests/commands-status.test.ts`, `tests/commands-check.test.ts`, `tests/commands-gate-off.test.ts`, `tests/commands-fixtures.ts`; kit band rows in `plugin/tests/gate.test.ts` or `plugin/tests/native.test.ts`.
- `README.md` (band table, status example if it shows not-set-up), `CHANGELOG.md`; README fixtures under `tests/fixtures/readme-*.txt` only if one pins a changed text.

## WHAT

```ts
// log-format.ts
export function bandText(input: {
  config: "unset" | "native" | "failed" | "ok"; // "notSetUp" becomes "native"
  active: readonly string[];
  versionOk: boolean | undefined;
}): string;
/** The /gate-why answer when no user file exists, since nothing writes the log then. */
export const NOT_LOGGED = "Nothing is logged without a user file: /gate-setup write creates one.";
```

- Band: `native` → `mode-gate: native` or `mode-gate: native + a, b` (switch-on order); `(version check failed)` suffix as today; no setup hint.
- `commands.ts`:
  - `baselineLine`: native → `Base: native (Claude Code's own permissions; no baseline)`.
  - `configState`: no file → `no file, native mode`; native file → `loaded, native mode`; mod → `loaded`; failed → `failed`.
  - `checkReport`: no file → `Config: <path> (no file, native mode)` plus warnings and the `Proposals` line; native file → `(valid, native mode)`.
  - `gateOff`: the no-file, nothing-active text becomes `Nothing is active (native mode, no user file).`

## HOW

- `register.ts` `bandInput`: `c === undefined ? "unset" : !c.ok ? "failed" : modeOf(c) === "native" ? "native" : "ok"`.
- `register.ts` `gate-why`: `if (notSetUp(g.config)) return { text: NOT_LOGGED }` before reading the log.

## ALGORITHM

```text
bandBase(config, active):
  unset -> "config not loaded yet"; failed -> "baseline (config invalid)"
  native -> "native" + (active ? " + " + active.join(", ") : "")
  ok -> "baseline" + (active ? " + " + ... : "")
```

## DATA

Strings only.

## Tests (write first)

- Band: native none/with profiles, native with `versionOk: false`, failed native file → `mode-gate: baseline (config invalid)`.
- `/gate-status`: no file, native file, mod file (unchanged).
- `/gate-check`: no file, native file, mod file (unchanged), failed (unchanged).
- `/gate-off` with no file and nothing active.
- Kit: `/gate-why` with no user file → `NOT_LOGGED`; band after start with no file → `mode-gate: native`.

## Checks and commit

`npm run format`, `npm run check`. README: band table and status texts. CHANGELOG: the native band and texts.

Commit: `feat(commands): show native mode in band and commands`
