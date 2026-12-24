# review-plan review log 1

## Round 1 — 2026-12-25

**Findings**:

pr_info/steps/step_8.md:31 — medium — Step 8 will probably stop at its own size check. By my estimate, SECURITY.md is already about 2,750 words, and README's "What it can reach" section with the scripts list adds about 500, so the file lands near 3,200. The probe flags anything over 3,000 as OVER, and step 8 then writes `.blocked.txt` and stops. The plan should settle this now: either allow some tolerance on "about 3,000", or cut the exact path-guard lists in SECURITY.md down to a link to `docs/design/protected-paths.md`, which holds them in full.
pr_info/steps/step_6.md:17 — medium — The full list of untrusted `env` names goes into the subagents guide, and step 8 (`step_8.md:15`) also puts the corrected full list into SECURITY.md's Threat model. That describes one behaviour twice among the user docs, which the issue forbids. Keep the list in one file and link to it from the other.
pr_info/steps/step_4.md:18 — low — The logging guide's "What never" section (file contents, prompt and tool output, masking, the mod never deletes logs) repeats SECURITY.md's "The log holds arguments and rules" limit. Neither step 4 nor step 8 says which file keeps it and which one links.
pr_info/steps/step_2.md:14 — low — "Byte for byte, in their current order" contradicts the next sentence, which reorders `security-model.md` to Threat model, Security model, Failure. In `docs/design.md` today the order is Threat model, Failure, Security model. "See above" refers to Threat model, which comes first either way, so the reorder isn't needed.
pr_info/steps/step_7.md:16 — low — The issue asks for the Setup part of the configuration guide to say that `MODE_GATE_CONFIG` must be an absolute path. The plan puts that under "Where the config lives" instead, and the Setup bullet (`step_7.md:18`) doesn't say where it is covered.
pr_info/steps/step_2.md:10 — low — Steps 2 and 11 edit `scripts/*.mjs` and files under `.claude/`. The mod's own path guard asks on writes to those files, and in a headless implementer run an ask becomes a deny. Neither step says what to do then, for example write `pr_info/.blocked.txt`, as steps 1, 8 and 9 do for their own blockers.

**Decisions**:

tasks

- pr_info/steps/step_8.md: keep SECURITY.md under the 3,000-word probe by replacing its exact path-guard lists with a short summary and a link to docs/design/protected-paths.md, which holds them in full. Update the step's expected word count to match.
- pr_info/steps/step_6.md and pr_info/steps/step_8.md: keep the full list of untrusted `env` names in one file only (SECURITY.md's Threat model) and have the subagents guide link to it instead of repeating it. Say in both steps which file holds the list and which one links.
- pr_info/steps/step_4.md and pr_info/steps/step_8.md: state that SECURITY.md's 'The log holds arguments and rules' limit keeps the full text (file contents, prompt and tool output, masking, the mod never deletes logs). The logging guide's 'What never' section keeps one sentence and links to it.
- pr_info/steps/step_2.md:14: drop the instruction to reorder security-model.md. Keep the sections byte for byte in their current order from docs/design.md (Threat model, Failure, Security model), so the step no longer contradicts itself.
- pr_info/steps/step_7.md: put the statement that `MODE_GATE_CONFIG` must be an absolute path in the Setup part of the configuration guide, as the issue asks. 'Where the config lives' may link to it.
- pr_info/steps/step_2.md and pr_info/steps/step_11.md: add a blocker rule like the ones in steps 1, 8 and 9. If a write to scripts/*.mjs or .claude/ is denied by the mod's path guard, write pr_info/.blocked.txt with the denied path and stop.

**Changes**:

applied
applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-25

**Findings**:

pr_info/steps/step_1.md:39 — medium — Step 1 edits `.github/workflows/ci.yml`, which the mod's path guard puts in the ask tier (`.github/workflows/**`), so a headless implementer run gets a deny. Steps 2 and 11 have a blocker rule for this case (write the denied path to `pr_info/.blocked.txt` and stop), but step 1 only has one for an unfixable link. Add the same rule.
pr_info/steps/step_6.md:17 — medium — Step 6 deletes README's correct list of untrusted `env` names and links to SECURITY.md's Threat model instead. That list is still missing `MODE_GATE_MACHINE`, `COMPUTERNAME` and `HOSTNAME` until step 8 fixes it, so the commits from step 6 to step 7 point users at a wrong list. Move the fix of SECURITY.md's list into step 6, and keep only the "only full copy" note in step 8.

**Decisions**:

tasks

- pr_info/steps/step_1.md: add the same blocker rule that steps 2 and 11 have. If the mod's path guard denies the edit to .github/workflows/ci.yml, write the denied path to pr_info/.blocked.txt and stop.

**Changes**:

applied
applied

## Round 3 — 2026-12-25

**Findings**:

pr_info/steps/step_5.md:15 — medium — The commands guide puts a `###` heading for each command straight under the `# Commands` H1, with no `##` between them. markdownlint's MD001 (heading levels go up one at a time) is on by default and `.markdownlint-cli2.jsonc` does not turn it off, so `npm run docs:lint` fails in this step until a `##` level is added, for example `## Command list`.
pr_info/steps/step_8.md:21 — low — Step 7 already re-points SECURITY.md's `README.md#native-mode` link, because it deletes that README section (`step_7.md:13`). Step 8 lists the same link update again, so in step 8 it does nothing.

**Decisions**:

dismiss

**Changes**:

dismiss
