# Step 1: `config.ts` exports for `setup.ts`

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_1.md`, and implement step 1 only.
> TDD: write the tests in `tests/config-exports.test.ts` first and see them fail, then add the exports.
> Behaviour must not change: every existing test stays green.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(config): export the helpers /gate-setup needs`.

## WHERE

- `plugin/hooks/config.ts` (modify)
- `tests/config-exports.test.ts` (new)

## WHAT

Each export below gets a `/** */` comment that passes `jsdoc/informative-docs`.

```ts
/** … */ export const OVER_BROAD_ERROR = "…"; // the existing private constant, now exported
/** … */ export const OVER_BROAD_WARNING = "…"; // ditto
/** … */ export function isValidProfileName(name: string): boolean; // existing, exported
/** … */ export function profileNameMessage(name: string): string; // text moved out of checkProfile
/** … */ export function samePattern(a: Rule, b: Rule): boolean; // patternKey(a) === patternKey(b)
/** … */ export const BUILTIN_PROFILE_NAMES: readonly string[] = Object.keys(builtinProfiles);
```

## HOW

- Move the inline message in `checkProfile` into `profileNameMessage(name)`. The text stays identical: `Profile name "${name}" must be lowercase letters, digits and hyphens, start with a letter, and not be reserved.` `checkProfile` calls the new function.
- `RESERVED_NAMES` stays a private const: `isValidProfileName` already applies it, and nothing else imports it, so exporting it would fail `npm run deadcode`.
- `samePattern` wraps the private `patternKey`, which stays private.
- `BUILTIN_PROFILE_NAMES` uses the `builtinProfiles` import that `config.ts` already has.

## Tests (`tests/config-exports.test.ts`)

| Case                                                                  | Expectation                                                           |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `samePattern` of `Bash(git push:*)` and `Bash(git push *)`            | true (rules built with `parseRule`)                                   |
| `samePattern` of exact `Bash(git push)` and prefix `Bash(git push *)` | false                                                                 |
| `samePattern` of `Read` and `Read`                                    | true; `Read` and `Edit` false                                         |
| `isValidProfileName`                                                  | `git-write` true; `Git`, `1x`, `all`, `baseline`, `constructor` false |
| `profileNameMessage("X")`                                             | equals the message `validateConfig` reports for profile `X`           |
| `BUILTIN_PROFILE_NAMES`                                               | `["git-write"]`                                                       |
| `OVER_BROAD_ERROR`                                                    | the message `validateConfig` gives `baseline.allow: ["Bash"]`         |
| `OVER_BROAD_WARNING`                                                  | the message for `baseline.allow: ["mcp__s"]`                          |

## DATA

There is no new data structure.
