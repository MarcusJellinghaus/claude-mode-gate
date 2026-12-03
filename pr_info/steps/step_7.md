# Step 7 — `guards.ts`: containment

## LLM prompt

Read `pr_info/steps/summary.md` (decision 4) and this file. Implement step 7 only, test first in `tests/guards-containment.test.ts` (reuse `tests/guards-fixtures.ts`). Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): guard folders that hold protected entries`.

## WHERE

`plugin/hooks/guards.ts`, `tests/guards-containment.test.ts`

## WHAT

No new export. `checkPaths` also reports a hit when a form is a folder that holds an entry's fixed location. The hit carries the entry's own message, so a folder call reads like a file call.

## HOW

A fixed location is `base + at` for every table entry (for a `name` entry, `at` is its folder; for `config` and `log`, the file itself). The any-depth rules (nested `.claude`, `.npmrc`) are not containment targets (documented limit). Containment applies to every covered path field, not only `delete_directory` and `move_file`.

## ALGORITHM

```text
for form, for entry, for base of entry.base kind:
  loc = base.segments ++ entry.at (same root as base)
  if form.root === base.root and form.segments is a prefix of loc (length <=) -> hit(entry)
rank as in step 6; keep the highest
```

## DATA

Same `PathHit`.

## Tests (first)

`delete_directory`, `move_file` source and `move_file` destination each:

- deny: `.claude`, `.` (project root), `<home>/.claude/plugins`, `<home>/.config/mode-gate` (config folder), `logs` (log folder), `<home>/Documents/PowerShell`;
- ask: `scripts`, `.github`, `.git`;
- `undefined`: `src` holding a nested `src/x/.claude`, and a folder holding only a nested `.npmrc` (documented limit), `src`, `docs`;
- moving a folder onto a missing `.claude` (destination `.claude`) denies.

The step-6 "not protected" and look-alike rows stay `undefined`.
