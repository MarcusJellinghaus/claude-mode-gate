# Step 5: the /gate-check report and exitCode

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_5.md`) test-first. It builds on steps 1–4 in `plugin/hooks/commands.ts` and reuses `issueLine`, `lines` and `notSetUp`. Use the mcp-workspace tools for every file and git operation. Write the failing tests, then the code, then run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(commands): add the /gate-check report`.

## WHERE

- `plugin/hooks/commands.ts`: `checkReport`.
- New `tests/commands-check.test.ts`.

## WHAT

```ts
interface Report {
  // internal: register.ts only returns checkReport's result (step 1's export rule)
  text: string;
  exitCode: number;
}
export function checkReport(result: LoadResult): Report;
```

`checkReport` takes the freshly loaded result, not the `gate`. `/gate-check` validates without applying, writes no state and needs no origin check.

## ALGORITHM

```text
path = result.configPath ?? "unknown path"
if notSetUp(result): text = lines(`Config: ${path} (not set up — run /gate-setup)`, ...warnings); exitCode 0
else if !result.ok: text = lines(`Config: ${path} (failed)`, ...errors as Error, ...warnings as Warning); exitCode 1
else: text = lines(`Config: ${path} (valid)`, ...warnings or "Warnings: none", line("Proposals", keys(proposals))); exitCode 0
```

## DATA

- `exitCode` is always 0 or 1, a whole number in 0–255.
- Proposals appear only on a valid config, so not on a failed or not-set-up one.

## Tests (tables)

- **Valid config:** `exitCode` 0, `Warnings: none`, and no `Proposals` line.
- **Valid with proposals:** `Proposals: <names>`.
- **Valid with warnings only:** `exitCode` 0 and the `Warning:` lines.
- **Invalid config:** `exitCode` 1, the `Error:` and `Warning:` lines, and no `Proposals` line even when the result carries proposals data.
- **Not set up:** `exitCode` 0, the hint plus any warnings, and no proposals.
- **No `configPath`:** `unknown path`.
- **Every row:** `Number.isInteger(exitCode)` and 0 ≤ `exitCode` ≤ 255.

## Checks

- Coverage stays at 95% on `commands.ts`.
- `npm run check` passes.
