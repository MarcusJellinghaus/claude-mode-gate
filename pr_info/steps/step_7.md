# Step 7: asks into the baseline, same-pattern filter, duplicates, families and broad repo asks

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_7.md`, and implement step 7 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then extend `plugin/hooks/setup.ts`.
> Every pattern comparison uses `samePattern` from `config.ts`.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): import expressible asks into the baseline`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts`

## WHAT (internal)

```ts
const FAMILIES: readonly (readonly string[])[] = [
  ["Edit", "Write", "NotebookEdit"],
  ["Read", "Grep", "Glob"],
];
function expandAsk(rule: Rule): string[]; // whole-tool Edit -> Edit, Write, NotebookEdit; Read -> Read, Grep, Glob; else [rule.raw]
function keepFirst(entries: Checked[], seen: Rule[]): Checked[]; // drops entries whose rule samePattern one in seen or earlier in the list
function isBroadAsk(rule: Rule): boolean; // whole * / Bash / bare mcp__server, or Bash prefix with arg ""
```

`Checked` is `{ entry: Entry; rule: Rule }`.

## ALGORITHM

```text
asks      = keepFirst(expand(every expressible ask of user, policy, project, local in that order), seen = [])
parse error on an ask -> inexpressible ask: left out (listed) and kept aside for step 8
baseAllow = keepFirst(user/policy allows, seen = []) minus those samePattern any ask
profAllow = keepFirst(project/local allows, seen = baseAllow) minus those samePattern any ask
broad     = asks from project/local where isBroadAsk -> listed in the preview as asking in every repo (denied headless)
file      = { baseline: { allow: baseAllow, ask: asks, deny: [] }, profiles?: { name: { …, allow: profAllow } } }
```

## HOW

- **Order:** source order is `user`, `policy`, `project`, `local`. The first spelling wins: of `Bash(git push:*)` and `Bash(git push *)`, the earlier one is kept.
- **Expansion:** an expanded family ask writes each family member as its own whole-tool ask.
- **Dropped allows:** an allow dropped because an ask has the same pattern is listed as left out, with the reason "same pattern as ask <raw>; the ask wins".

## Tests

| Case                                                                              | Expectation                                                      |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| ask `Bash(git push --force *)` in `project`                                       | in `baseline.ask`                                                |
| asks from `user`, `policy`, `project`, `local`                                    | all in `baseline.ask`, in source order                           |
| allow `Bash(git push:*)` and ask `Bash(git push *)` in `user`                     | ask kept, allow dropped and listed                               |
| `project` allow equal to a `user` ask                                             | dropped from the profile and listed                              |
| allow `Read` in `user` and `local`                                                | only in the baseline (not repeated in the profile)               |
| allows `Bash(x:*)` then `Bash(x *)` in `local`                                    | only `Bash(x:*)` kept                                            |
| the same ask in `project` and `local`                                             | written once                                                     |
| ask `Edit`                                                                        | `baseline.ask` holds `Edit`, `Write`, `NotebookEdit`             |
| ask `Read`                                                                        | `Read`, `Grep`, `Glob`                                           |
| ask `*`, `Bash`, `mcp__x` in `local`                                              | imported and flagged in the preview                              |
| ask `Bash` in `user`                                                              | imported, not flagged                                            |
| allow `Agent` (mapped from `Task`) and ask `Task`                                 | the ask becomes `Agent`, the allow is dropped                    |
| `policy` sets `allowManagedPermissionRulesOnly: true`; `project` ask `Bash(rm *)` | not in `baseline.ask` (managed-only imports only `policy` rules) |
