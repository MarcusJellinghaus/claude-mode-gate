# Summary: native base mode (issue #83)

Native mode starts from Claude Code's own permissions (user, project and local settings, as Claude Code evaluates them) without a central mode-gate baseline. Mode-gate profiles are relative changes on top: extra allows, asks and denies. The issue body (#83) holds every owner decision; this plan implements it with the simplifications agreed in the review.

Read first: `.claude/CLAUDE.md`, `docs/design.md` (Decision order, Where profiles live, Subagents, Protected paths, Decision log), and issue #83 (`github_issue_view(83, body_file=".scratch/issue_83_body.md")`).

## Behaviour in one table

|                      | No user file                            | File with `"base": "native"`                   | File without `base` (mod)                     | Failed load                    |
| -------------------- | --------------------------------------- | ---------------------------------------------- | --------------------------------------------- | ------------------------------ |
| Mode                 | native                                  | native                                         | mod (as today)                                | mod, empty baseline (as today) |
| Baseline             | none                                    | none (`baseline` key is an error)              | `baseline` key                                | empty                          |
| Profiles             | built-ins; repo profiles via `/gate-on` | built-ins + user; repo profiles via `/gate-on` | built-ins + user; repo profiles are proposals | none                           |
| `MODE_GATE_PROFILES` | built-in names; again after `/clear`    | built-in + user names; again after `/clear`    | as today (first start only)                   | none                           |
| Log                  | none                                    | `logDir`                                       | `logDir`                                      | as today                       |
| `redirectHints`      | built-in only                           | user + built-in                                | user + built-in                               | built-in only                  |

Native decisions: no step 1 (subagent Bash), no Bash downgrade, a Claude Code ask carrying `rule` (or `setting`, `hook`, `plugin`) is not lifted by a profile allow. Path guards: protected-path denies, the cannot-verify deny, field asks, the assignment deny and the `.mode-gate.json` ask apply; risky-file asks do not. The version rule, the deny ceiling, headless conversion and the assignment check apply in both modes.

## Architectural and design changes

1. **Mode as data.** `policy.ts` exports `type BaseMode = "native" | "mod"` (not `Mode`, which `setup.ts` uses locally, and not `Base`, which `guards.ts` uses locally). `DecideInput.mode` is required, so the compiler finds every caller. `config.ts`'s `covers()` passes `"mod"`.
2. **One mode reader.** `commands.ts` exports `modeOf(result: LoadResult): BaseMode` = `result.ok && result.base === "native" ? "native" : "mod"`. A failed load and a config stored before this change (no `base`) read as mod, the stricter side; a `/clear` reloads.
3. **"Not set up" is no longer a decision state.** `gate.ts` loses `notSetUpDecision`; `GateInput.setUp` becomes `mode`. `LoadResult`'s `setUp` keeps one meaning: a user file exists. It still drives logging, texts and `/gate-setup`; decisions key only on `modeOf`.
4. **One success shape of `LoadResult`.** The two `ok: true` variants merge into `{ ok: true; setUp: boolean; base: BaseMode; config; configPath?; logDir; startProfiles: string[]; warnings }`. The no-file result goes through the same loader path as a file (built-ins, proposals, start profiles), with `setUp: false, base: "native"`.
5. **Repo-profile snapshots.** `GateState.repoProfiles?: Record<string, Profile>` holds what `/gate-on` switched on from `.mode-gate.json`. The private `loaded()` in `commands.ts` takes the gate and merges the snapshots under the stored profiles (user and built-in win), so `effectiveInput`, `availableProfiles`, `/gate-status`, `/gate-off` and the assignment check see them without new call sites. `reset()`'s whitelist drops them; `start()` keeps them on a hot reload.
6. **Start profiles after `/clear` without a new field.** A started gate without a stored config exists only after `reset()`. `withConfig` stores a native config into such a gate and adds the config's `startProfiles` to `active`. Repeated `/clear`s, a file switched to mod mode before the reload, and mod mode all follow from this.
7. **`/gate-setup` reload drops snapshots.** `replaceConfig` (used only by the `/gate-setup` reload, which always ends in mod mode or a failed load) removes every snapshot and its name from `active`; `register.ts` revokes them with `revoke(after, switchedOff(before, after))`.
8. **Path guards by mode.** `checkPaths` takes `mode` instead of `setUp`. In native mode it filters risky-file asks out before ranking, keeping denies, cannot-verify results (a deny in native mode), field asks and the `.mode-gate.json` ask. The `.mode-gate.json` file name moves to `paths.ts` (`PROJECT_FILE_NAME`), shared by `config.ts` and `guards.ts`.
9. **No change to the version rule.** In native mode step 1 and the downgrade never fire, so `versionRule` already lets Claude Code's verdict stand; only tests are added.
10. **`/gate-on` reads the fresh load.** `register.ts` already loads the config fresh for `/gate-on`; it now passes that result as a fourth argument. Lookup order: stored profiles, then active snapshots (kept as they are), then the fresh proposals. A failed fresh load refuses every other name with the load error.

Interpretation recorded here: "every name outside the stored profiles is refused" counts an active snapshot as stored, so `/gate-on` on an active repo profile answers "Already active" even when the fresh load fails. This keeps the issue's rule that `/gate-on` again keeps the snapshot.

## Files

Modified, production:

- `plugin/hooks/policy.ts` — `BaseMode`, `DecideInput.mode`, native step 1/downgrade skip, `rule` as protected ask in native mode.
- `plugin/hooks/paths.ts` — `PROJECT_FILE_NAME`.
- `plugin/hooks/guards.ts` — `.mode-gate.json` ask, `checkPaths` `mode`, native risky-ask filter, cannot-verify by mode, native redirect reason.
- `plugin/hooks/config.ts` — `base` key, native-file `baseline` error, `base` ignored in project files, merged success variant, no-file result with built-ins, proposals and start profiles, name-clash warning.
- `plugin/hooks/gate.ts` — `mode` replaces `setUp`; `notSetUpDecision` removed; headless rule in both modes.
- `plugin/hooks/commands.ts` — `modeOf`, `repoProfiles`, `loaded(gate)`, `/gate-on` with fresh load, `/gate-off`, `withConfig` start profiles, `replaceConfig` drop, native texts.
- `plugin/hooks/log-format.ts` — native band texts, no-log text for `/gate-why`.
- `plugin/hooks/explain.ts` — `mode` flag, native note, conversions in both modes, `UNLESS_PROTECTED` by mode.
- `plugin/hooks/setup.ts` — switch line, native-file refusals, `write` refusal text, `NOT_SET_UP` text.
- `plugin/hooks/register.ts` — wiring of all of the above.
- `plugin/types/index.d.ts` — `ModeGateLoadResult`, `ModeGateState` copies.
- `mode-gate.schema.json` — `base`.

Modified, docs and metadata: `README.md`, `CHANGELOG.md`, `SECURITY.md`, `docs/design.md`, `.claude/CLAUDE.md`, `package.json` (description), `plugin/.claude-plugin/plugin.json` (description).

Modified, tests: `tests/fixtures/policy/builders.ts`, `tests/policy.test.ts`, `tests/assignment.test.ts`, `tests/config-data.test.ts`, `tests/config.test.ts`, `tests/example-config.test.ts`, `tests/guards-fixtures.ts`, `tests/guards.test.ts`, `tests/guards-verify.test.ts`, `tests/guards-hints.test.ts`, `tests/guards-containment.test.ts`, `tests/config-not-set-up.test.ts`, `tests/config-hints.test.ts`, `tests/config-schema.test.ts`, `tests/gate-path.test.ts`, `tests/gate-hints.test.ts`, `tests/explain-text.test.ts`, `tests/log-format.test.ts`, `tests/commands-fixtures.ts`, `tests/commands-state.test.ts`, `tests/commands-live.test.ts`, `tests/commands-gate-on.test.ts`, `tests/commands-gate-off.test.ts`, `tests/commands-status.test.ts`, `tests/commands-check.test.ts`, `tests/setup.test.ts`, `tests/fixtures/setup/inputs.ts`, `plugin/tests/gate.test.ts`, `plugin/tests/guard-hooks.test.ts`, `plugin/tests/tool-hooks.test.ts`.

Created, tests (new behaviour goes into new files, because `plugin/tests/tool-hooks.test.ts` and `tests/gate-path.test.ts` already exceed the 750-line limit):

- `tests/fixtures/policy/native.ts`, `tests/policy-native.test.ts`
- `tests/guards-native.test.ts`
- `tests/config-native.test.ts`
- `tests/gate-native.test.ts`
- `tests/commands-native.test.ts`
- `plugin/tests/native.test.ts`

No new production module. Architecture rules in `.claude/CLAUDE.md` hold: `BaseMode` lives in `policy.ts`, so every module that needs it imports it as a type from there.

## Steps

1. `policy.ts`: native decisions behind a required `mode` input (callers pass `"mod"`).
2. `.mode-gate.json` ask in every mode (`paths.ts`, `guards.ts`, `config.ts`).
3. `config.ts`: the `base` key and the merged success shape (`LoadResult`, schema, types copy).
4. `guards.ts`: `checkPaths` and `redirectHint` by mode; `modeOf`.
5. `gate.ts` and wiring: decisions by mode; no file becomes native.
6. Native texts: band, `/gate-status`, `/gate-check`, `/gate-off`, `/gate-why`.
7. No-file load with built-ins and start profiles; `/gate-on` without the not-set-up refusal.
8. Repo-profile name clash warning and the `/gate-check` repo-profile line.
9. Repo-profile snapshots in the gate state: lookups, `/gate-off`, hot reload.
10. `/gate-on` switches on repo profiles from the fresh load in native mode.
11. Start profiles after `/clear` in native mode.
12. `/gate-setup` in native mode and the reload into mod mode.
13. Design and security docs, descriptions.

Every step: TDD (tests first), `npm run format`, `npm run check` green, one commit through `git_commit` with explicit `paths`. Behaviour changes update `README.md` and `CHANGELOG.md` in the same commit. If a decision of issue #83 cannot be implemented as written, write one line to `pr_info/.blocked.txt` and stop.
