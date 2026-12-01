# Summary: git-write built-in and issues example (#11, Draft 09)

## Goal

Ship the built-in `git-write` profile with real rules, add `examples/config.json` (this repo's baseline, an `issues` profile and a `git-write` that replaces the built-in), and pin both through `decide` and `/gate-check` (`checkReport(await loadConfig(...))`). The gate is not wired into `tool.check` yet, so no live decision changes.

## Architectural and design changes

- **No new module and no new runtime code.** `plugin/hooks/builtin-profiles.ts` stays a pure data file (no imports). Only its data changes: the placeholder becomes four allow rules.
- **The built-in `git-write`** allows, in this order, `Bash(git add *)`, `Bash(git commit -m *)`, `Bash(git checkout -b *)` and the exact `Bash(git push)`. `ask` and `deny` stay empty. It is delegable, and its description is `Commit and push with git`.
  - Commit is `-m` only. `Bash(git commit *)` would allow `git commit -F <file outside the project>`, which the exact `git push` then sends to origin. Git refuses `-m` together with `-F`.
  - Push is exact-only. The v1 grammar has no mid-string `*`, so it can neither deny `--force` precisely nor allow a push prefix safely.
  - Flags behind a prefix (`--amend`, `--no-verify`, `add -f`, `checkout -b x -f`, `--pathspec-from-file=`) are accepted limits. Rows pin them, and Draft 13 (#15) documents them.
- **A new top-level folder `examples/`** holds `config.json`, a user file meant to be copied to `~/.config/mode-gate/config.json`. That is why `$schema` is an absolute raw-GitHub URL. The file holds:
  - `baseline.allow`: 45 rules. These are the former shipped baseline (`302874b`) without `npm run test:mutation`, plus `github_issue_view`, `types:lay`, `lint:fast`, `plugin:validate` and `plugin:test`.
  - `profiles.issues`: 10 whole-tool mcp-workspace GitHub rules (8 writes, 2 reads). `github_issue_set_status` stays out.
  - `profiles.git-write`: the built-in's four Bash rules plus `git_branch`, `git_commit` and `git_push`. It keeps the name, so it replaces the built-in instead of repeating its rules (a cross-layer warning).
- **Test fixture change.** `gitWrite` in `tests/commands-fixtures.ts` is now built from `builtinProfiles`, so the pinned `/gate-on` output fails on any drift of the built-in.
- **Docs.** `docs/design.md` describes the built-in and the example as they are. "A typed commit and push tool" leaves "Later", because mcp-workspace provides it. The Modules table in `docs/architecture/architecture.md` gets a row for `examples/`.
- No gate config changes. knip, dependency-cruiser and the arch check look only at `.ts`, and Prettier formats the JSON.

## KISS decisions for the tests

- **One row list drives the built-in table.** Each row is `[command, allowedBy | undefined]`. `it.each` derives three runs from it: on under `allow`, the allow rows under `ask`, and off under `allow`. One extra test covers the Claude Code deny.
- **The table reuses `gitWrite`** (already a parsed `Profile`) as the active set, so there is no second parse helper.
- **The built-in table lives in `tests/config-data.test.ts`** next to the data checks. There is one new test file, `tests/example-config.test.ts`. It is async and reads the repo file.
- **Pinned lists drive rows.** The `issues` list is asserted once and then iterated for the on/off rows. The example `git-write` allow is asserted as `[...builtin allow, 3 MCP tools]`, which pins the tool names and catches drift from the built-in. The baseline is not copied into the test: the `Warnings: none` load validates it, and rows use it.
- `/gate-check` uses two loads: (a) `{}` without `MODE_GATE_PROFILES`, and (b) the example with `MODE_GATE_PROFILES=issues,git-write`.
- No new shared helpers. Everything else comes from the existing builders in `tests/fixtures/policy/builders.ts`.

## Files created or modified

| File                                 | Step | Change                                                                      |
| ------------------------------------ | ---- | --------------------------------------------------------------------------- |
| `plugin/hooks/builtin-profiles.ts`   | 1    | Real `git-write` rules and description                                      |
| `tests/config-data.test.ts`          | 1    | Rewritten: data checks for the real rules plus the derived `decide` table   |
| `tests/commands-fixtures.ts`         | 1    | `gitWrite` built from `builtinProfiles`                                     |
| `tests/fixtures/readme-gate-on.txt`  | 1    | Rules line shows `Bash(git commit -m *)`                                    |
| `tests/commands-gate-on.test.ts`     | 1    | The literal `git-write allows: …` line                                      |
| `docs/design.md`                     | 1, 2 | Step 1: Baseline `git-write` paragraph. Step 2: other sections (see step 2) |
| `CHANGELOG.md`                       | 1, 2 | One bullet under `## Unreleased`, written in step 1 and extended in step 2  |
| `examples/config.json` (new)         | 2    | Baseline, `issues`, `git-write`                                             |
| `tests/example-config.test.ts` (new) | 2    | `/gate-check`, `issues`, example `git-write` and subagent rows              |
| `docs/architecture/architecture.md`  | 2    | Modules table row for `examples/`                                           |

Unchanged: `tests/fixtures/readme-gate-status.txt` (it shows only the description), README.md and SECURITY.md (Draft 13, #15).

## Steps

1. [step_1.md](./step_1.md): the built-in `git-write` with its data test, its `decide` table and the fixture update.
2. [step_2.md](./step_2.md): `examples/config.json` with its tests and the docs it changes.
