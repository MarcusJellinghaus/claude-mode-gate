# Step 3: the doc-comment rule in `.claude/CLAUDE.md` and `docs/design.md`

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_3.md` exactly. Make three small edits to `.claude/CLAUDE.md` and one to `docs/design.md` so they name the doc-comment rule from step 2. Change nothing else. Run `npm run format`, then `npm run check`, then make one commit with `git_commit` and explicit `paths`.

## Precondition

`eslint.config.js` contains `"jsdoc/require-jsdoc"`, so step 2 is committed. If it does not, write one line to `pr_info/.blocked.txt` and stop.

## TDD note

This step changes docs only. `npm run docs:lint` and `npm run check:docs`, both run by `npm run check`, are the checks.

## WHERE

- `.claude/CLAUDE.md`
- `docs/design.md`

## WHAT

Make the edits with `edit_file`.

1. **`.claude/CLAUDE.md`, Commands table, `npm run lint` row.** Old cell text:

   ```markdown
   ESLint, type-aware `strictTypeChecked` rules and eslint-plugin-security's recommended rules; any warning fails
   ```

   New cell text:

   ```markdown
   ESLint, type-aware `strictTypeChecked` rules, eslint-plugin-security's recommended rules and eslint-plugin-jsdoc's doc-comment rules on the exports of `plugin/hooks/`; any warning fails
   ```

2. **`.claude/CLAUDE.md`, Testing strategy item 1 (Static analysis).** Add this sentence after the one ending "non-exhaustive `switch` statements over verdicts or modes.":

   ```markdown
   eslint-plugin-jsdoc requires a `/** */` doc comment with a meaningful description on every export in `plugin/hooks/` and rejects types in JSDoc.
   ```

3. **`.claude/CLAUDE.md`, Principles.** Add this bullet after the **Clean code.** bullet:

   ```markdown
   - **Doc comments.** Exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why; `npm run lint` enforces it.
   ```

4. **`docs/design.md`, "Working principles".** Add this bullet after the "Clean code:" bullet:

   ```markdown
   - Doc comments: exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why.
   ```

## HOW

`npm run format` (Prettier) may re-pad the Commands table in `.claude/CLAUDE.md`. That is expected; keep its result.

## ALGORITHM

```text
for each edit above: edit_file(old_string=exact old text, new_string=new text)
npm run format
npm run check
```

## DATA

None.

## Commit

`docs: name the doc-comment rule in CLAUDE.md and design.md (#70)`

Paths: `.claude/CLAUDE.md`, `docs/design.md`.
