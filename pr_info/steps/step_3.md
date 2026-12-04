# Step 3: `replaceConfig` in `commands.ts`

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_3.md`, and implement step 3 only.
> TDD: add the failing rows to `tests/commands-state.test.ts` first, then the function.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(commands): add replaceConfig for /gate-setup's reload`.

## WHERE

- `plugin/hooks/commands.ts` (new export, placed next to `withConfig`)
- `tests/commands-state.test.ts` (new rows)

## WHAT

```ts
/**
 * Stores a freshly loaded config over the stored one, for /gate-setup after it wrote the file.
 * Always a new object, so transact writes and the band redraws.
 */
export function replaceConfig(gate: GateState | undefined, config: LoadResult): LoadedGate;
```

## ALGORITHM

```text
return { ...(gate ?? initial()), config }
```

## HOW

- `register.ts` calls it inside `transact` (step 12). Until then only the tests use it, and knip accepts test-only use.
- `withConfig` and `start` stay as they are: neither can replace a stored config.

## Tests

| Case                                                                                     | Expectation                                    |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `gate` undefined                                                                         | `{ active: [], started: false, config }`       |
| a gate with a stored not-set-up config, `active`, `headless`, `versionOk`, `assignments` | config replaced, every other key kept          |
| the same config object passed again                                                      | the result `!==` the input gate (a new object) |

## DATA

Returns a `LoadedGate`.
