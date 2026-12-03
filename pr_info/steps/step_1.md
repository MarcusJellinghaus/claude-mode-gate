# Step 1 — Move `isAbsolutePath` and `joinPath` into `paths.ts`

## LLM prompt

Read `pr_info/steps/summary.md`, `.claude/knowledge_base/refactoring_principles.md` and this file. Implement step 1 only: a pure move with no behaviour change. Move the tests first, then the code, keep every test green. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `refactor(hooks): move path helpers into paths.ts`.

## WHERE

- New: `plugin/hooks/paths.ts`, `tests/paths.test.ts`
- Changed: `plugin/hooks/config.ts`, `tests/config-paths.test.ts`, `.dependency-cruiser.cjs`, `vitest.config.ts`, `tests/repo-structure.test.ts`, `.claude/CLAUDE.md`, `docs/architecture/architecture.md`

## WHAT

```ts
// plugin/hooks/paths.ts — moved verbatim, doc comments kept
export function isAbsolutePath(p: string): boolean;
export function joinPath(base: string, child: string): string;
```

`ABSOLUTE_PATHS` moves with them. `config.ts` imports both from `./paths` and does **not** re-export them (knip).

## HOW

- `tests/paths.test.ts`: the `isAbsolutePath` and `joinPath` `describe` blocks, moved from `tests/config-paths.test.ts`, which keeps `resolveConfigPath` and `trustedEnv`.
- `.dependency-cruiser.cjs`:
  - new rule `paths-is-pure` (copy of `policy-is-pure`, `from.path` `^plugin/hooks/paths\\.ts$`, `to: {}`);
  - `config-imports-only-its-modules`: `pathNot` `^plugin/hooks/(builtin-profiles|policy|paths)\\.ts$`, comment updated.
- `vitest.config.ts`: add `plugin/hooks/paths.ts` to `coverage.include`.
- `tests/repo-structure.test.ts`: add `plugin/hooks/paths.ts` to the "free of the `$` runtime and of imports" `it.each`. Comments in `paths.ts` must not spell `$.ui`, `$.state`, `$.store` or `$.on`.
- `.claude/CLAUDE.md` (Architecture rules, `test:coverage` row) and `docs/architecture/architecture.md` (module table, Rules): `paths.ts` is pure and imports nothing; `config.ts` may import `policy.ts`, `builtin-profiles.ts` and `paths.ts`.

## ALGORITHM

None (move only).

## DATA

Unchanged.

## Done when

All moved tests pass from their new file, `npm run arch` and `npm run deadcode` pass, `npm run check` is green.
