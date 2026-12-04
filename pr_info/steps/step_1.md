# Step 1: `explain.ts` argument parsing, with its gates

## LLM prompt

Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_1.md`), then implement step 1 only. Work test-first: write `tests/explain-parse.test.ts`, see it fail, then write `plugin/hooks/explain.ts` with `parseExplainArgs`. Add the coverage entry, the two cruiser rules and the repo-structure row in the same commit. Use the `mcp__mcp-workspace__*` tools for files and git. Run `npm run format`, then `npm run check`; when it passes, commit with `git_commit` (explicit `paths`, message `feat(hooks): parse /gate-explain arguments`) and `git_push`. If a write to `vitest.config.ts` or `.dependency-cruiser.cjs` is refused by a guard, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- New: `plugin/hooks/explain.ts`
- New: `tests/explain-parse.test.ts`
- Modify: `vitest.config.ts`, `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`

## WHAT

```ts
// plugin/hooks/explain.ts
import type { Call } from "./policy";

type Parsed = { call: Call } | { usage: string }; // not exported

/** Turns the raw /gate-explain argument text into the call to dry-run, or the usage text when it names none. */
export function parseExplainArgs(args: string): Parsed;
```

Private constant `USAGE`, for example:
`Usage: /gate-explain [--agent <id>] <tool> <input>. For Bash the input is the command; for any other tool a JSON object.`

## ALGORITHM

```text
rest = args; agentId = undefined
if rest === "--agent" or rest starts with "--agent ":
    after = rest after "--agent "; id = text before the next " " (all of it if none)
    if id === "" -> usage;  agentId = id;  rest = after the id and one space ("" if none)
tool = rest before the first " " (all of it if none); input = rest after that one space ("" if none)
if tool === "" -> usage
if tool === "Bash" -> call { toolName: "Bash", input: { command: input } }   // raw, unmodified
else JSON.parse(input) in try; not a plain object (null, array, primitive) or throws -> usage
     else call { toolName: tool, input: parsed }; add agentId when set
```

## DATA

- `{ call: { toolName: "Bash", input: { command: "git  status" } } }` for `Bash git  status`.
- `{ call: { toolName: "Edit", input: { file_path: "src/x.ts" }, agentId: "a1" } }` for `--agent a1 Edit {"file_path": "src/x.ts"}`.
- `{ usage: USAGE }` for every invalid input.
- `agentId` is set only when given (`exactOptionalPropertyTypes`: spread it in, never assign `undefined`).

## Tests first (`tests/explain-parse.test.ts`)

- `Bash git  status` (two spaces) → command `git  status`.
- `Bash   x  ` → command `  x  `: only the one separating space is removed; leading and trailing spaces are kept.
- `Bash` alone → command `""`.
- `Bash gh issue edit 1 && rm -rf .` → command kept verbatim.
- `--agent a1 Bash git status` → `agentId: "a1"`, command `git status`.
- `mcp__mcp-workspace__edit_file {"file_path": ".claude/settings.json"}` → input object.
- Usage, table rows: `""`, `--agent`, `--agent ` (empty id), `--agent a1`, `--agent a1 ` (no tool), `Edit` (missing JSON), `Edit {bad`, `Edit []`, `Edit null`, `Edit 5`, `Edit "s"`.
- Result without `--agent` has no `agentId` key.

## HOW (gates, same commit)

- `vitest.config.ts`: add `"plugin/hooks/explain.ts"` to `coverage.include`.
- `.dependency-cruiser.cjs`: copy the `assignment-imports-only-policy` / `assignment-imports-only-types` pair, renamed `explain-imports-only-policy` (comment: "explain.ts is pure: it may import only types from policy.ts.") and `explain-imports-only-types`, path `^plugin/hooks/explain\\.ts$`.
- `tests/repo-structure.test.ts`: add a row like the `assignment.ts` one: "keeps plugin/hooks/explain.ts free of the `$` runtime and of runtime imports".
- Doc comment on the export must pass the jsdoc rules, `informative-docs` included (do not repeat the function name).
