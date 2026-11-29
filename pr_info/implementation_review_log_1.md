# review-implementation review log 1

## Round 1 — 2026-11-29

**Findings**:

docs/design.md:230 — medium — The branch commits `plugin/tsconfig.json`, which the plan didn't include. It extends the gitignored laid `plugin/.claude-plugin/types/tsconfig.json`, so vitest can no longer transform `plugin/hooks/*` until the types are laid. On a fresh clone, `npm run test -- tests/<name>.test.ts` fails until `npm run typecheck` or `npm run types:lay` has run. This reverses the issue's constraint that the `unit-tests` job lays no types. Only CHANGELOG.md:10 records it: the "Manifest and engine types" paragraph, the plugin layout and the `.claude/CLAUDE.md` `test` row still don't say that vitest needs the laid types.
plugin/hooks/config.ts:117 — low — The `KNOWN_TOOLS` comment still points at `.claude-plugin/types/claude-code-tools/index.d.ts`. From the repo root that path is now `plugin/.claude-plugin/types/claude-code-tools/index.d.ts`, and the issue asks for every path naming `.claude-plugin` to be updated.

**Decisions**:

tasks

- Remove the fresh-clone dependency on laid types that `plugin/tsconfig.json` introduces. It extends the gitignored `plugin/.claude-plugin/types/tsconfig.json`, which breaks vitest's transform of `plugin/hooks/*`. Fix it so that `npm run test` and `npm run test -- tests/<name>.test.ts` pass on a fresh clone without `npm run typecheck` or `npm run types:lay`, as the issue requires (the `unit-tests` job lays no types). Either make `plugin/tsconfig.json` self-contained, with no `extends` to the laid file, or point vitest's esbuild/tsconfig resolution away from it. Then confirm it by running `npm run test` with `plugin/.claude-plugin/types/` absent. If the dependency truly cannot be removed, record it consistently instead: in the `docs/design.md` "Manifest and engine types" paragraph and plugin layout, and in the `.claude/CLAUDE.md` `test` row, not only in CHANGELOG.md.
- Update the `KNOWN_TOOLS` comment at `plugin/hooks/config.ts:117` so it references `plugin/.claude-plugin/types/claude-code-tools/index.d.ts` instead of `.claude-plugin/types/claude-code-tools/index.d.ts`. Also check for any other remaining repo-root path that still names `.claude-plugin` without the `plugin/` prefix, and fix it.

**Changes**:

applied
not applied: Bash is turned off in this session, so I couldn't run npm run test, and the task requires confirming the fix that way. I found a likely fix in the Vite 8.3.8 source but haven't run it, so I left it out rather than commit it unverified. Vitest transforms through transformWithOxc, which takes its tsconfig from a cache built with Vite's top-level tsconfig option (new TsconfigCache(config.tsconfig), node_modules/vite/dist/node/chunks/node.js:7587). So adding tsconfig: "tsconfig.json" at the top level of vitest.config.ts should make vitest read the root tsconfig, which needs no laid file, and stop reading plugin/tsconfig.json. If a test run confirms it, three more changes follow: remove npm run types:lay from the unit-tests and mutation-tests jobs (.github/workflows/ci.yml:229,243), replace the jobsTestingBeforeTypesLay test (tests/repo-structure.test.ts:61-78), and reword CHANGELOG.md:10. Either way plugin/tsconfig.json is unchanged: I pointed it at a missing file to simulate a fresh clone, then restored the exact original content (it doesn't appear in git status).
applied
