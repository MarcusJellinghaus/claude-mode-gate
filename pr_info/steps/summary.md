# Summary: `/gate-explain` (issue #10, Draft 08 of epic #16)

## Goal

`/gate-explain [--agent <id>] <tool> <input>` shows, for one call, what the gate would decide and why: verdict, source, rule, profile, message, rule chain and notes. It uses the same decision code as the live hooks and has no side effects.

## Architectural / design changes

- **New pure module `plugin/hooks/explain.ts`.** Imports only types from `policy.ts`, no `$`, no runtime imports. Two exports only:
  - `parseExplainArgs(args: string)` → `{ call: Call } | { usage: string }`.
  - `explainText(d: Decision, flags: { setUp; configOk; headless; versionOk; agent })` → `string`.
  - Everything else (note texts, the headless-conversion check, the chain printer, the usage text) is private. `register.ts` names the flags type as `Parameters<typeof explainText>[1]`, as `bandInput` does for `bandText`, so no type is exported only for tests (knip).
  - Gates: coverage include list (95% per file), two dependency-cruiser rules modelled on `assignment-*`, a `tests/repo-structure.test.ts` row, `/** */` doc comments on both exports.
- **One decide path.** No change to `gate.ts`. Explain calls `gateDecision` with `claude: { decision: "allow" }` (the stand-in, as in `tool.call`), `withChain: true`, no ceiling, and `deps` from the same `depsFor` the live hooks use.
- **Shared guard list in `register.ts`.** New private helper `guardList($, g, call, setUp, headless)` → `{ hit, requested, guards }`: the path guard (`pathGuard`, with its read-only `$.fs.stat` walk) plus #8's assignment guard. `tool.check` and explain both use it; `tool.check` still runs `pathGuard` once and keeps the pending-record write, toast and log call outside it.
- **`--agent <id>` by stripping, not by branching.** Explain passes `{ ...g, assignments: {}, pending: {} }` to `depsFor` and `guardList`. The id is then unbound: baseline plus the main session's deny and ask lists, an empty held set, `availableProfiles` returns `[]`. So the generic subagent hint, the marker deny for any name, and "a real assignment changes nothing" all follow with no extra code. `explain.ts` only adds the approximation note (`flags.agent`).
- **Headless conversion check** lives privately in `explain.ts`: set up, `headless`, verdict `deny`, source in `rule | guard | bash-downgrade | malformed | version`, and `d.chain?.at(-1)?.cls !== "deny"`. The table test pins it against `gateDecision`.
- **Notes**, pushed in this fixed order: approximation, source note(s), version note (when `versionOk !== true` and source is not `version`), managed-settings note (every non-deny), config-invalid, not-set-up.
- **Command registration.** One more `COMMANDS` entry (`gate-explain`, `immediate: true`, description, `argumentHint`) and one `command.run` hook with a `.catch` returning `failureText("gate-explain")`. No log write, no toast, no pending or bound record. `loadedGate` may lazily store the config (accepted by the issue).

## Files created or modified

| File                                           | Change                                                                                              | Step |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---- |
| `plugin/hooks/explain.ts`                      | new: `parseExplainArgs` (step 1), `explainText` (step 2)                                            | 1, 2 |
| `tests/explain-parse.test.ts`                  | new: parsing tests                                                                                  | 1    |
| `vitest.config.ts`                             | coverage include `plugin/hooks/explain.ts`                                                          | 1    |
| `.dependency-cruiser.cjs`                      | rules `explain-imports-only-policy`, `explain-imports-only-types`                                   | 1    |
| `tests/repo-structure.test.ts`                 | row: `explain.ts` free of `$` runtime and runtime imports                                           | 1    |
| `tests/explain-text.test.ts`                   | new: per-source table test with `gateDecision`, fixture tests                                       | 2    |
| `tests/fixtures/readme-gate-explain-bash.txt`  | new fixture                                                                                         | 2    |
| `tests/fixtures/readme-gate-explain-json.txt`  | new fixture                                                                                         | 2    |
| `tests/fixtures/readme-gate-explain-agent.txt` | new fixture                                                                                         | 2    |
| `.claude/CLAUDE.md`                            | `test:coverage` row; Architecture rules line for `explain.ts`                                       | 2    |
| `docs/architecture/architecture.md`            | Modules row and Rules line for `explain.ts`                                                         | 2    |
| `plugin/hooks/register.ts`                     | `guardList` helper used by `tool.check` (step 3); `COMMANDS` entry and `gate-explain` hook (step 4) | 3, 4 |
| `plugin/tests/gate.test.ts`                    | command pins (six commands); explain kit rows                                                       | 4    |
| `plugin/tests/guard-hooks.test.ts`             | path-parity row                                                                                     | 4    |
| `plugin/tests/tool-hooks.test.ts`              | subagent parity row                                                                                 | 4    |
| `README.md`, `CHANGELOG.md`                    | `/gate-explain` in the command list, changelog line                                                 | 4    |
| `docs/design.md`                               | the seven passages listed in the issue                                                              | 4    |

## Steps

1. `explain.ts` argument parsing, with its gates.
2. `explain.ts` decision text and notes, the fixtures and the module docs.
3. `guardList` helper in `register.ts`, used by `tool.check` (refactor, no behaviour change).
4. The `/gate-explain` command: registration, hook, kit rows, user docs.

Each step is one commit: tests first, then code, then `npm run format`, `npm run check`, `git_commit` with explicit `paths`, `git_push`.
