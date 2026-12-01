# Step 2: live helpers in `commands.ts` (effective set, available profiles, drop allow lists)

See `pr_info/steps/summary.md` and issue #14, Hooks: "Effective set (live)" and "Live helpers in `commands.ts`".

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_2.md`). Implement only this step, test first: write `tests/commands-live.test.ts`, watch it fail, then add the three pure helpers to `plugin/hooks/commands.ts`. `commands.ts` must keep importing only types. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): add effective set, available profiles and dropAllows helpers`.

## WHERE

- `plugin/hooks/commands.ts` (modify)
- `tests/commands-live.test.ts` (new; use the builders in `tests/commands-fixtures.ts`)

## WHAT

```ts
import type { Profile, RuleSet } from "./policy";

type LoadedGate = GateState & { config: LoadResult }; // already defined; stays unexported until step 8, when register.ts imports it (an unused export fails knip)

// The mod's allow rules removed; deny and ask lists kept.
export function dropAllows<T extends RuleSet>(sets: readonly T[]): T[];

// Main session: baseline + defined active profiles in `active` order.
// agentId set (no-record set until #8): baseline + dropAllows(active profiles).
export function effectiveSet(gate: LoadedGate, agentId: string | undefined): RuleSet[];

// Main session: defined profiles not switched on; subagent: [] (until #8).
export function availableProfiles(gate: LoadedGate, agentId: string | undefined): Profile[];
```

## HOW

- Reuse the existing `findProfile` (own keys only). For a failed load, the baseline is `result.baseline` and there are no profiles. For an ok load (set up or not), the baseline is `result.config.baseline` and the profiles are `result.config.profiles`.
- No new runtime imports. The `commands-imports-only-types` cruiser rule must still pass.
- `notSetUp` is not touched; the hooks reuse it in step 8.

## ALGORITHM

```text
effectiveSet(gate, agentId):
  { baseline, profiles } = gate.config.ok ? gate.config.config : { baseline: gate.config.baseline, profiles: {} }
  active = gate.active.flatMap(name => findProfile(profiles, name) ?? [])
  return [baseline, ...(agentId === undefined ? active : dropAllows(active))]
availableProfiles: agentId !== undefined ? [] : Object.values(profiles).filter(p => !gate.active.includes(p.name))
dropAllows: sets.map(s => ({ ...s, allow: [] }))
```

## DATA

- `RuleSet[]`, with the baseline first and then the profiles in `active` order.
- `dropAllows` keeps each element's type (a `Profile` stays a `Profile`) and returns new objects; its input is not mutated.

## Tests (`tests/commands-live.test.ts`)

- **Main session:**
  - The result is the baseline plus the active `git-write` in order.
  - A name in `active` that the config does not define is skipped.
  - A failed load gives `[emptyBaseline]` only.
  - A not-set-up load gives its empty baseline.
- **Subagent (`agentId: "a1"`):**
  - The baseline is kept in full, its allow list included.
  - Each active profile has `allow: []`, with `ask` and `deny` unchanged.
- **`dropAllows`:**
  - Every set gets an empty allow list, and the others are equal.
  - The input is not mutated.
- **`availableProfiles`:**
  - Main session: the defined profiles not in `active`.
  - Subagent: `[]`.
  - Failed load: `[]`.

## Done when

`npm run check` passes, including `test:coverage` at 95 % for `commands.ts` if you run it.
