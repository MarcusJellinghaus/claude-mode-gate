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
