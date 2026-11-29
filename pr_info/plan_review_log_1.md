# review-plan review log 1

## Round 1 — 2026-11-29

**Findings**:

pr_info/steps/step_7.md:100 — high — The mirror race case contradicts itself. It holds `/gate-on` mid-load and lets it finish after the reset, which leaves `active` as `[git-write]`, yet it asserts that `active` is empty and says the reset lands after the `/gate-on` write. The issue's case is different: the held operation is the `/gate-status` lazy load, `/gate-on` completes, then `session.end` resets, then the held load finishes. Rewrite it in that order so the first wiring test checks that no stale copy is written back.
pr_info/steps/step_7.md:128 — medium — Test 10 says "a test `state.set` stores a newer `config`", but the issue says the kit's own `$` has no `$.state`, so a test cannot write state directly. Name a buildable route, for example a second `/gate-status` whose load is answered with a different user file and finishes while the first load is held, or a state-injecting hook as the issue describes.
pr_info/steps/step_1.md:17 — medium — Step 1 exports `Issue` from `config.ts`, but line 53 says nothing uses it until step 4. `config.ts` is not a knip entry, so knip reports an unused exported type, and `npm run deadcode` (and so `npm run check`) fails in steps 1–3. Move the `Issue` export to step 4, where `issueLine` first uses it.
pr_info/steps/step_7.md:9 — medium — Step 7 is too big for one commit. It holds the harness, `loadDeps`, `transact`, six hooks with their `.catch` handlers, 14 kit tests, the repo-structure grep checks, `failureText`, the knip cleanup and README/CHANGELOG. Split it, for example into 7a (harness, `loadDeps`, `transact`, the `gate-on` and `gate-status` handlers and the race test) and 7b (`session.start` and `session.end`, `gate-off`, `gate-check`, the remaining kit tests, README and CHANGELOG). The race test stays first.
pr_info/steps/step_7.md:118 — low — The fallback for "headless unset reads as false" points to step 1's pure table, but `pr_info/steps/step_1.md:82` hands it on to step 2's `mayToggle` rows. Point both at one place.
pr_info/steps/step_7.md:129 — low — The issue says `/gate-status` and `/gate-check` give the same output for every origin, but the kit test checks only `composer` and `channel`. Run it over the same `it.each` origin list as step 2, or say that the pure functions take no origin argument, which makes the check hold by construction.

**Decisions**:

tasks

- In pr_info/steps/step_7.md around line 100, rewrite the mirror race test in the issue's order: hold the `/gate-status` lazy load, let `/gate-on` complete, run the `session.end` reset, then release the held load. Assert that `active` is empty and that no stale copy is written back. Keep it as the first wiring test.
- In pr_info/steps/step_7.md around line 128, replace the `state.set` route in test 10 with one a test can build. The kit's `$` has no `$.state`. Use a second `/gate-status` whose load gets a different user file and finishes while the first load is held, or use a state-injecting hook as the issue describes.
- In pr_info/steps/step_1.md, move the `Issue` type export (line 17) out of step 1 and into step 4, where `issueLine` first uses it. This keeps `npm run deadcode` (knip) passing in steps 1–3.
- Split pr_info/steps/step_7.md into two steps. 7a holds the harness, `loadDeps`, `transact`, the `gate-on` and `gate-status` handlers with their `.catch` handlers, and the race test, which comes first. 7b holds `session.start`, `session.end`, `gate-off`, `gate-check`, the remaining kit tests, the repo-structure grep checks, `failureText`, the knip cleanup and README/CHANGELOG. Update the step summary or any index that lists the steps.
- Choose one step to own the 'headless unset reads as false' case: the step 2 `mayToggle` rows. Point pr_info/steps/step_7.md:118 and pr_info/steps/step_1.md:82 at that step so the case is tested exactly once.
- In pr_info/steps/step_7.md around line 129, run the same-output check for `/gate-status` and `/gate-check` over the step 2 `it.each` origin list, not just `composer` and `channel`.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
