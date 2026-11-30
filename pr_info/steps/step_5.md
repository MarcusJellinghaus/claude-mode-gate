# Step 5: `versionOk` in the `gate` state

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_5.md`) only. TDD: change `tests/commands-state.test.ts` first and see it fail, then `plugin/hooks/commands.ts` and its contract copy `plugin/types/index.d.ts` in the same commit (`tests/commands-types.test.ts` fails while they differ). `register.ts` is not changed in this step. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit.

## WHERE

- `plugin/hooks/commands.ts`
- `plugin/types/index.d.ts`
- `tests/commands-state.test.ts`
- `docs/design.md` (the list of `gate` fields in Code structure, "State lives in `$.state` …")

## WHAT

```ts
export interface GateState {
  // ...existing fields
  versionOk?: boolean; // true only when the session.start version check passed
}

// versionOk is written when given; the session.start .catch omits it, so it never writes it.
export function start(
  gate: GateState | undefined,
  config: LoadResult | undefined,
  headless: boolean,
  versionOk?: boolean,
): GateState;

export function reset(gate: GateState | undefined): GateState; // also keeps versionOk
```

`plugin/types/index.d.ts`: `ModeGateState` gains `versionOk?: boolean` in the same position.

## HOW

`exactOptionalPropertyTypes` is on: never assign `versionOk: undefined`; spread an empty object instead.

## ALGORITHM

```text
start: base = gate ?? initial()
  checked = versionOk === undefined ? {} : { versionOk }
  if base.started or config undefined → return { ...base, headless, ...checked }
  return { ...base, config, active: [], started: true, headless, ...checked }
reset: as today, plus: if gate?.versionOk !== undefined → kept.versionOk = gate.versionOk
```

## DATA

`GateState.versionOk`: `true` = passed; `false` or unset = not passed.

## Tests (`tests/commands-state.test.ts`)

- First start with `versionOk` `true` and `false`: the gate equals `{ config, active: [], started: true, headless, versionOk }`, key set `["active","config","headless","started","versionOk"]`.
- First start without `versionOk`: the existing key-set test stays as it is (no `versionOk` key).
- Rejected load (`config` undefined) with `versionOk: false`: `{ active: [], started: false, headless: true, versionOk: false }`.
- Hot reload: `start(fullGate({ versionOk: false }), okResult(), true, true)` sets `versionOk: true` and keeps the rest; `start(fullGate({ versionOk: true }), undefined, true)` (the `.catch` path) keeps `versionOk: true`.
- `reset`: from a full state with `versionOk` true, and with false, keeps it (key set gains `versionOk`); `reset(undefined)` has no `versionOk` key.

## Docs

- `docs/design.md`: add `versionOk` to the list of `gate` fields ("`config`, `active`, …, `pending`"), with half a sentence: written by each successful `session.start`, kept by a reset like `headless`.
- No CHANGELOG line yet: nothing writes it until Step 6.

## Commit

`feat(state): add versionOk to the gate state, kept across a reset`
Paths: `plugin/hooks/commands.ts`, `plugin/types/index.d.ts`, `tests/commands-state.test.ts`, `docs/design.md`.
