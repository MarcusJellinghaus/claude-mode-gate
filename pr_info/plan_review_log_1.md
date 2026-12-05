# review-plan review log 1

## Round 1 — 2026-12-05

**Findings**:

pr_info/steps/step_1.md:70 — medium — The row "A Bash allow with a metacharacter in native mode does not allow" leaves out Claude Code's verdict. In native mode, a Claude Code allow with no matching rule passes through as allow, so a test built from this row with Claude Code allowing would contradict the native design. State that Claude Code asks (with none of `rule`/`setting`/`hook`/`plugin`) and that the metacharacter stops the profile allow from lifting that ask, so the result is Claude Code's ask.
pr_info/steps/step_8.md:13 — medium — Step 8 is too big for one TDD commit. It changes 4 production files and about 10 test files, and covers about 10 separate behaviours: snapshots, the fresh-load lookup, the failed-load refusal, `/gate-off` cleanup, the delegable flag, hints, the name-clash warning, `/gate-check` repo-profile listing, `/gate-status` and hot reload. Move the name-clash warning (`config.ts` `buildResult`, plus the `/gate-check` "Repo profiles" line) into its own step before the snapshot work, as the planning principles say to split large steps.
pr_info/steps/step_7.md:19 — low — Step 7 says "`ResultParts` gains `setUp: boolean` and `base: BaseMode`". But step 3 (pr_info/steps/step_3.md:71) already has `buildResult` set `base` from the checked file, and `buildResult` can only see it through `ResultParts`. So step 3 must already add `base` there. Make step 3 add `base` to `ResultParts` explicitly, and have step 7 add only `setUp`.
pr_info/steps/step_5.md:67 — low — `tests/gate-native.test.ts` leaves out two rows the issue lists through `gateDecision` in native mode. First: an interactive `.mode-gate.json` write still asks when an active profile allows the tool (step 2 tests this only in mod mode, and native is tested only headless). Second: a protected-path deny beats a Claude Code allow (step 4 tests this only at `checkPaths` level).

**Decisions**:

tasks

- In pr_info/steps/step_1.md:70, rewrite the row "A Bash allow with a metacharacter in native mode does not allow" so it states Claude Code's verdict: Claude Code asks, with none of `rule`/`setting`/`hook`/`plugin` set. Also state that the metacharacter stops the profile allow from lifting that ask, so the expected result is Claude Code's ask.
- Split pr_info/steps/step_8.md: move the name-clash warning (`config.ts` `buildResult`, plus the `/gate-check` "Repo profiles" line) and its tests into a new step that comes before the snapshot work. Renumber the later steps and update any cross-references between steps.
- In pr_info/steps/step_3.md, make step 3 add `base: BaseMode` to `ResultParts` explicitly, next to the line where `buildResult` sets `base` from the checked file. In pr_info/steps/step_7.md:19, change the text so step 7 adds only `setUp: boolean` to `ResultParts`.
- In pr_info/steps/step_5.md, add two native-mode rows to `tests/gate-native.test.ts` through `gateDecision`: (1) an interactive `.mode-gate.json` write still asks when an active profile allows the tool; (2) a protected-path deny beats a Claude Code allow.

**Changes**:

applied
applied
applied
applied
applied

## Round 2 — 2026-12-05

**Findings**:

pr_info/steps/step_9.md:13 — medium — Step 9 is still too big for one TDD commit. It adds the `GateState.repoProfiles` field and its `index.d.ts` copy, and refactors `loaded()` for 4 call sites (`effectiveInput`, `availableProfiles`, `activeProfiles`, `gateOffText`). It also cleans up `gateOff`/`allOff`, rewrites `gateOn` around the fresh load, wires `register.ts` and lists about 10 test groups across 7 test files. Split it in two. Step 9a: the snapshot state, `loaded(gate)`, the lookups, `/gate-off` cleanup and hot reload, tested on fixture states that already hold `repoProfiles`. Step 9b: `gateOn` with `fresh`, the failed-load refusal, the clash resolution, the available list and the `register.ts` wiring.
pr_info/steps/step_4.md:75 — low — The reason given for "No README/CHANGELOG change" is wrong. Step 3 (pr_info/steps/step_3.md:107) already documents the `base` key in README and CHANGELOG. From step 4 until step 5, a `"base": "native"` file has its risky-file asks dropped by `checkPaths`, while decisions still run in mod mode. Either move the step 3 README/CHANGELOG `base` text to step 5, or have step 4 note this temporary state.
pr_info/steps/step_7.md:14 — low — The issue lists `tests/config-hints.test.ts` as a test that pins not-set-up behaviour, and the summary lists it (pr_info/steps/summary.md:54), but no step's WHERE names it. Removing the `notSetUp` early return in step 7 changes the no-file result it checks, so add it to step 7's test list.
pr_info/steps/step_9.md:68 — low — The issue's test "A hot reload keeps the repo-profile snapshots and the start profiles" is only half covered. Step 9 tests only `repoProfiles`. Add the row that start profiles stay active on a hot reload in native mode, or put it in step 10's tests.

**Decisions**:

tasks

- Split pr_info/steps/step_9.md into two steps. Step 9a covers the `GateState.repoProfiles` field and its `plugin/types/index.d.ts` copy, `loaded(gate)` and its call sites (`effectiveInput`, `availableProfiles`, `activeProfiles`, `gateOffText`), the `gateOff`/`allOff` cleanup and hot reload. Test it on fixture states that already hold `repoProfiles`. Step 9b covers `gateOn` with the fresh load, the failed-load refusal, the clash resolution, the available list and the `register.ts` wiring. Give each step its own WHERE and test list, then renumber the later steps, their cross-references and pr_info/steps/summary.md.
- Move the README/CHANGELOG text for the `base` key from step 3 (pr_info/steps/step_3.md:107) to step 5, where native decisions take effect. Then correct the reason for "No README/CHANGELOG change" in pr_info/steps/step_4.md:75 so it matches.
- Add `tests/config-hints.test.ts` to the WHERE and test list in pr_info/steps/step_7.md. Update its not-set-up/no-file expectations to the result `buildResult` gives once the `notSetUp` early return is removed.
- In the hot-reload tests of the step that now covers hot reload (formerly pr_info/steps/step_9.md:68), add a row checking that start profiles stay active after a hot reload in native mode, alongside the existing `repoProfiles` snapshot row.

**Changes**:

applied
applied
applied
applied
applied

## Round 3 — 2026-12-05

**Findings**:

`pr_info/steps/step_5.md:14` — medium — Step 5's WHERE list leaves out `plugin/tests/gate.test.ts`. That kit test pins the old not-set-up note from `/gate-explain` (`NOT_SET_UP_NOTE` at `plugin/tests/gate.test.ts:603`, used by the test at line 730). Step 5 replaces that note with the `NATIVE` note, so `npm run check` fails until step 5 also adapts that kit test.

**Decisions**:

dismiss

**Changes**:

dismiss
