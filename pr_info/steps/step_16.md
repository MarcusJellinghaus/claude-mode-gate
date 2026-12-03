# Step 16 — `docs/design.md` follows the guards

## LLM prompt

Read `pr_info/steps/summary.md`, issue #7's Decisions table and this file. Implement step 16 only: bring `docs/design.md` in line with what steps 1–15 built. Documentation only; read the file in slices (it is large). Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `docs(design): protected paths and redirect hints as built`.

## WHERE

`docs/design.md` (and `README.md`/`CHANGELOG.md` only if a line from steps 10–15 is missing)

## WHAT

- **Protected paths**: covered tools (incl. `github_issue_view` with `body_file`); the deny list (the log **file** `mode-gate.log.jsonl`, not the log folder) and the ask list (tool configs by name, `.mcp.*.json`); containment on every covered path; the compare form (NFC, case-fold, separators, MSYS, `~`, root clamp, drive-less paths); undecoded forms ask "cannot verify" instead of being decoded (replace the old decoding text for `\\?\`, streams, trailing dots and drive-relative paths); the rank precedence and the not-set-up conversion; the missing-home rule; the walk with `$.fs.stat(p, { resolve: true })` and ` failed: ENOENT`; the context (`root()`, `cwd()`, `MCP_CODER_PROJECT_DIR`, the trusted home, their realPaths); the toast; the headless deny of ask paths.
- **Matching**: the redirect text now also ends every Bash ask of the mod (`rule`, `bash-downgrade`, `version`); `redirectHints` user key.
- **Code structure**: `guards.ts` imports `paths.ts` at runtime and types from `policy.ts` (drop its "no runtime imports" wording); the "same gates as `guards.ts`" wording for later modules stays true; `config.ts` imports `policy.ts`, `builtin-profiles.ts` and `paths.ts`; a new `paths.ts` bullet (pure, imports nothing).
- **Repo layout**: add `paths.ts` to the `hooks/` list.
- **Later**: "user-configurable extra protected paths", next to globs in deny and ask rules.

## HOW / ALGORITHM / DATA

None (text only). Keep sentences short; `npm run docs:lint` must pass.

## Done when

`npm run check` is green and `docs/design.md` no longer describes behaviour the code does not have.
