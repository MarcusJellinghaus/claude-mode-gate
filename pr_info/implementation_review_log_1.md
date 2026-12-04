# review-implementation review log 1

## Round 1 — 2026-12-04

**Findings**:

tests/setup.test.ts:1 — medium — The file has 924 lines; the issue says tables move to `tests/fixtures/setup/` once it passes 750 (Code and Decisions "Test file size"), and `check_file_size` flags it. Some fixtures were moved, but the file is still over the limit.
plugin/hooks/setup.ts:475 — low — The `add` plan (and the set-up preview) copies `collected.leftOut`, so it lists rejected `user`/`policy` allows as "Left out" even though `add` never imports `user`/`policy` allows; valid ones are dropped without any note, so the preview suggests the others were imported.
plugin/hooks/setup.ts:321 — low — `isBareMcpServer` (and the `mcpServer` split rule next to it) copies the private helper at `plugin/hooks/config.ts:247`; the issue allows only the BOM constant, `isPlainObject` and the basename helper to be duplicated, so export it from `config.ts` instead (DRY).
plugin/tests/gate.test.ts:777 — low — The `add` composer kit row checks the write and the reload but not the band redraw, which the acceptance criteria require for both `write` and `add`.

**Decisions**:

tasks

- Bring tests/setup.test.ts under 750 lines: move its remaining large case tables into modules under tests/fixtures/setup/ and import them, as the issue's 'Test file size' decision requires. Keep every test case, and confirm with check_file_size that the file no longer appears.
- Fix the 'Left out' list in the `add` plan and its preview (plugin/hooks/setup.ts:475). `add` never imports `user` or `policy` allows, so it must not list just the rejected ones from those scopes as 'Left out'. Either leave all `user`/`policy` allows out of the list, or give them one accurate note saying `add` doesn't import them. Add a setup.test.ts case showing that the preview doesn't suggest any `user`/`policy` allow was imported.
- Remove the duplicated `isBareMcpServer` and the `mcpServer` split rule next to it from plugin/hooks/setup.ts:321. Export the existing helper from plugin/hooks/config.ts:247 with a /** */ doc comment, and import it in setup.ts. config.ts is an allowed import for setup.ts.
- Extend the `add` composer kit row in plugin/tests/gate.test.ts:777 to also check that the band is redrawn after the write and reload, matching the check the `write` row already makes.

**Changes**:

applied

## Round 2 — 2026-12-04

**Findings**:

plugin/hooks/setup.ts:599 — low — When `add` has nothing to add, `render` returns only the header, the changes and "Nothing to add". The left-out list and the notes are dropped. So if every repo allow was left out (narrowed by an inexpressible ask, or the same pattern as an ask), the preview never says which rules were left out or why. The issue requires the preview to show the left-out rules and the reasons.
plugin/tests/gate.test.ts:1 — low — This branch takes the file from 745 to 857 lines, so `check_file_size` now flags it (limit 750). The issue forbids a new kit file, so the fix is to add the file to `.large-files-allowlist`, not to split it.

**Decisions**:

tasks

- Fix `render` in plugin/hooks/setup.ts:599 so the 'Nothing to add' preview keeps the left-out list and the notes, not just the header, the changes and 'Nothing to add'. The preview must still say which rules were left out and why. Add a setup.test.ts case where every repo allow is left out, one narrowed by an inexpressible ask and one with the same pattern as an ask. Assert that the preview shows 'Nothing to add' together with each left-out rule and its reason.
- Add plugin/tests/gate.test.ts to `.large-files-allowlist` so `check_file_size` passes at its new length of 857 lines. Do not split it, because the issue forbids a new kit file. Confirm with check_file_size that the file is no longer flagged.

**Changes**:

applied
applied
applied

## Round 3 — 2026-12-04

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
