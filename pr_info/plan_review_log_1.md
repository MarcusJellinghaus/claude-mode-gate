# review-plan review log 1

## Round 1 — 2026-12-03

**Findings**:

`pr_info/steps/step_5.md:45` — medium — `guardTargets` returns `{ hit }` (an ordinary ask) at the first non-string field, and step 14 (`step_14.md:37`) returns that hit before any other field is checked. As a result, `move_file` with a non-string `source_path` and `destination_path: ".claude/settings.json"` gives an ask instead of a deny, and while not set up the ask is dropped. This breaks the issue's rule that across all path fields a deny comes first, then "cannot verify", then an ordinary ask. Collect the field asks as ranked results and still check the string fields.
`pr_info/steps/step_8.md:22` — medium — The missing-home rule is applied to every spelled candidate (`step_8.md:32`: `spelled && noHome && !inside(form, projectDirs[0])`). A relative path that stays inside the project, joined to `cwd()`, `MCP_CODER_PROJECT_DIR` or the root's own `realPath`, then lands outside `root()` and asks "cannot verify", which becomes a deny while not set up. The issue limits the rule to absolute paths outside `root()` or relative paths that escape it. For a relative path, judge escaping by its root-joined form only, and add a row: a relative `src/a.ts` with `projectDirs [root, otherCwd]` and no home gives nothing.
`pr_info/steps/step_11.md:9` — medium — The new hint-placement rows go into `tests/gate-path.test.ts`, which already has 745 lines. The file-size limit is 750 and that file is not on `.large-files-allowlist`, so step 11 pushes it over the limit. Put the hint rows in a new `tests/gate-hints.test.ts`, as the plan already does for the split `guards-*` and `config-*` files.
`pr_info/steps/step_14.md:30` — low — `projectDirs` keeps any non-empty `MCP_CODER_PROJECT_DIR`, and that value is read without the trusted-env filter. A relative value (one a repo can set) makes `candidatesOf` produce a relative candidate, which `normalisePath` marks unverifiable. Every relative mcp-workspace write then asks "cannot verify", and is denied while not set up. Drop context folders that are not rooted before building the context.

**Decisions**:

tasks

- In pr_info/steps/step_5.md (around line 45) and pr_info/steps/step_14.md (around line 37): stop returning `{ hit }` from `guardTargets` at the first non-string field. Collect each field's ask as a ranked result, keep checking the remaining string fields, and return the highest rank across all path fields: deny first, then 'cannot verify', then an ordinary ask. Add a test row: `move_file` with a non-string `source_path` and `destination_path: ".claude/settings.json"` gives deny.
- In pr_info/steps/step_8.md (around lines 22 and 32): apply the missing-home 'cannot verify' rule only to absolute paths outside `root()`, or to relative paths whose root-joined form escapes `root()`. A relative path must not trigger the rule through its candidates joined to `cwd()`, `MCP_CODER_PROJECT_DIR` or the root's `realPath`. Add a test row: relative `src/a.ts` with `projectDirs [root, otherCwd]` and no home gives no result.
- In pr_info/steps/step_11.md (around line 9): put the new hint-placement rows in a new `tests/gate-hints.test.ts` instead of `tests/gate-path.test.ts`. That file is at 745 lines, and the limit is 750.
- In pr_info/steps/step_14.md (around line 30): when building `projectDirs`, drop any context folder that is not an absolute (rooted) path, including a relative `MCP_CODER_PROJECT_DIR`, before building the context. Add a test row: a relative `MCP_CODER_PROJECT_DIR` is ignored, and a relative mcp-workspace write inside the project does not ask 'cannot verify'.

**Changes**:

applied
applied
applied
applied
applied

## Round 2 — 2026-12-03

**Findings**:

`pr_info/steps/step_14.md:62` — low — The kit row for "a missing path (`{ deny: "… failed: ENOENT" }`) under `/home/u/.claude/plugins` denies through the walk" does not test the walk. The spelled path `/home/u/.claude/plugins/...` already hits the `~/.claude/plugins/**` deny, so the row passes even if the walk or the ENOENT recognition is broken in the engine. Use a harmless spelling instead: for example `/repo/link/new/x.ts`, where `/repo/link/new/x.ts` and `/repo/link/new` answer ENOENT and `/repo/link` resolves to `/home/u/.claude/plugins`.
`pr_info/steps/step_14.md:41` — low — The precedence over all path fields is split. `checkPaths` in `guards.ts` ranks the string fields, and `register.ts` adds the field asks with `?? targets.asks[0]`. The issue's Decisions say the guard function in `guards.ts` returns the one result: deny, then "cannot verify", then an ordinary ask, over all path fields. As planned, the non-string-field rows (`move_file` non-string source plus a protected destination, and the `mcp__other__edit_file` ordinary ask) can only be pinned in kit rows, outside the 95% vitest coverage of `guards.ts`. Passing `asks` into `checkPaths` keeps the whole precedence pure and testable in `tests/guards-verify.test.ts`.
`pr_info/steps/step_12.md:43` — low — The acceptance criteria want a kit row pinning `SUBAGENT_BASH` as the fallback for a missing or empty command. The step adds only the `command: ""` row. Add a subagent Bash row with no `command` field.

**Decisions**:

tasks

- In pr_info/steps/step_14.md (around line 62): change the kit row for the missing-path walk so the spelled path does not already hit a protected deny. Use `/repo/link/new/x.ts`, where `/repo/link/new/x.ts` and `/repo/link/new` answer `{ deny: "… failed: ENOENT" }` and `/repo/link` resolves to `/home/u/.claude/plugins`. Expect a deny that can only come through the walk.
- In pr_info/steps/step_14.md (around line 41): pass the non-string field asks (`targets.asks`) into `checkPaths` in `guards.ts`, so that `checkPaths` returns the single result across all path fields: deny, then 'cannot verify', then an ordinary ask. Remove the `?? targets.asks[0]` fallback from `register.ts`. Add vitest rows in `tests/guards-verify.test.ts` for `move_file` with a non-string source and a protected destination (deny), and for the `mcp__other__edit_file` ordinary ask.
- In pr_info/steps/step_12.md (around line 43): add a kit row for subagent Bash with no `command` field that expects the `SUBAGENT_BASH` fallback, next to the existing `command: ""` row.

**Changes**:

applied
applied
applied
applied

## Round 3 — 2026-12-03

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
