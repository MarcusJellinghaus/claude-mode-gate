# Step 8: narrowing by inexpressible asks

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_8.md`, and implement step 8 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then extend `plugin/hooks/setup.ts`.
> Only an inexpressible ask, one whose parse failed in step 7, narrows. An expressible ask never drops an allow.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): drop allows that an inexpressible ask narrows`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts`

## WHAT (internal)

```ts
function narrows(ask: string, allow: Rule): boolean; // ask = mapped raw text of an inexpressible ask
```

## ALGORITHM

```text
open = ask.indexOf("("); tool = open < 0 ? ask : ask.slice(0, open); arg = open < 0 ? undefined : ask.slice(open + 1, -1)
sameTool = family(tool) includes allow.tool                         // family(t) = the FAMILIES row holding t, else [t]
        or (both start "mcp__" and server(tool) == server(allow.tool) and allow.tool is a bare server)
if !sameTool -> false; if tool != "Bash" -> true
head = arg === undefined ? "" : arg.split("*")[0]                   // text before the first *, or the whole exact text
allowArg = allow.kind == "whole" ? "" : allow.arg
return head.startsWith(allowArg) || allowArg.startsWith(head)       // empty head narrows every Bash allow
```

## HOW

- **Where narrowing applies:** to the baseline allows and the profile allows built in step 7. A narrowed allow is dropped and listed with the reason ``narrowed by the ask `<raw>`, which mode-gate cannot express``.
- **Server helper:** `server("mcp__s__t")` is `"s"`, the text up to the first `__` after the prefix.
- **`add` (step 9):** reuses `narrows` for the existing baseline allows, but only to warn.

## Tests

| Case                                                                                                           | Expectation                      |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| inexpressible ask `Bash(git push * --force)`; allows `Bash(git push *)`, `Bash(git *)`, exact `Bash(git push)` | all three dropped and listed     |
| same ask; allow `Bash(npm run check)`                                                                          | kept                             |
| inexpressible ask `Bash(* --force)` (empty head)                                                               | narrows every Bash allow         |
| inexpressible ask `Edit(.env)`; allows `Edit`, `Write`, `NotebookEdit`                                         | all dropped                      |
| inexpressible ask `Read(secrets/**)`; allows `Grep`, `Glob`                                                    | dropped                          |
| inexpressible ask `mcp__s__t(x)`; allow `mcp__s`                                                               | dropped (same server)            |
| expressible ask `Bash(git push --force *)`; allow `Bash(git push *)`                                           | allow kept (the ask is imported) |
| inexpressible ask in `project`; allow in `user`                                                                | the `user` allow is dropped too  |
| worked example: asks `Bash(git push * --force)` and `Bash(git push * -f)` with only `Bash(npm run …)` allows   | no allow dropped                 |
