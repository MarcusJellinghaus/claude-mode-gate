# Step 3: `docs/design.md` matches #51 again

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_3.md` exactly. This is a docs-only step, so there are no tests. Read `docs/design.md` in slices (`start_line`/`end_line`), and read #51's text with `git(command="show", args=["b63eee8:docs/design.md"], max_lines=90)`. If that command fails, write one line to `pr_info/.blocked.txt` and stop. Restore only the passages listed below and keep every other change made after `b63eee8` (#53's Decision order, #54's other passages, #58's `plugin/` paths). Use the mcp-workspace tools. Finish with `npm run format`, `npm run check` and one `git_commit` with `paths=["docs/design.md"]`.

## WHERE

`docs/design.md` only.

## WHAT: the edits, top to bottom

Line numbers are as of the start of this step and only for orientation; match the text.

1. **Header (line 3):** "Updated 28 November 2026" becomes "Updated 29 November 2026".
2. **Concepts, "Baseline" bullet (line 42):** use `b63eee8`'s bullet: `- **Baseline.** The user's always-on rules (see below). The path guards (protected paths and risky files) apply on top of it.`
3. **"Where profiles live", items 1 to 3 (lines 52 to 54):**

   ```markdown
   1. The **baseline** is the `baseline` key of the user file. The mod ships none.
   2. One **built-in profile**, `git-write`, ships with the mod (`plugin/hooks/builtin-profiles.ts`). `examples/config.json` adds this repo's own baseline and an `issues` profile as an example.
   3. The **user file** adds profiles and may replace the built-in by reusing its name. The whole definition wins, with no merging.
   ```

4. **`MODE_GATE_CONFIG` sentence (line 56):** "`MODE_GATE_CONFIG` overrides the path, mainly for tests and headless runs." becomes "`MODE_GATE_CONFIG` overrides the path, mainly for tests and headless runs; a `MODE_GATE_CONFIG` that names a missing file is an error, because an explicit path claims that a config exists."
5. **Invalid config (line 58):** "(all three lists empty, never the default, so a broken setup …" becomes "(all three lists empty, so a broken setup …". Keep the rest of the paragraph as it is (`startProfiles` always `[]`, the project-file warnings).
6. **"Not set up" paragraph (line 60):**

   ```markdown
   **Not set up.** With no user file at the default path, the mod gates nothing: every call keeps Claude Code's verdict, only the deny list of [Protected paths](#protected-paths) applies (so Claude cannot write the mod a permissive config), and the band shows `mode-gate: not set up — run /gate-setup`. `/gate-on` answers with the same hint. This holds in headless runs too. The loader reports it as `setUp: false`, with an empty baseline, no profiles and no starting profiles. A `MODE_GATE_CONFIG` that names a missing file is an error, not "not set up".
   ```

7. **Baseline section (lines 64 to 73):** replace everything from "The baseline is the always-on rule set …" up to and including "A user `baseline` replaces the default whole. A useful one names …" with `b63eee8`'s first Baseline paragraph:

   ```markdown
   The baseline is the user's always-on rule set, in the same `allow`, `ask` and `deny` shape as a profile. **The mod ships none.** A useful baseline names the user's own tools (their MCP servers, their check scripts), which the mod can neither know nor judge: listing the available tools does not tell which ones are safe.
   ```

   This removes the shipped rule list and the `github_issue_view` / `issues` sentence. The paragraphs from "**`/gate-setup`**" on stay, the `examples/config.json` paragraph included.

8. **Headless runs (line 164):** `MODE_GATE_PROFILES=issues,git-write` becomes `MODE_GATE_PROFILES=git-write`. Leave the `issues,git-write` probe value in Assumptions row 22: it is recorded evidence.
9. **Code structure (lines 221 and 222):**
   - in the `config.ts` item, "It imports only `baseline.ts`, `builtin-profiles.ts` and `policy.ts`." becomes "It imports only `builtin-profiles.ts` and `policy.ts`." Keep the `decide` sentence;
   - the `baseline.ts` item becomes `- \`builtin-profiles.ts\`: the built-in profile as raw rule strings. It imports nothing at runtime.`
10. **Events table (line 238):** "No config file means not set up: …" becomes "No config file at the default path means not set up: the tool hooks then apply only the protected-path denies." `npm run format` realigns the table.

## Verification

Search `docs/design.md` for `shipped default`, `baseline.ts` and `default baseline`: no match may remain. Then search for `Not set up` and `not set up` and read each hit: none may say that a baseline or the built-ins apply when not set up.

## Checks

`npm run format`, then `npm run check` (`docs:lint` and `check:docs` included). Commit message: `docs(design): no shipped baseline, one built-in, not set up at the default path`.
