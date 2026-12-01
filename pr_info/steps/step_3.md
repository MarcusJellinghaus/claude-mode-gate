# Step 3: starting profiles from `MODE_GATE_PROFILES`

See `pr_info/steps/summary.md` and issue #14, section "Starting profiles".

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_3.md`). Implement only this step, test first: add the start rows to `tests/commands-state.test.ts` and the kit rows to `plugin/tests/gate.test.ts`, watch them fail, then change `start()` in `plugin/hooks/commands.ts`. Update `README.md` and `CHANGELOG.md` in the same commit. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): apply MODE_GATE_PROFILES at the first session start`.

## WHERE

- `plugin/hooks/commands.ts`: `start()`
- `tests/commands-state.test.ts`: new rows in "start: the first start" and "start: a hot reload"
- `plugin/tests/harness.ts`: export the `HOME` constant (`export const HOME = "/home/u";`) so tests can pass it in `env`
- `plugin/tests/gate.test.ts`: kit rows
- `README.md`, `CHANGELOG.md` (`## Unreleased`)

## WHAT

```ts
export function start(gate, config, headless, versionOk?): GateState;
// first start: { ...base, config, active: [...config.startProfiles], started: true, headless, ...checked }
```

## HOW

- Only the first-start branch changes (state not started and a config given).
- A hot reload (`started` already true), a rejected load (`config === undefined`) and `reset` stay as they are.
- A failed or not-set-up config already has `startProfiles: []`, and the loader already drops unknown names and turns them into warnings.

## ALGORITHM

```text
base = gate ?? initial()
if base.started or config undefined -> unchanged (headless, versionOk only)
return { ...base, config, active: [...config.startProfiles], started: true, headless, ...checked }
```

## DATA

`active` is a copy of `config.startProfiles`, in the order the user gave them.

## Tests

- **`tests/commands-state.test.ts`:**
  - A first start with an ok result whose `startProfiles` is `["git-write"]` sets `active: ["git-write"]`. Build it by spreading `okResult()` with `startProfiles`.
  - A hot reload with such a config keeps the old `active` (for example `[]` after a `/gate-off`).
  - A lazily loaded gate (`withConfig` first, `started: false`) gets the start profiles at its first start.
  - Existing rows with `startProfiles: []` stay green.
- **`plugin/tests/gate.test.ts`** (kit). Pass `env: { HOME, MODE_GATE_PROFILES: "git-write" }`, because the harness `env` option replaces the default:
  - At the first `$.session.start(begin())`, `h.gate()?.active` is `["git-write"]`.
  - A failed config (`files: { [USER_CONFIG]: "{" }`) activates nothing.
  - Start, `/gate-off git-write`, a second `session.start` (hot reload): `active` stays `[]`.
  - Start, then `$.session.end(clear)`: `active` is `[]`.
  - `MODE_GATE_PROFILES: "nope"` activates nothing, and the `/gate-status` text has a `Warning:` line naming `nope`.

## Docs

- `README.md`: where headless or starting profiles are described (search for `MODE_GATE_PROFILES`), say that they apply at the first session start of a process, including `--resume`, and not after a hot reload or `/clear`.
- `CHANGELOG.md`: one bullet under `## Unreleased`.

## Done when

`npm run check` passes, which includes `plugin:test` for the kit rows.
