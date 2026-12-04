# Step 3: record types, `heldBy`, `effectiveInput` and the `effectiveSet` switch

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_3.md`). Steps 1 and 2 created `plugin/hooks/assignment.ts`. Implement only this step, test first: write the new `tests/commands-live.test.ts` rows and see them fail. Then narrow the `GateState` record types in `plugin/hooks/commands.ts` and `plugin/types/index.d.ts`, add `heldBy` and `effectiveInput`, switch `register.ts` to `assignment.ts`'s `effectiveSet`, remove the old `commands.ts` `effectiveSet`, and fix the fixtures. This step changes no behaviour: every existing kit test must pass unchanged. Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/types/index.d.ts`, `plugin/hooks/register.ts`.
- `tests/commands-live.test.ts`, `tests/commands-fixtures.ts` (`fullGate`), `plugin/tests/gate.test.ts` (seeds).
- `tests/commands-types.test.ts` keeps comparing the whole state type and needs no change unless it fails.
- Docs: `.claude/CLAUDE.md`, `docs/architecture/architecture.md`.

## WHAT

```ts
// plugin/hooks/commands.ts — GateState fields (inline shapes, no new exported types)
assignments?: Record<string, { parent: string; profiles: string[] }>;
pending?: Record<string, { requested: string[]; caller: string }>;

/** The profiles a caller holds and may hand on: the main session's active ones, a subagent's own assignment, else none. */
export function heldBy(gate: GateState, agentId: string | undefined): string[];

/** What assignment.ts's effectiveSet needs for a caller; every subagent gets `assigned`, so no subagent sees the main session's allow lists. */
export function effectiveInput(
  gate: LoadedGate,
  agentId: string | undefined,
): {
  baseline: RuleSet;
  profiles: Record<string, Profile>;
  active: string[];
  assigned?: string[];
};
```

`plugin/types/index.d.ts`: give `ModeGateState` the same two field types.

## ALGORITHM

`heldBy`:

```text
if agentId === undefined: return gate.active                 // tests "no agent id", never the string "main"
entry = new Map(Object.entries(gate.assignments ?? {})).get(agentId)
return Array.isArray(entry?.profiles) ? entry.profiles : []   // unbound, "", wiped or malformed: nothing
```

`effectiveInput`:

```text
base = { ...loaded(gate.config), active: gate.active }        // loaded(): existing private helper
return agentId === undefined ? base : { ...base, assigned: heldBy(gate, agentId) }
```

## HOW

- `register.ts`:
  - `import { effectiveSet } from "./assignment";`
  - Remove `effectiveSet` from the `./commands` import and import `effectiveInput` instead.
  - In `depsFor`: `effectiveSet: (call) => effectiveSet(effectiveInput(gate, call.agentId)),`.
- `commands.ts`: delete the old `effectiveSet` and its doc comment. Keep `dropAllows`, which the version path uses. Keep `loaded` private.
- Docs: `commands.ts` no longer holds the effective set. Remove "effective set" from its list of live helpers in `.claude/CLAUDE.md` (Architecture rules, the `commands.ts` bullet) and in `docs/architecture/architecture.md` (the `commands.ts` module-table row and the `commands.ts` rule).
- Behaviour stays the same: for an unbound agent, `assignment.ts` gives the baseline plus each active profile with an empty allow list, as `dropAllows(active)` did.
- Fixtures:
  - `tests/commands-fixtures.ts` `fullGate`: `assignments: { "agent-1": { parent: "main", profiles: ["git-write"] } }` and `pending: { "call-2": { requested: ["git-write"], caller: "main" } }`.
  - `plugin/tests/gate.test.ts` seeds: replace `{ a: "1" }` with `{ a: { parent: "main", profiles: ["x"] } }`, and `{ p: "1" }` with `{ p: { requested: ["x"], caller: "main" } }`. Adjust any assertion that names those values.

## DATA

`effectiveInput` returns a plain object for `effectiveSet`. The `assigned` key is absent for the main session and present (possibly `[]`) for every agent id, `""` included.

## Tests (`tests/commands-live.test.ts`)

Replace the `describe("effectiveSet: …")` blocks; their behaviour rows now live in `tests/assignment.test.ts` from step 2. Add:

`heldBy`:

- No agent id gives `gate.active`.
- A bound agent gives its `profiles`.
- An unbound agent id gives `[]`.
- `""` gives `[]`.
- An agent whose id is `"main"` and has no entry gives `[]`, never `gate.active`.
- A malformed entry (`profiles: "x"`, via a cast) gives `[]`.
- `__proto__` as agent id gives `[]`.

`effectiveInput`:

- Main session: no `assigned` key (`not.toHaveProperty("assigned")`).
- Closure row: an unbound agent id gets `assigned: []`, never the main session's allow lists. Also feed the result to `effectiveSet` from `assignment.ts` and expect no allow from an active profile.
- A bound agent gets its `profiles` as `assigned`.
- A failed load gives the empty baseline and `profiles: {}`.
- A not-set-up load gives the empty baseline.
