# Step 2: Split `docs/design.md` into `docs/design/`

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_2.md`. Implement step 2 only: move the detail sections of `docs/design.md` unchanged into topic files under `docs/design/`, leave `docs/design.md` as the entry point with an index, and update every link and reference to a moved section. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/design/concepts.md`, `commands.md`, `subagents-headless.md`, `protected-paths.md`, `logging.md`, `security-model.md`, `code-structure.md`, `assumptions.md`, `history.md`.
- Modified: `docs/design.md`, `README.md` and `SECURITY.md` (links only), `docs/mods-api-notes.md`, `docs/architecture/architecture.md`, `.claude/CLAUDE.md`, `.claude/README.md`, and the comments in `plugin/hooks/policy.ts`, `plugin/hooks/builtin-profiles.ts`, `scripts/check-gating-catch.mjs`, `scripts/lay-types.mjs`.

## WHAT

1. **Move the sections** as in the summary's design table, byte for byte, in their current order from `docs/design.md`. `security-model.md` holds Threat model, then Failure, then Security model; "see above" in the security table still holds, since Threat model comes first. The band bullet and table stay in `logging.md` with the rest of "Decision log".
2. **Head each file** with a distinct H1 and the "Part of" line, for example:

   ```markdown
   # Design: concepts, decision order and matching

   Part of the [design](../design.md).
   ```

   H1s: `concepts.md` "concepts, decision order and matching"; `commands.md` "commands and lifetimes"; `subagents-headless.md` "subagents, headless runs and permission modes"; `protected-paths.md` "path guards"; `logging.md` "decision log and band"; `security-model.md` "threat model, security model and failure"; `code-structure.md` "code, events and repo layout"; `assumptions.md` "assumptions and probes"; `history.md` "prior art and work plan". Section headings keep their text and level.

3. **`docs/design.md`** keeps Summary, Goals and non-goals, Working principles, Later and Open items, and gets a `## Spec files` section after Working principles: one bullet per design file, a link and one line on what it holds.
4. **Rewrite in-design anchors** with this map (paths relative to the file that holds the link):

   | Old anchor in `docs/design.md`                                                                     | New home                       |
   | -------------------------------------------------------------------------------------------------- | ------------------------------ |
   | `#concepts`, `#where-profiles-live`, `#baseline`, `#decision-order`, `#matching`                   | `design/concepts.md`           |
   | `#commands`, `#lifetimes`                                                                          | `design/commands.md`           |
   | `#subagents`, `#headless-runs`, `#permission-modes`                                                | `design/subagents-headless.md` |
   | `#protected-paths`                                                                                 | `design/protected-paths.md`    |
   | `#decision-log`                                                                                    | `design/logging.md`            |
   | `#threat-model`, `#security-model`, `#failure`                                                     | `design/security-model.md`     |
   | `#code-structure`, `#events`, `#repo-layout`, `#testing`                                           | `design/code-structure.md`     |
   | `#assumptions`, `#how-the-probes-ran`, `#findings-that-change-the-design`, `#impact-on-the-drafts` | `design/assumptions.md`        |
   | `#prior-art`, `#sec-default-fail-closed-patterns`, `#work-plan`                                    | `design/history.md`            |
   | `#summary`, `#goals-and-non-goals`, `#working-principles`, `#later`, `#open-items`                 | stay in `design.md`            |

   Search each new file for `](#` and for `](` links to `mods-api-notes.md` and `../SECURITY.md` (now `../mods-api-notes.md` and `../../SECURITY.md`).

5. **Statements about where docs live** that change in this step: the `docs/` line of Repo layout lists `design.md, design/, architecture/, mods-api-notes.md, repo-settings.md`; "\"Draft NN\" in this document" in Work plan becomes "in the design docs". Leave "copied in README.md" as it is: the examples are still in README until step 5.
6. **References outside the design**:
   - `README.md`: `docs/design.md#protected-paths` and `docs/design.md#assumptions` point to the new files.
   - `SECURITY.md`: the links to `#security-model`, `#protected-paths`, `#decision-log` and `#assumptions`, and the text "the \"Security model\" section of docs/design.md".
   - `docs/mods-api-notes.md`: the "Assumptions" references point to `design/assumptions.md` ("Part of design.md" stays).
   - `docs/architecture/architecture.md`: "Goals, the decision order and the security model are in design.md" links `../design.md`, `../design/concepts.md` and `../design/security-model.md`.
   - `.claude/CLAUDE.md`: "assumption 4 in `docs/design.md`" becomes `docs/design/assumptions.md`; "the security model in `docs/design.md`" becomes `docs/design/security-model.md`. "Read it first" and "Later and Open items in `docs/design.md`" stay.
   - `.claude/README.md`: "see \"Subagents\" in `docs/design.md`" becomes `docs/design/subagents-headless.md`.
   - Comments: `policy.ts` ("Decision order") and `builtin-profiles.ts` ("Baseline") name `docs/design/concepts.md`; `check-gating-catch.mjs` ("Failure") names `docs/design/security-model.md`; `lay-types.mjs` ("Assumptions") names `docs/design/assumptions.md`.

## HOW

No code or imports change; only comment text in the four source files.

If the mod's path guard denies a write to `scripts/*.mjs` or a file under `.claude/` (for example in a headless run, where its asks are denies), write one line to `pr_info/.blocked.txt` naming the denied path and stop.

## ALGORITHM

```text
for each design file in the summary table:
  write H1 + "Part of" line + the listed sections copied verbatim
cut docs/design.md to its kept sections + "## Spec files" index
rewrite every "](#anchor" in the new files and design.md with the anchor map
search the repo for "design.md#" and the moved section names; update each holder
run the size check; apply the fallback below if a file is OVER
```

## DATA

Size fallback (the rule "a file over the limit is split"), applied only if the size check reports OVER:

- `concepts.md` over: Decision order and Matching move to `docs/design/decision-order.md` ("# Design: decision order and matching").
- `code-structure.md` over: Events, Repo layout and Testing move to `docs/design/events-layout.md` ("# Design: events, repo layout and testing").
- `assumptions.md` over: How the probes ran, Findings that change the design and Impact on the drafts move to `docs/design/probes.md` ("# Design: probes and findings").

A split file is added to the `## Spec files` index and the anchor map follows it.

## TESTS

- Unit tests: none to write; the existing tests keep passing (only comments change in code).
- Slow or integration tests: none. The CI `link-check` job (step 1) checks every moved anchor on the push.
