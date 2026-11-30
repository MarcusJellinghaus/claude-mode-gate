# Step 4: `plugin/hooks/engine-version.ts`, the pure runtime classifier

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_4.md`) only. Steps 1 to 3 are done; `plugin.json` declares `>=2.1.326`. TDD: write `tests/engine-version.test.ts` and the repo-structure change first and see them fail, then the module and the gate configs, then the docs. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit. The module is not wired into `register.ts` yet (Step 6).

## WHERE

- New: `plugin/hooks/engine-version.ts`
- New: `tests/engine-version.test.ts`
- `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`, `vitest.config.ts`, `stryker.config.json`
- `.claude/CLAUDE.md`, `docs/architecture/architecture.md`, `docs/design.md` (Code structure)

## WHAT

```ts
// Pure: no imports, no `$`. Which Claude Code the mod accepts; the floor equals plugin.json's engines.
// A constant tuple, so the floor needs no parse and has no unreachable "floor unparsable" branch.
const FLOOR_CORE = [2, 1, 326] as const;
export const FLOOR = FLOOR_CORE.join(".");

interface EngineVersion {
  // not exported: the shape of $.session.version()'s answer that matters here
  version: string;
  base?: string;
}

export function versionPasses(found: EngineVersion | undefined): boolean;
export function versionWarning(found: EngineVersion | undefined): string;
```

## HOW

- No imports at all (not even types). `register.ts` passes `$.session.version()`'s result, which is structurally assignable.
- `.dependency-cruiser.cjs`: new rule `engine-version-is-pure`, `from: { path: "^plugin/hooks/engine-version\\.ts$" }, to: {}`, comment like `policy-is-pure`.
- `tests/repo-structure.test.ts`: turn "keeps policy.ts free of the `$` runtime and of imports" into an `it.each` over `plugin/hooks/policy.ts` and `plugin/hooks/engine-version.ts`.
- `vitest.config.ts` `coverage.include` and `stryker.config.json` `mutate`: add `plugin/hooks/engine-version.ts`.

## ALGORITHM

```text
core(text): m = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(text); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined
  (typed as `readonly [number, number, number] | undefined`)
versionPasses(found): if found undefined → false
  have = core(found.base ?? found.version)
  if have undefined → false
  const [major, minor, patch] = have; const [fMajor, fMinor, fPatch] = FLOOR_CORE
  if major !== fMajor → return major > fMajor
  if minor !== fMinor → return minor > fMinor
  return patch >= fPatch
versionWarning(found): `mode-gate: needs Claude Code ${FLOOR} or newer; this session runs ${found?.version ?? "unknown"}. Update Claude Code.`
```

Destructuring the fixed tuples gives plain `number`s, so the comparison compiles under `noUncheckedIndexedAccess` and passes `no-unnecessary-condition` (no index by a loop variable). Every branch is reachable from the test table: major above/below (`3.0.0`, `1.9.999`), minor above/below (`2.2.0`, `2.0.999`), patch above/equal/below.

## DATA

- `versionPasses` → `boolean`: `true` only at or above the floor.
- `versionWarning` → one line of text, starting `mode-gate: `.

## Tests (`tests/engine-version.test.ts`)

- `versionPasses` table: `undefined` → false; `{ version: "2.1.332", base: "2.1.332" }` → true; equal to `FLOOR` → true; `2.1.325` → false; `2.2.0`, `3.0.0`, `2.1.1000` → true; `2.0.999`, `1.9.999` → false; `-dev`: `{ version: "2.1.326-dev.20260920.t101500.sha1a2b3c4", base: "2.1.326-dev" }` → true, `base: "2.1.325-dev"` → false; absent `base`: `{ version: "2.1.330" }` → true, `{ version: "2.1.300" }` → false; `base` wins over `version`: `{ version: "9.9.9", base: "2.1.0" }` → false; unparsable: `{ version: "abc" }`, `{ version: "2.1" }`, `{ version: "2.1.326x" }` → false.
- `versionWarning`: names `found.version` and `FLOOR`; names `unknown` for `undefined`; starts with `mode-gate: `.
- Floor equality: read `plugin/.claude-plugin/plugin.json`; `expect(engines["claude-code"]).toBe(\`>=${FLOOR}\`)`.

## Docs

- `.claude/CLAUDE.md`:
  - Architecture rules: add "`plugin/hooks/engine-version.ts` is pure: it imports nothing and uses no `$`. It holds the Claude Code floor and the version check."
  - Commands table: `test:coverage` and `test:mutation` rows name the files they cover: `policy.ts`, `config.ts`, `commands.ts` and `engine-version.ts`.
- `docs/architecture/architecture.md`: a module table row for `plugin/hooks/engine-version.ts` ("The Claude Code floor and the pure version check `register.ts` runs at `session.start`") and the same rule in Rules.
- `docs/design.md`, Code structure: a bullet for `engine-version.ts` (pure, the floor that equals `plugin.json`'s, `versionPasses` and the warning text; same gates as `guards.ts`). Add it to the Repo layout `hooks/` list.
- No CHANGELOG line: nothing calls the module yet (Step 6 adds it).

## Commit

`feat(hooks): add engine-version.ts, a pure check of the Claude Code version against the floor`
Paths: `plugin/hooks/engine-version.ts`, `tests/engine-version.test.ts`, `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`, `vitest.config.ts`, `stryker.config.json`, `.claude/CLAUDE.md`, `docs/architecture/architecture.md`, `docs/design.md`.
