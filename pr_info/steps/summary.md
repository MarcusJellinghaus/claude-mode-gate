# Summary: enforce doc comments on the exported API of `plugin/hooks` (#70)

## Goal

Every exported declaration in `plugin/hooks/` carries a `/** */` doc comment with a meaningful description, enforced by the existing `npm run lint` through `eslint-plugin-jsdoc`.

The prep commit e4aa2d7 already installed `eslint-plugin-jsdoc` 65.6.3 and registered it in `eslint.config.js` for `plugin/hooks/**/*.ts` with no rules. What remains is the doc comments, the rules with their test, and the docs.

## Architectural and design changes

- **No new gate.** The rules join the existing `jsdoc` block of `eslint.config.js` and run inside `npm run lint`. Nothing changes in the npm scripts, CI jobs, allow rules, agent Bash guard, knip config or `package-lock.json`.
- **Rule set, listed explicitly.** Every rule is `"error"`. None is spread from the plugin's preset, so a plugin release cannot switch on new rules.
  - `jsdoc/require-jsdoc`: `publicOnly: true`, `enableFixer: false`, plus contexts for exported interfaces, type aliases and variable declarations. Exported functions are covered by the default `FunctionDeclaration`.
  - `jsdoc/require-description` with `contexts: ["any"]`, so an empty block fails on interfaces and constants too.
  - `jsdoc/no-blank-blocks`, `jsdoc/informative-docs`, `jsdoc/no-types`, `jsdoc/check-param-names`.
  - `jsdoc/check-tag-names` with `typed: true`: TypeScript holds the types, so JSDoc must not.
- **Scope.** The rules apply to `plugin/hooks/**/*.ts` only. `scripts/`, `tests/`, `plugin/tests/` and `plugin/types/index.d.ts` are untouched by them. The JSDoc types in `scripts/*.mjs` stay valid because `typecheck` reads them.
- **Comment style.** Each export gets a short `/** */` saying what it is for and, where not obvious, why. An existing `//` comment directly above an export is converted, not duplicated. The file headers of `policy.ts`, `commands.ts` (first sentence), `engine-version.ts` (line 1), `gate.ts` and `register.ts` stay `//` headers.
- **Module structure.** Unchanged. Only comments change in `plugin/hooks/`: no code, imports or exports.
- **Test.** One new vitest file proves the scope through `calculateConfigForFile` and the behaviour through `lintText` on small snippets, with type-aware parsing off.

## Files

Created:

- `tests/eslint-jsdoc.test.ts`

Modified:

- `plugin/hooks/policy.ts`, `plugin/hooks/commands.ts`, `plugin/hooks/config.ts`, `plugin/hooks/gate.ts`, `plugin/hooks/engine-version.ts`, `plugin/hooks/builtin-profiles.ts`, `plugin/hooks/register.ts`: doc comments only
- `eslint.config.js`: the rule list in the existing `jsdoc` block
- `CHANGELOG.md`: one line
- `.claude/CLAUDE.md`: the Commands `lint` row, Testing strategy item 1, one Principles line
- `docs/design.md`: one line under "Working principles"

Not modified: `package.json`, `package-lock.json`, `knip.json`, `README.md` (it does not document the lint gates), `scripts/`, `plugin/types/`.

## Steps

Each step is one commit, and `npm run check` passes after each.

1. `step_1.md`: doc comments on every export in `plugin/hooks/`. This comes first so that step 2's rules land green.
2. `step_2.md`: the test, the rules in `eslint.config.js`, any doc-comment fixes `npm run lint` reports, the `CHANGELOG.md` line, and the `.claude/CLAUDE.md` and `docs/design.md` edits, so the rule and its docs ship in one commit.

## Constraints (all steps)

- Precondition: `node_modules/eslint-plugin-jsdoc/package.json` exists. `eslint.config.js` imports the plugin, so `npm run lint` cannot run without it. If it is missing, write one line to `pr_info/.blocked.txt` and stop. Never run `npm install` or `npm ci`, and never edit `package-lock.json`.
- Leave the `lint` script unchanged: `tests/check.test.ts` pins its text.
- No doc comment in `register.ts` may contain `on("` or `on('`: `scripts/check-gating-catch.mjs` scans the file as text.
- A suppression is inline and names the rule and a reason.
- `.scratch/` is linted: delete any `.ts` probe there before `npm run check`.
- Before each commit, run `npm run format`, then `npm run check`, then `git_commit` with explicit `paths`. Use conventional commit messages with no attribution footer.
- Do not edit `pr_info/TASK_TRACKER.md`.
