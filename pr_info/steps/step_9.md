# Step 9: repo-profile snapshots in the gate state and their lookups

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 9 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

The `gate` state gets a place for repo-profile snapshots, and every lookup sees them: decisions, the assignment check, hints, `/gate-status` and `/gate-off`. Nothing creates a snapshot yet (`/gate-on` does in step 10), so tests build fixture states that already hold `repoProfiles`. No user-visible behaviour changes.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/types/index.d.ts`
- Tests: new `tests/commands-native.test.ts`; `tests/commands-live.test.ts`, `tests/commands-status.test.ts`, `tests/commands-gate-off.test.ts`, `tests/commands-state.test.ts`, `tests/gate-hints.test.ts` (subagent hint), `tests/commands-fixtures.ts` (a native loaded gate with `repoProfiles`).

## WHAT

```ts
// commands.ts
export interface GateState { ...; repoProfiles?: Record<string, Profile>; }

// private; replaces loaded(result). Stored profiles win over snapshots.
function loaded(gate: GateState & { config: LoadResult }):
  { baseline: RuleSet; profiles: Record<string, Profile> };
```

- `effectiveInput`, `availableProfiles`, `activeProfiles` (status) and `gateOffText` call `loaded(gate)`.
- `gateOff` / `allOff`: remove switched-off names from `repoProfiles` (drop the key when empty).
- `index.d.ts`: `ModeGateState.repoProfiles?: Record<string, ModeGateProfile>`; `tests/commands-types.test.ts` passes unchanged.

## HOW

- `availableProfiles` for the main session reads only stored profiles plus snapshots, and snapshots are active, so main-session headless hints never name a repo profile. A subagent's candidates include a snapshot its parent holds.
- `checkAssignment` gets the merged profiles through `effectiveInput`, so a snapshot's `delegable` flag is honoured and a repo profile that is not switched on is unknown.
- `reset()`'s whitelist already drops `repoProfiles`; `start()` keeps it on a hot reload.

## ALGORITHM

```text
loaded(gate):
  base = gate.config.ok ? gate.config.config : { baseline: gate.config.baseline, profiles: {} }
  return { baseline: base.baseline, profiles: { ...(gate.repoProfiles ?? {}), ...base.profiles } }
gateOff(names) / allOff: repoProfiles minus the switched-off names; undefined when empty
```

## DATA

`gate.repoProfiles = { "<name>": Profile }` (plain JSON). `active` holds the name in switch-on order like any profile.

## Tests (write first, on fixture states that hold `repoProfiles`)

- A native gate with an active snapshot: its allow applies through `effectiveSet(effectiveInput(...))`.
- A stored profile of the same name wins over a snapshot in `loaded`.
- Assignment: an Agent marker naming a `delegable: false` snapshot is refused as not delegable; a delegable snapshot held by the main session binds; a name that is only in the stored proposals is unknown.
- Hints: a main-session headless hint never names a repo profile; a subagent hint names a snapshot its parent holds.
- `/gate-status` lists an active repo profile with its description.
- `/gate-off <name>` and `/gate-off all` remove its snapshot (and the key when empty); other snapshots stay.
- Hot reload (`start` on a started gate): keeps `repoProfiles`; in native mode the start profiles stay active as well.
- `reset()` drops `repoProfiles`.

## Checks and commit

`npm run format`, `npm run check` (95% coverage on `commands.ts`). No README/CHANGELOG change: nothing can create a snapshot before step 10.

Commit: `feat(commands): look up repo-profile snapshots`
