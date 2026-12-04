# review-plan review log 1

## Round 1 — 2026-12-04

**Findings**:

pr_info/steps/step_4.md:29 — medium — Step 4 imports `isValidProfileName`, `profileNameMessage`, `validateConfig` and type `Rule`, but nothing uses them until steps 5 and 6. ESLint `strictTypeChecked` (`@typescript-eslint/no-unused-vars`) then fails `npm run check`, so the step 4 commit cannot be green. Add each import in the step that first uses it.
pr_info/steps/step_4.md:50 — medium — Step 4 declares `BOM` and `isPlainObject`, but they are first used in step 9 (BOM strip) and step 5 (the `permissions` check). The unused-variable lint fails, and the 95% per-file coverage gate (`test:coverage` runs in `npm run check`) is at risk. Move each helper to the step that uses it.
pr_info/steps/step_4.md:59 — medium — `summary.md` item 7 says a failed `project` or `local` read shows the error and writes nothing. No step's algorithm or tests handle `{ error }` for those sources: step 4 checks only `user` and `policy`, and step 5's `permissionLists`/`collect` take `value: unknown`, so an error entry gets no defined handling. Add the branch and a test row (error shown, exit 1, no `write`) to step 4.
pr_info/steps/step_9.md:45 — medium — While set up, the preview renders the full `add` plan, and the planning decisions say `write`/`add` print the full file text. So the set-up preview prints the whole existing config, not "only what `add` would add" as the issue requires. Render only the additions, removed allows and skipped profile in the preview; keep the full file text for the `add` output.
pr_info/steps/step_4.md:58 — low — The `load.configPath undefined` refusal cannot be reached: `resolveConfigPath` adds an error-level issue whenever it gives no path, so `!load.ok` always fires first. The test row at line 97 cannot hit this branch, and it stays uncovered under the 95% per-file branch threshold. Make it a type-narrowing guard folded into the load-error refusal, not a separate tested refusal.
pr_info/steps/step_2.md:45 — low — The unescaped `|` in `Bash(a | b)` breaks the table row, so the expectation column is garbled ("b)\"" / "no metacharacter warning" spill into extra cells). Escape it as `\|`.
pr_info/steps/step_10.md:33 — low — The "most everyday allows are saved in local settings" note appears only when a profile is written. The issue lists it as an unconditional preview note, and it matters most when no profile results.
pr_info/steps/step_11.md:1 — low — Step 11 is a single regression test that should pass at once. The planning principles say to merge tiny steps, so fold it into step 12, which already edits the kit tests.

**Decisions**:

tasks

- In pr_info/steps/step_4.md, drop the imports nothing in step 4 uses: `isValidProfileName`, `profileNameMessage`, `validateConfig` and type `Rule`. Add each one in the step that first uses it (step 5 or 6), so each step's commit passes `npm run check`.
- In pr_info/steps/step_4.md, take out the `BOM` and `isPlainObject` declarations. Declare `isPlainObject` in step 5, where the `permissions` check first uses it, and `BOM` in step 9, where the BOM strip first uses it.
- In pr_info/steps/step_4.md, handle a failed read of the `project` and `local` sources (`{ error }`), as summary.md item 7 requires: show the error, exit 1, and do not write. Add this branch to the algorithm next to the `user`/`policy` checks, and add a test row for each of the two sources that checks the error is shown, the exit code is 1 and no `write` happens.
- In pr_info/steps/step_9.md, when the gate is already set up, make the preview show only what `add` would change: the added rules, the removed allows and the skipped profile. It must not print the full existing config. Keep the full file text for the `add`/`write` output only, and change the test expectations to match.
- In pr_info/steps/step_4.md, make the `load.configPath undefined` check a type-narrowing guard inside the load-error refusal (`!load.ok`), not a separate refusal. Remove the test row at line 97 that claims to reach that branch.
- In pr_info/steps/step_2.md:45, escape the pipe in `Bash(a | b)` as `\|` so the table row keeps its columns and the expectation reads correctly.
- In pr_info/steps/step_10.md, show the note "most everyday allows are saved in local settings" in every preview, as the issue requires, including when no profile is written. Add or change a test row for the case where no profile results.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
applied
