# Step 2: metacharacter warning in `validateConfig`

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_2.md`, and implement step 2 only.
> TDD: first add the failing rows to `tests/config-validate.test.ts` and `tests/commands-check.test.ts`, then implement the warning in `plugin/hooks/config.ts`.
> This changes behaviour, so update `README.md` and `CHANGELOG.md` in the same commit.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(config): warn on allow rules with a shell metacharacter`.

## WHERE

- `plugin/hooks/config.ts` (modify `checkEntry`, add an export)
- `tests/config-validate.test.ts`, `tests/commands-check.test.ts` (new rows)
- `README.md`, `CHANGELOG.md`

## WHAT

```ts
/** Warning for an allow rule holding a Bash metacharacter: decide never matches such a rule. */
export const METACHARACTER_WARNING =
  "Allow rule contains a shell metacharacter; allow rules never match a command with one, so it has no effect.";
```

## HOW

- Import `BASH_METACHARACTERS` from `./policy` at runtime. `config.ts` already imports `decide` at runtime, and the cruiser rule allows `policy.ts`.
- In `checkEntry`, after the over-broad check and only for `list === "allow"`, raise a warning (never an error). The rule is kept.

## ALGORITHM

```text
parsed = parseRule(entry)                              // existing
if list == "allow" and parsed.rule.kind != "whole"
   and BASH_METACHARACTERS.some(m => parsed.rule.arg.includes(m)):
     issue("warning", path, METACHARACTER_WARNING)
return the rule as before
```

## Tests

| Where                     | Case                                                                  | Expectation                                           |
| ------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------- |
| `config-validate.test.ts` | `baseline.allow: ["Bash(npm test && x)"]`                             | one warning, `METACHARACTER_WARNING`, no error        |
| `config-validate.test.ts` | `baseline.ask: ["Bash(a                                               | b)"]`, `deny` the same                                | no metacharacter warning |
| `config-validate.test.ts` | `baseline.allow: ["Bash(npm run check)"]`                             | no warning                                            |
| `config-validate.test.ts` | `profiles.p.allow` with `;`                                           | the warning at `profiles.p.allow[0]`                  |
| `commands-check.test.ts`  | `loadConfig` of such a user file, then `checkReport` and `statusText` | both texts contain a `Warning:` line with the message |
| `commands-check.test.ts`  | the same allow in `.mode-gate.json`                                   | the proposal warnings contain it                      |

Check that `tests/example-config.test.ts` and the built-in profile still have no new warning.

## Docs

- **README:** one sentence where `/gate-check` is described. An allow rule containing a shell metacharacter now gets a warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings, because such a rule never matches.
- **CHANGELOG:** one bullet under Unreleased.

## DATA

The issue shape is unchanged: `{ severity: "warning", source, path, message }`.
