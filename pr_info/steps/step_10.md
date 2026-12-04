# Step 10: preview notes

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_10.md`, and implement step 10 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then add the notes to `plugin/hooks/setup.ts`.
> If `tests/setup.test.ts` now passes 750 lines, move its tables into `tests/fixtures/setup/<topic>.ts` (plain data, cruisable) and keep the test bodies in `tests/setup.test.ts`.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): explain the starter config in the preview`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts` (and `tests/fixtures/setup/` if it grows past 750 lines)

## WHAT (internal)

```ts
const EXAMPLES_URL =
  "https://github.com/MarcusJellinghaus/claude-mode-gate/blob/main/examples/config.json";
function notes(
  plan: Plan,
  c: Collected,
  ctx: { path: string; name: string; mode: "write" | "add" },
): string[];
```

## ALGORITHM

```text
always: "Config file: <path>"; left-out meaning; EXAMPLES_URL; remaining ask gaps
        + "Most everyday allows (\"don't ask again\") are saved in local settings, so they land in the project profile."
profile written:   "Headless runs (mcp-coder, Jenkins): MODE_GATE_PROFILES=<name>"; "This repo's Bash allows ask until /gate-on <name> in each session."
profile has a Bash allow: the unbound-subagent line (move to baseline, or assign with a "mode-gate-profiles:" marker)
baseline has no Bash allow (write) / file baseline has none (add): "No Bash allow in the baseline: every Bash call will ask."
any imported rule starts "mcp__mcp-workspace__": name the `issues` profile in EXAMPLES_URL
mode add: the formatting note (step 9)
```

## HOW

- **Note texts:**
  - **Left-out meaning:** "A left-out Bash rule asks (denied in subagents and headless runs); a left-out rule for another tool keeps Claude Code's own verdict."
  - **Remaining ask gaps:** Claude Code asks added after setup and `flag` asks are not imported, so a mod allow can override them. Plugin-supplied permission rules are not imported. Another mod can rewrite what `settings.read` returns; this preview and the written output are the defence.
- **Order:** the notes come after the file text and the left-out list, and before the whole-file warnings heading.
- **Same render for every mode:** the preview, `write` and `add` render the same notes. Only the header differs.
- **Sibling contract:** this step does not change the not-set-up texts. If `plugin/hooks/explain.ts` no longer contains "not set up: only the path guard's denies apply; everything else keeps Claude Code's verdict", write one line to `pr_info/.blocked.txt` and stop.

## Tests

| Case                                                                                                                                                                                                                             | Expectation                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| preview with a profile                                                                                                                                                                                                           | contains the config path, `MODE_GATE_PROFILES=claude-mode-gate`, `/gate-on claude-mode-gate`                                                                                                                                                            |
| profile with `Bash(npm run check)`                                                                                                                                                                                               | contains the subagent line                                                                                                                                                                                                                              |
| profile with only `mcp__x__y`                                                                                                                                                                                                    | no subagent line                                                                                                                                                                                                                                        |
| no Bash allow in the baseline                                                                                                                                                                                                    | "every Bash call will ask"                                                                                                                                                                                                                              |
| a `user` Bash allow                                                                                                                                                                                                              | no such warning                                                                                                                                                                                                                                         |
| imported `mcp__mcp-workspace__read_file`                                                                                                                                                                                         | names the `issues` example                                                                                                                                                                                                                              |
| every preview                                                                                                                                                                                                                    | contains `EXAMPLES_URL`, the left-out meaning, the remaining-gaps text and the local-settings note                                                                                                                                                      |
| preview with no `project` or `local` allows (no profile written)                                                                                                                                                                 | still contains the local-settings note; no `MODE_GATE_PROFILES=` line                                                                                                                                                                                   |
| worked example: this repo's `.claude/settings.json` permissions as `project` (inline a trimmed copy: a few Bash, `mcp__mcp-workspace__`, `mcp__obsidian-wiki__`, `Skill(…)` and `WebFetch(domain:*)` allows, plus the four asks) | `Skill(…)` and `WebFetch(domain:*)` left out; Bash and mcp allows in profile `claude-mode-gate`; `Bash(git push --force *)` and `Bash(git push -f *)` in `baseline.ask`; the two `* --force` / `* -f` asks listed as inexpressible; `issues` hint shown |
