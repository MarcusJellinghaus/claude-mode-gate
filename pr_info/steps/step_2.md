# Step 2: `.mode-gate.json` asks in every mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 2 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

A write through a covered write tool to the project's `.mode-gate.json` asks. Guard asks come before allow rules in `decide`, so no profile allow lifts it; the headless rule turns it into a deny. The file name is shared through `paths.ts`, because `guards.ts` may not import `config.ts`.

Until step 5, a session without a user file still drops guard asks (`notSetUpDecision`); that is expected and changes in step 5.

## WHERE

- `plugin/hooks/paths.ts` — new export.
- `plugin/hooks/guards.ts` — new entry.
- `plugin/hooks/config.ts` — use the shared name instead of its private `PROJECT_FILE`.
- Tests: `tests/guards.test.ts` (or `tests/guards-fixtures.ts`), `tests/guards-containment.test.ts` if the entry count is pinned, `tests/paths.test.ts` if exports are pinned, `plugin/tests/guard-hooks.test.ts` (one kit row).
- `README.md` (protected paths list), `CHANGELOG.md`.

## WHAT

```ts
// paths.ts
/** File name of a project's proposal file, shared by the loader and the path guard. */
export const PROJECT_FILE_NAME = ".mode-gate.json";

// guards.ts
const PROJECT_FILE_ASK = approve(PROJECT_FILE_NAME, "it holds the repo's mode-gate profiles");
// ENTRIES gains: { base: "project", at: [PROJECT_FILE_NAME], result: PROJECT_FILE_ASK }
```

Keep `PROJECT_FILE_ASK` as a named constant: step 4 keeps it by identity in native mode.

## HOW

- `config.ts`: `import { isAbsolutePath, joinPath, PROJECT_FILE_NAME } from "./paths"`; delete `const PROJECT_FILE`.
- `guards.ts`: `import { ..., PROJECT_FILE_NAME } from "./paths"` (allowed runtime import).

## ALGORITHM

None beyond the table entry; `checkPaths` ranks it as an ordinary ask (rank 1).

## DATA

`checkPaths` returns `{ result: { kind: "ask", message: ".mode-gate.json needs approval: it holds the repo's mode-gate profiles" }, path }` for such a write.

## Tests (write first)

- `checkPaths` on `edit_file`/`save_file`/`Write` of `<root>/.mode-gate.json` → that ask; under `cwd` and `MCP_CODER_PROJECT_DIR` too.
- `move_file` with `destination_path: ".mode-gate.json"` → ask.
- `delete_directory` on the project root still reports its strongest hit (containment).
- Through `decide` (mod mode): the guard ask with an active allow for the tool → ask (`guard`).
- Kit (`plugin/tests/guard-hooks.test.ts`): a set-up session's `save_file` of `.mode-gate.json` asks; headless (`approver` absent) → deny.

## Checks and commit

`npm run format`, `npm run check`.

README: add `.mode-gate.json` to the asked paths. CHANGELOG (Unreleased): "Writes to the project's `.mode-gate.json` through the covered write tools ask (a deny in headless runs); a profile allow does not lift it."

Commit: `feat(guards): ask before writes to .mode-gate.json`
