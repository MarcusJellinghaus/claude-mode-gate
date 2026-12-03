# Step 2: jsdoc rules in `eslint.config.js`, with their test and docs

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_2.md` exactly. Test first: write `tests/eslint-jsdoc.test.ts` and see it fail. Then add the explicit jsdoc rule list to the existing `plugin/hooks/**/*.ts` block in `eslint.config.js` and make the test pass. Fix any doc comment that `npm run lint` reports in `plugin/hooks/`. Add one line to `CHANGELOG.md`, and make the three edits to `.claude/CLAUDE.md` and the one to `docs/design.md` in Part D. Run `npm run format`, then `npm run check`, then make one commit with `git_commit` and explicit `paths`.

## Precondition

`node_modules/eslint-plugin-jsdoc/package.json` exists. If it is missing, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- New: `tests/eslint-jsdoc.test.ts`
- Modified:
  - `eslint.config.js`: the existing block with `files: ["plugin/hooks/**/*.ts"], plugins: { jsdoc }`;
  - `plugin/hooks/*.ts`: only if lint reports a doc comment;
  - `CHANGELOG.md`;
  - `.claude/CLAUDE.md`;
  - `docs/design.md`.

## Part A: the test, written first

### HOW

- **Imports:**
  - `import { ESLint } from "eslint";`
  - `import tseslint from "typescript-eslint";`
  - `import { beforeAll, describe, expect, it } from "vitest";`
- **One `ESLint` instance**, created in `beforeAll`:

  ```ts
  new ESLint({
    cwd: process.cwd(),
    ruleFilter: ({ ruleId }) => ruleId.startsWith("jsdoc/"),
    overrideConfig: tseslint.configs.disableTypeChecked,
  });
  ```

  - **Type mismatch:** if `tsc` rejects `overrideConfig`'s type, cast it narrowly: `as ESLint.Options["overrideConfig"]`.
  - **Wrong severities:** if `calculateConfigForFile` on this instance doesn't return the jsdoc severities, use a second plain `new ESLint({ cwd: process.cwd() })` for the scope part.

- **Timeout:** `const TIMEOUT = 30_000;`, passed as the last argument to `beforeAll`, each `it` and `it.each`. vitest's default of 5 s is too short for ESLint start-up.
- **Snippets:** `lintText(snippet, { filePath: "plugin/hooks/snippet.ts" })`. The file doesn't exist on disk, which is why type-aware parsing is off.

### WHAT

```ts
// Severity of each jsdoc rule in a computed config; ESLint reports severities as numbers.
// Takes unknown: calculateConfigForFile returns Promise<any>, and an `any` argument to a typed
// parameter fails @typescript-eslint/no-unsafe-argument in `npm run lint`.
function jsdocSeverities(config: unknown): unknown[];
// Rule ids reported for a snippet linted as a file under plugin/hooks/.
async function reportedRules(snippet: string): Promise<string[]>;
```

### ALGORITHM

```text
jsdocSeverities: if config is not a non-null object with a "rules" key whose value is a
                 non-null object: return []
                 entries of Object.entries(rules as Record<string, unknown>) whose key starts with "jsdoc/"
                 -> Array.isArray(value) ? (value as unknown[])[0] : value
                 (Array.isArray narrows to any[], so the cast keeps the element unknown; no `any` escapes)
                 the scope tests compare these unknown values with numbers (=== 0, === 2)
scope (on):  severities of calculateConfigForFile("plugin/hooks/x.ts") are non-empty, each 0 or 2,
             and "jsdoc/require-jsdoc" is 2
scope (off): for "scripts/x.mjs", "tests/x.test.ts", "plugin/tests/x.ts", "plugin/types/index.d.ts":
             every severity is 0 (an absent key counts as off, so an empty list passes)
reportedRules: (await lintText(...))[0].messages -> ruleId (drop null)
behaviour: it.each(rows) -> expected undefined ? toEqual([]) : toContain(expected)
```

### DATA: behaviour table

The rows are `[name, snippet, expected rule id | undefined]`. Each snippet is otherwise clean, so only the flaw under test can report.

| Case                               | Snippet                                                                                                                                | Expected                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| function without doc               | `export function twice(n: number): number { return n * 2; }`                                                                           | `jsdoc/require-jsdoc`       |
| type alias without doc             | `export type Mode = "a" \| "b";`                                                                                                       | `jsdoc/require-jsdoc`       |
| interface without doc              | `export interface Shape { x: number }`                                                                                                 | `jsdoc/require-jsdoc`       |
| arrow constant without doc         | `export const run = (): number => 1;`                                                                                                  | `jsdoc/require-jsdoc`       |
| plain constant without doc         | `export const LIMIT = 3;`                                                                                                              | `jsdoc/require-jsdoc`       |
| empty block above interface        | `/** */\nexport interface Shape { x: number }`                                                                                         | `jsdoc/require-description` |
| empty block above constant         | `/** */\nexport const LIMIT = 3;`                                                                                                      | `jsdoc/require-description` |
| empty block                        | `/** */\nexport function twice(n: number): number { return n * 2; }`                                                                   | `jsdoc/no-blank-blocks`     |
| PascalCase name restated           | `/** Gate state. */\nexport interface GateState { active: string[] }`                                                                  | `jsdoc/informative-docs`    |
| camelCase name restated            | `/** Load config. */\nexport function loadConfig(): number { return 1; }`                                                              | `jsdoc/informative-docs`    |
| `{type}` on `@param`               | `/**\n * Doubles a count.\n * @param {number} n The count to double.\n */\nexport function twice(n: number): number { return n * 2; }` | `jsdoc/no-types`            |
| `@type` tag                        | `/**\n * Allowed modes.\n * @type {string[]}\n */\nexport const MODES = ["a"];`                                                        | `jsdoc/check-tag-names`     |
| `@typedef` tag                     | `/**\n * Allowed shapes.\n * @typedef {object} Shape\n */\nexport interface Shape { x: number }`                                       | `jsdoc/check-tag-names`     |
| `@param` names a missing parameter | `/**\n * Doubles a count.\n * @param m The count to double.\n */\nexport function twice(n: number): number { return n * 2; }`          | `jsdoc/check-param-names`   |
| non-exported function without doc  | `function helper(): number { return 1; }`                                                                                              | `undefined`                 |
| documented export without tags     | `/** Doubles a count for the retry budget. */\nexport function twice(n: number): number { return n * 2; }`                             | `undefined`                 |

If a failing row is reported under a different jsdoc rule than expected, read that rule's source under `node_modules/eslint-plugin-jsdoc/`. Then fix the snippet so it shows the intended flaw. Don't loosen the assertion.

Before Part B, run `npm run test -- tests/eslint-jsdoc.test.ts`. The scope test and every failing row must fail.

## Part B: the rules

### HOW

Replace the prep comment of the existing block. The plugin import and the block's position stay as they are.

```js
{
  // Listed rule by rule, not spread from a preset, so a plugin release cannot switch rules on.
  files: ["plugin/hooks/**/*.ts"],
  plugins: { jsdoc },
  rules: {
    "jsdoc/require-jsdoc": [
      "error",
      {
        publicOnly: true,
        enableFixer: false,
        contexts: [
          "ExportNamedDeclaration > TSInterfaceDeclaration",
          "ExportNamedDeclaration > TSTypeAliasDeclaration",
          "ExportNamedDeclaration > VariableDeclaration",
        ],
      },
    ],
    "jsdoc/require-description": ["error", { contexts: ["any"] }],
    "jsdoc/no-blank-blocks": "error",
    "jsdoc/informative-docs": "error",
    "jsdoc/no-types": "error",
    "jsdoc/check-param-names": "error",
    "jsdoc/check-tag-names": ["error", { typed: true }],
  },
},
```

- Leave `require.ArrowFunctionExpression` unset (default off). It would report `register` twice.
- Don't set `exemptOverloadedImplementations`. The default `skipInterveningOverloadedDeclarations: true` lets one comment above `catchAction`'s first overload cover it.

Then:

1. Run `npm run test -- tests/eslint-jsdoc.test.ts`. It must pass.
2. Run `npm run lint`. If it reports in `plugin/hooks/`, fix the doc comment:
   - reword a name-only description;
   - move a comment so it ends directly above its declaration.

   Never add a suppression for a missing or name-only doc comment.

## Part C: `CHANGELOG.md`

Add one line at the top of `## Unreleased`:

```markdown
- `npm run lint` requires a `/** */` doc comment with a meaningful description on every exported declaration in `plugin/hooks/` (eslint-plugin-jsdoc, rules listed in `eslint.config.js`); types in JSDoc are rejected there. `scripts/`, `tests/`, `plugin/tests/` and `plugin/types/` are not checked. `tests/eslint-jsdoc.test.ts` proves the scope and the rules.
```

## Part D: `.claude/CLAUDE.md` and `docs/design.md`

Make the edits with `edit_file`. `npm run docs:lint` and `npm run check:docs`, both run by `npm run check`, check them. `npm run format` (Prettier) may re-pad the Commands table in `.claude/CLAUDE.md`; keep its result.

1. **`.claude/CLAUDE.md`, Commands table, `npm run lint` row.** Old cell text:

   ```markdown
   ESLint, type-aware `strictTypeChecked` rules and eslint-plugin-security's recommended rules; any warning fails
   ```

   New cell text:

   ```markdown
   ESLint, type-aware `strictTypeChecked` rules, eslint-plugin-security's recommended rules and eslint-plugin-jsdoc's doc-comment rules on the exports of `plugin/hooks/`; any warning fails
   ```

2. **`.claude/CLAUDE.md`, Testing strategy item 1 (Static analysis).** Add this sentence after the one ending "non-exhaustive `switch` statements over verdicts or modes.":

   ```markdown
   eslint-plugin-jsdoc requires a `/** */` doc comment with a meaningful description on every export in `plugin/hooks/` and rejects types in JSDoc.
   ```

3. **`.claude/CLAUDE.md`, Principles.** Add this bullet after the **Clean code.** bullet:

   ```markdown
   - **Doc comments.** Exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why; `npm run lint` enforces it.
   ```

4. **`docs/design.md`, "Working principles".** Add this bullet after the "Clean code:" bullet:

   ```markdown
   - Doc comments: exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why.
   ```

## Check before committing

1. Delete any `.scratch/*.ts` probe you wrote.
2. Run `npm run format`, then `npm run check`. It must pass, including `deadcode` (knip) and `arch`.
3. `git diff` shows no change to `package.json` or `package-lock.json`.

## Commit

`build(lint): require doc comments on the exported API of plugin/hooks (#70)`

Paths: `tests/eslint-jsdoc.test.ts`, `eslint.config.js`, `CHANGELOG.md`, `.claude/CLAUDE.md`, `docs/design.md`, and any `plugin/hooks/*.ts` you fixed.
