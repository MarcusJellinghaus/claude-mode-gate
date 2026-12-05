# review-plan review log 1

## Round 1 — 2026-12-05

**Findings**:

pr_info/steps/step_2.md:3 — medium — Step 2 puts the new test and the whole 13-section README rewrite into one commit, which is the largest step by far. It can split into two commits that each pass the checks. 2a: the test, plus only what it needs to pass (the seven example blocks, the marked script list, the marked metacharacter table, and real text in the two `_To be written._` sections). 2b: the section reorder, Install, the Setup additions, Subagents, Headless runs and Known limits.
pr_info/steps/step_2.md:57 — low — The `exampleScripts` pseudocode reads fields straight off the untyped `JSON.parse(config)` result, which `strictTypeChecked` ESLint flags (`no-unsafe-member-access`/`no-unsafe-call`). The plan should name a typed cast, as `tests/repo-structure.test.ts` uses (`JSON.parse(...) as { … }`), so `npm run lint` passes on the first try.
pr_info/steps/step_2.md:167 — low — The issue requires a `MODE_GATE_PROFILES=… claude -p …` example that the README marks as manual. The plan only says the example "is manual". Item 11 (line 163) keeps today's `MODE_GATE_PROFILES` text, which has no `claude -p` example, so no section is told to add it. Name the section, for example Headless runs and starting profiles, and the exact example line.

**Decisions**:

tasks

- Split pr_info/steps/step_2.md into two steps that each pass `npm run check` on their own. Step 2a adds the new test and only what it needs to pass: the seven example blocks, the marked script list, the marked metacharacter table, and real text in the two `_To be written._` sections. Step 2b does the section reorder, Install, the Setup additions, Subagents, Headless runs and Known limits. Renumber later steps and update any step references.
- In the `exampleScripts` pseudocode in pr_info/steps/step_2.md (around line 57), cast the `JSON.parse(config)` result to an explicit type, as tests/repo-structure.test.ts does (`JSON.parse(...) as { ... }`), so the strictTypeChecked ESLint rules `no-unsafe-member-access` and `no-unsafe-call` pass.
- In pr_info/steps/step_2.md (around lines 163-167), name the section that gets the required `MODE_GATE_PROFILES=… claude -p …` example, for example Headless runs or the starting-profiles section. Give the exact example line, and say how the README marks it as manual.

**Changes**:

applied
applied
applied
applied
