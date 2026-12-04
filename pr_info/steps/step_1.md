# Step 1: `assignment.ts` — `parseAssignmentMarker` and `checkAssignment`

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_1.md`). Implement only this step, test first: write `tests/assignment.test.ts` with the rows below and see them fail, then create `plugin/hooks/assignment.ts` with the two functions, then add the module's gates and rule docs. Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- New: `plugin/hooks/assignment.ts`, `tests/assignment.test.ts`.
- Modified: `vitest.config.ts`, `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`, `.claude/CLAUDE.md`, `docs/architecture/architecture.md`.

## WHAT

```ts
// plugin/hooks/assignment.ts
import type { Profile } from "./policy";

/** The profile names a parent assigns in the first line of an Agent prompt; anything else assigns none. */
export function parseAssignmentMarker(prompt: unknown): string[];

/** Why a requested assignment is refused, one list per reason; all empty when it is valid. */
export function checkAssignment(
  requested: readonly string[],
  held: readonly string[],
  profiles: Readonly<Record<string, Profile>>,
): { notHeld: string[]; nonDelegable: string[]; unknown: string[] };
```

Write the doc comments in your own words, but each must say what the function is for and why (jsdoc `informative-docs`). Do not export a named interface for the return type: knip reports exported types no other file uses.

## ALGORITHM

`parseAssignmentMarker`:

```text
if typeof prompt !== "string": return []
first = prompt.split(/\r?\n/)[0] ?? ""
if not first.startsWith("mode-gate-profiles:"): return []
names = first.slice(marker.length).split(",").map(trim).filter(non-empty)
return [...new Set(names)]
```

`checkAssignment`:

```text
byName = new Map(Object.entries(profiles))        // own keys only: __proto__/constructor never resolve
for name of requested:
  p = byName.get(name)
  if p undefined → unknown; else if !p.delegable → nonDelegable; else if !held.includes(name) → notHeld
return { notHeld, nonDelegable, unknown }
```

## HOW

- `assignment.ts` has no runtime import. Its only import is `import type` from `./policy`, and it uses no `$`.
- `vitest.config.ts`: add `"plugin/hooks/assignment.ts"` to `coverage.include`.
- `.dependency-cruiser.cjs`: two rules, modelled on the `commands.ts` pair.
  - `assignment-imports-only-policy`: from `^plugin/hooks/assignment\\.ts$`, to `pathNot: "^plugin/hooks/policy\\.ts$"`.
  - `assignment-imports-only-types`: same `from`, to `dependencyTypesNot: ["type-only"]`.
- `tests/repo-structure.test.ts`: add one `it` that reads `plugin/hooks/assignment.ts` and checks two things. It has no `$.state|store|ui|on` use, and every line matching `/^\s*import\s/m` is an `import type` line. `assignment.ts` cannot join the existing "free of imports" `it.each`.
- `.claude/CLAUDE.md`, Architecture rules: add a bullet. `plugin/hooks/assignment.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the subagent assignment logic: marker, check, effective set, revoke.
- `.claude/CLAUDE.md`, Commands table: add `assignment.ts` to the `test:coverage` row.
- `docs/architecture/architecture.md`: add a module-table row for `plugin/hooks/assignment.ts` with the same wording.

## DATA

- `parseAssignmentMarker` returns the distinct names in order, or `[]`.
- `checkAssignment` returns three arrays; each requested name lands in at most one of them.

## Tests (`tests/assignment.test.ts`)

Build profiles with a small local helper: `{ name, description, delegable, allow: [], ask: [], deny: [] }`.

`parseAssignmentMarker`:

- `"mode-gate-profiles: git-write, issues\nDo the thing"` gives `["git-write", "issues"]`. This is the first failing test.
- `"mode-gate-profiles:a ,  b"` gives `["a", "b"]`.
- CRLF: `"mode-gate-profiles: a\r\nrest"` gives `["a"]`.
- The marker on a later line gives `[]`.
- An empty marker `"mode-gate-profiles:"` gives `[]`; so does `"mode-gate-profiles: , ,"`.
- No marker gives `[]`.
- Non-string prompts (`undefined`, `null`, `42`, `{}`) give `[]`.
- Empty entries and duplicates are dropped: `"mode-gate-profiles: a,,a, b"` gives `["a", "b"]`.

`checkAssignment`:

- `checkAssignment(["git-write"], [], profiles)` gives `{ notHeld: ["git-write"], nonDelegable: [], unknown: [] }`.
- A non-delegable profile, even one that is held, goes to `nonDelegable`.
- An unknown name goes to `unknown`.
- `__proto__`, `constructor` and `toString` go to `unknown`.
- Precedence: a name that is unknown and not held goes to `unknown` only. A name that is non-delegable and not held goes to `nonDelegable` only.
- A valid request (held, delegable, defined) returns all three lists empty.
- An empty request returns all three lists empty.
