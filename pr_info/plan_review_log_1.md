# review-plan review log 1

## Round 1 — 2026-12-04

**Findings**:

pr_info/steps/step_1.md:70 — low — The planned design paragraph says the hook's allow "holds only while no mod rule matches the call", then says "Allow rules are harmless". These contradict each other. It should say "no mod ask or deny rule", as the issue's precondition does.
pr_info/steps/step_2.md:86 — low — "Prove it can fail" is a manual, uncommitted edit to `examples/config.json`. That breaks the summary's rule "Do not change anything under examples/" (summary.md:39) and the "No manual tests" principle. Either add an explicit exception for this one temporary edit, or drop it: the scrape-count test and the per-script `decide` rows already cover the failure modes the acceptance criteria name.
pr_info/steps/step_1.md:28 — low — The new `asProfile` helper duplicates the existing `profile` helper in `describe("gateDecision headless")` (tests/gate-path.test.ts:611), and the plan forbids moving it. Lifting one module-level `profile(name, lists)` helper and reusing it in both places would avoid the near-duplicate.

**Decisions**:

tasks

- In pr_info/steps/step_1.md:70, change the design paragraph so the hook's allow holds only while "no mod ask or deny rule matches the call", matching the issue's precondition. This removes the contradiction with "Allow rules are harmless".
- In pr_info/steps/step_2.md:86, drop the manual "Prove it can fail" edit to examples/config.json. It breaks summary.md:39 ("Do not change anything under examples/") and the no-manual-tests principle. If needed, say that the scrape-count test and the per-script decide rows already cover the failure modes the acceptance criteria name.
- In pr_info/steps/step_1.md:28, replace the new asProfile helper. Plan to lift the existing profile helper from describe("gateDecision headless") (tests/gate-path.test.ts:611) to one module-level profile(name, lists) helper and reuse it in both places. Update the plan's rule against moving that helper to match.

**Changes**:

applied
applied
applied
applied
