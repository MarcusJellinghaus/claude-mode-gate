# Step 5 — `guards.ts`: `guardTargets`

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 5 only: create `plugin/hooks/guards.ts` with `guardTargets`, plus its gates, test first in `tests/guards.test.ts`. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): name the tools and fields the path guard covers`.

## WHERE

- New: `plugin/hooks/guards.ts`, `tests/guards.test.ts`, `tests/guards-fixtures.ts`
- Changed: `.dependency-cruiser.cjs`, `vitest.config.ts`, `.claude/CLAUDE.md`, `docs/architecture/architecture.md`

## WHAT

```ts
import type { Call, GuardResult } from "./policy";

/** A guard result with the path (or field) it is about, for the toast. */
export interface PathHit {
  result: GuardResult;
  path: string;
}
/** What the path guard must look at: the string path fields of a covered call, plus an ordinary ask per field it cannot read. */
export interface GuardTargets {
  paths: string[];
  asks: PathHit[];
}
/** Picks the path fields of a covered write tool; undefined for every other tool. */
export function guardTargets(call: Call): GuardTargets | undefined;
```

## HOW

- Covered tools: exact `Edit` and `Write` (`file_path`); for a name containing `__`, the segment after the **last** `__`: `edit_file`, `save_file`, `append_file`, `delete_this_file` (`file_path`), `delete_directory` (`dir_path`), `move_file` (`source_path`, `destination_path`), `github_issue_view` (`body_file`, optional). A name without `__` matches only `Edit`/`Write`.
- Field lookup uses own keys only (`Object.hasOwn`, `Object.entries`), never `obj[key]` with a computed key (`security/detect-object-injection`); the field table is a `Map`.
- `.dependency-cruiser.cjs`, adapted from the `builtin-profiles` pair:
  - `guards-imports-only-policy-and-paths`: `from` `^plugin/hooks/guards\\.ts$`, `to.pathNot` `^plugin/hooks/(policy|paths)\\.ts$`;
  - `guards-imports-only-types-from-policy`: `from` guards, `to: { path: "^plugin/hooks/policy\\.ts$", dependencyTypesNot: ["type-only"] }`.
- `vitest.config.ts`: add `plugin/hooks/guards.ts` to `coverage.include`.
- `.claude/CLAUDE.md` (Architecture rules, `test:coverage` row) and `docs/architecture/architecture.md`: `guards.ts` is pure, imports `paths.ts` at runtime and only types from `policy.ts`, uses no `$`.
- `tests/guards-fixtures.ts`: shared builders (`edit(path)`, `ws(tool, input)` for `mcp__mcp-workspace__<tool>`), used by all guard test files.

## ALGORITHM

```text
fields = toolName === "Edit"/"Write" ? ["file_path"] : name has "__" ? FIELDS.get(lastSegment) : undefined
if fields undefined -> undefined
if tool is github_issue_view and body_file is absent or null -> undefined
for each field (no early return): value a string -> paths.push(value)
  else -> asks.push({ path: field, result: { kind: "ask", message: `${tool} has no string ${field}: cannot check its path` } })
return { paths, asks }
```

The field asks are ordinary asks (rank 1, never converted while not set up). They do not stop the other fields from being checked: step 8 passes them into `checkPaths`, which ranks them with the string fields. A deny or "cannot verify" on a string field therefore beats a field ask, as the issue's precedence requires (deny, then cannot verify, then an ordinary ask, over all path fields).

## DATA

`{ paths: ["C:\\x\\a.ts"] }`, `{ paths: [source, destination] }`, or `{ paths: [destination], asks: [<ordinary ask for source_path>] }`; every result carries `asks` (empty when all fields are strings).

## Tests (first)

Every covered tool returns its field(s) with `asks: []`; a prefixed name `mcp__plugin_x_mcp-workspace__edit_file` is covered; `github_issue_view` with `body_file` covered, absent or `null` → `undefined`, a number → `paths: []` and one ordinary ask; `github_pr_view`, bare `edit_file`, `Read`, `Bash` → `undefined`; missing, `undefined` and non-string fields → one ordinary ask each in `asks`; `mcp__other__edit_file` without `file_path` → `paths: []` and one ordinary ask; a non-object `input` → one ordinary ask per field; `move_file` with a non-string `source_path` and `destination_path: ".claude/settings.json"` → `paths: [".claude/settings.json"]` and one ordinary ask for `source_path` (the resulting deny is pinned in step 14).
