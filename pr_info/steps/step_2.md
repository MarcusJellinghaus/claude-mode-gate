# Step 2: Remove `seenIds`

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_2.md`. Implement only this step. Remove `seenIds` from the `gate` state, its type copy, the test fixtures and `docs/design.md`; the log dedupe it served is dropped. Finish with `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, and `git_push`.

## Acceptance criteria covered

- `seenIds` is gone from `GateState`, `plugin/types/index.d.ts`, `fullGate` in `tests/commands-fixtures.ts`, the `session.end` seed in `plugin/tests/gate.test.ts` and `docs/design.md`.
- `tests/commands-types.test.ts` still passes.

## WHERE

- `plugin/hooks/commands.ts`: the `seenIds?: string[];` line in `GateState`.
- `plugin/types/index.d.ts`: the `seenIds?: string[];` line in `ModeGateState`.
- `tests/commands-fixtures.ts`: `seenIds: ["call-1"],` in `fullGate`.
- `plugin/tests/gate.test.ts`: `seenIds: ["t1"],` in the `session.end` seed.
- `docs/design.md`:
  - The State list in "Code structure": drop `seenIds` from "`started`, `headless`, `logFailing`, `seenIds`, `assignments`".
  - The Decision log: delete the bullet "A call seen by both gating hooks is logged once, by tool-call id, with the last 200 ids kept in session state. Without an id it may be logged twice."
  - The spike-results list: in "3. **`tool.check` does not fire after a `tool.call` deny (row 2).** The log dedupe only matters for calls that both hooks see.", delete the second sentence.
  - The decision log gains: "No dedupe: `tool.check` does not fire after a `tool.call` deny, and `tool.call` gates Bash only and logs only its denies, so a call yields at most one entry."

## WHAT

No new functions. `reset` builds from a whitelist and never kept `seenIds`, so it needs no change.

## HOW

- Use `search_files` with pattern `seenIds` (excluding `node_modules` and `logs`) to confirm that no reference is left.
- `tests/commands-types.test.ts` compares the two types, so both lines go in the same commit.

## ALGORITHM

None: a removal.

## DATA

`GateState` keys after this step: `config`, `active`, `started`, `headless`, `logFailing`, `assignments`, `pending`, `versionOk`.

## Tests first

The type-equality test already pins the copy. Remove the field from `GateState` first and run `npm run typecheck`. The fixture and seed still name `seenIds`, which is now an excess property, so the typecheck fails. Then remove the remaining references until `npm run check` passes.

## Commit

`refactor(state): drop seenIds, the log dedupe cannot fire`
