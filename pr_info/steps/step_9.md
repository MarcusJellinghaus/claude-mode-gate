# Step 9: the `add` plan

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_9.md`, and implement step 9 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then extend `plugin/hooks/setup.ts`.
> `add` parses `input.fileText` itself. It never rebuilds the file from the `loadConfig` result.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): add a repo profile and new asks to an existing config`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts`

## WHAT (internal)

```ts
const BOM = String.fromCodePoint(0xfeff); // first used here; config.ts keeps its own private
function planAdd(c: Collected, name: string, explicitName: boolean, fileText: string): Plan;
```

`Plan` is `{ file: unknown; leftOut: LeftOut[]; removed: string[]; skipped: boolean; nothingToAdd: boolean; warnings: string[]; notes: string[] }`, shared with `planWrite`.

## ALGORITHM

```text
parsed = JSON.parse(strip BOM(fileText)); base = parsed.baseline ?? {}; old = { allow, ask, deny } = string arrays or []
oldRules = parseRule of each old entry (valid: the load succeeded)
newAsks = c.asks minus samePattern(old.ask) ; minus samePattern(old.deny) (dropped: the deny already wins)
removed = old.allow entries samePattern any newAsk ; keptAllow = old.allow minus removed
skipped = Object.hasOwn(parsed.profiles ?? {}, name); profile = c.profileAllows minus samePattern(old.ask ∪ newAsks ∪ keptAllow) minus narrowed
warnings += keptAllow entries an inexpressible ask narrows ("existing allow <raw> is narrowed by <ask>")
nothingToAdd = newAsks empty && (skipped || profile empty)
file = { ...parsed, [baseline only if newAsks: { ...base, ask: [...old.ask, ...newAsks], allow only if removed: keptAllow }], [profiles only if added: fromEntries([...entries(parsed.profiles ?? {}), [name, profile]])] }
```

## HOW

- **Seen sets:** `add` uses the same `keepFirst` and `samePattern` helpers as `planWrite`, but seeds `seen` from the existing baseline.
- **Allows `add` imports:** it never imports `user` or `policy` allows. Their asks count, as part of `c.asks`.
- **Names:** a default name equal to a built-in gets the `project-` prefix; an explicit built-in name refuses. Both rules come from step 5's `profileName`. A name already in `parsed.profiles` is skipped, and the preview says "profile <name> exists and is skipped".
- **Untouched keys:** do not add `baseline`, `baseline.allow` or `profiles` keys that were absent and unchanged. The parsed new file must equal the old one plus the additions, minus the removed allows.
- **Output:** `JSON.stringify(file, null, 2) + "\n"`. The preview says the formatting (indentation, CRLF, BOM) is not kept and that duplicate JSON keys collapse.
- **Rendered lines:** the removed allows (`Removed from baseline.allow: <raw> (an imported ask has the same pattern)`), the skipped profile and the warnings.
- **Preview while set up:** it shows only what `add` would change: the asks it would append, the new profile with its allows (or the skipped-profile line), the removed allows, the left-out list, the warnings and the notes. It never prints the full existing config. When `nothingToAdd` is true it says "nothing to add" with exit 0; `add` refuses with exit 1.
- **`add` and `write` output:** the same change lines, then the full file text they wrote. Only these acting results print the full file.

## Tests

| Case                                                                                | Expectation                                                                                                       |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| existing file `{ baseline: { allow: ["Read"] } }`; `local` allow `Bash(npm test)`   | new file = old + `profiles.<name>`; `Read` untouched                                                              |
| `project` ask `Bash(git push --force *)`, not in the file                           | appended to `baseline.ask`                                                                                        |
| `user` ask not yet in the file                                                      | appended                                                                                                          |
| ask already in `baseline.ask` (other spelling `:*`)                                 | not appended                                                                                                      |
| existing `baseline.allow: ["Bash(git push:*)"]`, new ask `Bash(git push *)`         | allow removed, listed; ask appended                                                                               |
| existing `baseline.deny: ["Bash(rm *)"]`, new ask `Bash(rm *)`                      | ask not appended                                                                                                  |
| `add claude-mode-gate` with that profile already in the file                        | profile skipped, preview says so; new asks still appended; old profile unchanged                                  |
| profile exists and no new asks                                                      | `add` refuses "nothing to add", exit 1, no `write`; preview exit 0                                                |
| no repo allows, no new asks                                                         | refuses "nothing to add"                                                                                          |
| profile allow equal to an existing baseline allow                                   | not repeated                                                                                                      |
| new-profile allow narrowed by an inexpressible `user` ask                           | dropped, listed                                                                                                   |
| existing baseline allow narrowed by an inexpressible ask                            | kept, a warning line                                                                                              |
| file with a BOM and CRLF                                                            | parsed; output written without the BOM                                                                            |
| `add git-write`                                                                     | refused; default root `/a/git-write` gives `project-git-write`                                                    |
| second pass with `add`                                                              | existing warnings (e.g. a bare `mcp__s` already in the file) appear under the whole-file heading                  |
| `JSON.parse(write.text)` vs old                                                     | equals old + profile + asks − removed allows (`toEqual`)                                                          |
| `write`/`add` text                                                                  | contains `write.text` exactly                                                                                     |
| preview while set up, file `{ baseline: { allow: ["Read"] } }`, new ask and profile | lists the new ask and the profile's allows; does not list the existing `Read` allow or contain the full file text |
| preview while set up, an existing allow removed for a new ask                       | lists the removed allow                                                                                           |
