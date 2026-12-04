# Step 13: `docs/design.md` Boy Scout updates

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_13.md`, and implement step 13 only.
> This is documentation only. Edit `docs/design.md` with `edit_file`; the file is large, so read it in slices.
> Then run `npm run format`, `npm run check` (`docs:lint` and the link check matter here) and `git_commit` with `paths`, then `git_push`.
> Commit message: `docs(design): describe /gate-setup as built`.

## WHERE

- `docs/design.md`

## WHAT (each item from the issue's Code section)

1. **Work plan:** move `/gate-setup` (14) out of the Build step to after `/gate-explain` (Draft 08).
2. **Events table, `command.run` row:** "Commands are registered with `immediate: true`" names `/gate-setup` as the exception, because the engine honours `isTextDisplayOnly` only on the queued lanes.
3. **Commands table:**
   - the row becomes `/gate-setup [write|add] [name]`;
   - its text names allow and ask rules;
   - `add` is mentioned.
4. **"allow rules" → "permission rules"** in the Summary, Goals item 1, the Baseline section and the `setup.ts` row of Code structure.
5. **Baseline section:**
   - "writes the file only on `/gate-setup write`" also names `add`;
   - describe where asks go: every scope's expressible asks go into the baseline, and inexpressible asks drop the allows they narrow.
6. **Overclaims:** remove "cannot write the mod a config" in the Not-set-up paragraph, the Security-model row "The mod is not set up" and Protected paths (Precedence). Say instead that the covered write tools cannot, and that a Bash command is not path-guarded.
7. **Command result shape:** `{ text?, context?, exitCode? }` gains `isTextDisplayOnly`.
8. **Security-model row "A repo's settings feed the baseline":** repo allows go into a suggested profile, never the baseline; repo asks do go into the baseline, which only tightens; the user reviews the preview, and `write` and `add` print what they wrote.
9. **`setup.ts` row in Code structure:**
   - "permission rules per settings source";
   - one pure `runSetup`;
   - it imports `config.ts` and only types from `policy.ts`.

## HOW

- Keep the edits short. Write complete sentences and do not repeat what the issue says.
- Do not touch the Assumptions or spike tables.

## DATA

There is no new data structure.
