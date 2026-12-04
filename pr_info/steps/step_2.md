# Step 2: `assignment.ts` — `effectiveSet` and `revoke`

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_2.md`). Step 1 created `plugin/hooks/assignment.ts`. Implement only this step, test first: add the rows below to `tests/assignment.test.ts` and see them fail, then add `effectiveSet` and `revoke` to `plugin/hooks/assignment.ts`. Nothing calls them from production code yet; knip accepts exports that tests use. Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/assignment.ts`: two more exported functions. It ends with exactly four exports.
- `tests/assignment.test.ts`: new `describe` blocks.

## WHAT

```ts
import type { Profile, RuleSet } from "./policy";

/** The rule sets a call is judged by: a subagent's assigned profiles in full, the main session's restrictions always. */
export function effectiveSet(input: {
  baseline: RuleSet;
  profiles: Readonly<Record<string, Profile>>;
  active: readonly string[];
  assigned?: readonly string[];
}): RuleSet[];

/** Takes switched-off profiles away from every subagent and pending spawn, so /gate-off reaches delegated copies. */
export function revoke<
  T extends {
    assignments?: Record<string, { parent: string; profiles: string[] }>;
    pending?: Record<string, { requested: string[]; caller: string }>;
  },
>(gate: T, names: readonly string[]): T;
```

The parameter types are structural. `assignment.ts` cannot import `commands.ts`, and `GateState` matches these shapes after step 3.

## ALGORITHM

`effectiveSet`:

```text
byName = new Map(Object.entries(profiles))
defined = active.flatMap(n => byName.get(n) ?? [])          // unknown or prototype names skipped
if assigned === undefined: return [baseline, ...defined]      // main session
granted = defined.filter(p => assigned.includes(p.name))      // an assigned name no longer active never applies
inherited = defined.filter(p => !assigned.includes(p.name)).map(p => ({ name: p.name, allow: [], ask: p.ask, deny: p.deny }))
return [baseline, ...granted, ...inherited]
```

`revoke`:

```text
if names is empty: return gate
assignments' = each entry: Array.isArray(profiles) ? { ...e, profiles: profiles.filter(n => !names.includes(n)) } : e
pending' = each entry: Array.isArray(requested) ? filtered as above : e; drop an entry whose list was non-empty and is now empty
if no list got shorter and nothing was dropped: return gate          // identity: transact writes nothing
return { ...gate, ...(gate.assignments && { assignments: assignments' }), ...(gate.pending && { pending: pending' }) }
```

Build maps with `Object.entries` and `Object.fromEntries`, never `obj[key] =`. Do not add an `assignments` or `pending` key the gate did not have (`exactOptionalPropertyTypes`).

## HOW

- No new imports beyond `import type { Profile, RuleSet } from "./policy"`.
- `revoke` is pure and synchronous. `transact` calls it twice and compares by identity, so return the same object when nothing changes.

## DATA

- `effectiveSet` returns `RuleSet[]`: the baseline first, then the granted profiles (full `Profile` objects), then the inherited sets (plain `RuleSet` with the profile's real name and an empty `allow`).
- `revoke` returns a gate of the same type: the identical object, or a shallow copy with new `assignments` and `pending` maps.

## Tests (`tests/assignment.test.ts`)

Build the profiles with real rules (`parseRule` from `../plugin/hooks/config`, as `tests/commands-live.test.ts` does). Check decisions with `decide` from `../plugin/hooks/policy` where a row is about behaviour.

`effectiveSet`:

- Main session (no `assigned`): the baseline plus the active profiles in active order. An active name the config does not define is skipped. A name that resolves only through the prototype chain (`"constructor"`) is skipped.
- Bound agent: `assigned: ["lister"]` with `lister` active gives the baseline plus `lister` in full (its allow applies).
- Unbound agent: `assigned: []` gives no profile allow lists. Every active profile shows up with an empty `allow` and its `ask` and `deny`. The baseline keeps its allow list.
- An inherited deny reports its profile name: run `decide` with the result and expect `profile: "locked"`.
- The allow list of an active profile that is not assigned never applies (`decide` gives no allow from it).
- An assigned allow does not beat an inherited deny, or an inherited ask (`decide`).
- A profile both assigned and active appears once.
- An assigned name that is no longer in `active` does not apply.
- Nested agents only narrow: with the same `active`, the sets for `assigned: ["a"]` hold no allow rule that the sets for `assigned: ["a", "b"]` lack.

`revoke`:

- It removes the names from every assignment: a child's and a grandchild's entry (the map is flat).
- It removes the names from pending `requested` lists, and deletes a record the removal emptied.
- It keeps a pending record that was already empty, and keeps the other entries unchanged.
- It returns the identical object (`toBe`) for empty `names`, and when no entry holds the names.
- It returns the identical object for a gate without `assignments` or `pending`.
- An entry whose `profiles` or `requested` is not an array is kept as it is.
