# Plan Review Log 2 — issue #6

Supervised plan review of `pr_info/steps/` after the step 6 redesign (contract as a checked copy, issue #6 decision 6). Steps 1–5 are complete; the review focuses on steps 6–9.

## Round 1 — 2026-11-30

**Findings**:

- No rebase needed; the step 6 contract copy matches the sources field for field.
- 1: step 8 removes a knip entry step 1 never added.
- 2: step 8 kit origin test reuses a vitest fixture the kit cannot import, with bare strings that are not valid `PromptOrigin` values.
- 3: the repo-structure grep checks guard facts step 7 introduces, and step 8 is the largest step.
- 4: the harness `state.set` recorder must pass writes on with `next(e)`.
- 5: step 7 filters env values for no benefit (`ModeGateEnv` accepts `undefined`).
- 6: step 7 names a stale engine-types path.
- 7: step 9 items 2 and 8 leave the target to a search; the line-number note is obsolete.
- 8: step 9 item 12 leaves the claim 10 heading status stale.
- 9: unset `headless` is tested only at the pure level; the acceptance criterion asks for a kit test.
- 10: the step 6 probe used a literal `$.state.set`, not `update(GATE_REF, …)`.

**Decisions**: accept 1–8 and 10 as plan improvements (3 as step balancing); ask the owner about 9.

**User decisions**: finding 9: A, add one kit test to step 7 (`/gate-on` with origin `sdk` and no `session.start` acts).

**Changes**: `step_1.md`, `step_7.md`, `step_8.md`, `step_9.md`, `summary.md` updated; `Decisions.md` created.

**Status**: committed

## Round 2 — 2026-11-30

**Findings**:

- Round 1 fixes verified correct and consistent; the step 6 contract copy still matches the sources.
- 1: step 9 item 2 adds a `$.session.root()` sentence but leaves the State bullet's `$.session.cwd()` sentence, so `docs/design.md` would name both.
- 2: step 8 tests 2 and 3 cannot set up `assignments`, `pending`, `seenIds` or `logFailing` (nothing in #6 writes them), so parts pass vacuously and the hot-reload criterion is not fully checked.

**Decisions**: accept both as plan improvements.

**User decisions**: none.

**Changes**: `step_9.md` items 1 and 2 (exact spans, `root()` replaces the `cwd()` sentence); `step_7.md` harness `seed` option (first write of `gate` only); `step_8.md` tests 2 and 3 seed and assert those keys, with a fallback to step 1's pure rows.

**Status**: committed

## Round 3 — 2026-11-30

**Findings**:

- Round 2 changes verified: the `seed` rewrite fits the engine's `state.set` hook types (the value is a hook's to rewrite), and step 9 items 1 and 2 no longer overlap.
- 1: step 8 test 7 must check the five `env.get` names, but `mock.env` cannot report them and a second plain `env.get` hook throws.
- 2: step 8 test 3 seeds only the first write, so a second `session.end` in the same test starts from a reset state; "empties `active`" was vacuous too.
- 3: step 7's fallback (move the registration) cannot help, because the harness, not the kit, answers `command.register`.
- 4: step 7 test 4 lacked the issue's fallback for a kit that fires `session.start` by itself.

**Decisions**: accept all four as plan improvements. For step 8 test 1 the engineer pointed the pure fallback at step 1's `start` rows (it checks the initial state), not at `gateOn`; accepted.

**User decisions**: none.

**Changes**: `step_7.md` harness answers `env.get` with its own recording hook, test 4 fallback, the `command.run` precondition now blocks; `step_8.md` test 1 fallback, test 3 split per reason with a profile switched on first, test 7 asserts the recorded names.

**Status**: committed

## Round 4 — 2026-11-30

**Findings**:

- Round 3 changes verified: the harness registers each event once (seed and forced miss are options on the one `state.set` recorder), test 3 fits `reset`, and the `command.run` precondition is right to block.
- 1: step 7 test 4's fallback cannot show up until step 8 wires `session.start`, and step 8 did not re-check it.
- 2: step 7 built the harness `seed` option although no step 7 test uses it (KISS, test-first).

**Decisions**: accept both as plan improvements.

**User decisions**: none.

**Changes**: `step_7.md` drops the `seed` text; `step_8.md` adds the `seed` option as a harness extension (WHERE, prompt and a Tests subsection) and re-checks step 7's test 4 once `session.start` is wired; `summary.md` step 8 line names the `seed` option.

**Status**: committed

## Round 5 — 2026-11-30

**Findings**:

- Round 4 changes verified: `seed` appears only in step 8, fits the engine types, and works because tests 2 and 3 are separate kit tests.
- 1: step 8 tests 3, 5 and 7 assert on `fs.*`, `settings.read`, `session.root` and `command.register` calls (and their order), which step 7's harness does not record.
- 2: the sign that the kit fired `session.start` by itself ("a `state.set` before the first `$` call") can never occur, since the first `$` call loads the plugins.
- 3: step 8 test 8 (lazy load must not overwrite) needs the same kit abilities as step 7's race test but had no forced-miss fallback.

**Decisions**: accept all three as plan improvements.

**User decisions**: none.

**Changes**: `step_8.md` adds an ordered call log next to `seed` and points tests 3, 5 and 7 at it, replaces the `session.start` sign with an observable one, and gives test 8 the forced-miss path; `step_7.md` makes the forced-miss option take the competing value as a parameter; `summary.md` step 8 line names the call log.

**Status**: committed

## Round 6 — 2026-11-30

**Findings**:

- Round 5 changes verified: the call log lives in step 8, the new `session.start` sign is observable, and test 8's main path fits `withConfig`; the new hooks do not trip `check:catch`, knip or `arch`.
- 1: test 8's forced-miss path ran after a reset, so the forced miss fired on the reset's write and the test would see config A, not B.
- 2: the call log did not record `gate` writes, so test 5's order check ("registered before the state starts") could not be made and was vacuous when the load rejects.

**Decisions**: accept both as plan improvements, with the reviewer's preferred fixes.

**User decisions**: none.

**Changes**: `step_8.md` call log also records each `state.set` of `gate`; test 5 checks all four `command.register` entries come before the first `gate` write; test 8's forced-miss path starts from an unset `gate` with no reset.

**Status**: committed

## Round 7 — 2026-11-30

**Findings**:

- Round 6 changes verified: test 5's order check holds in both failure cases, test 3's window ends at a recorded write, and test 8's forced-miss path matches `StateSetResult`; every #6 acceptance criterion maps to a test.
- 1: the earlier `plugin:validate` probe had a `$.state.set` of `gate` in the module; step 6 ships the contract while `register.ts` is still the stub, so validate with a declared but unused key was unchecked.

**Decisions**: accept; settle it by probe instead of adding an untested fallback.

**User decisions**: none.

**Changes**: probe (reverted, tree clean): `plugin:validate --strict` passed with the step 6 contract and `types` entry and the stub `register.ts` ("declares state: mode-gate.gate", no warning). `step_6.md` line 15 records it; no fallback needed.

**Status**: committed

## Round 8 — 2026-11-30

**Findings**:

- Contract, engine API, gates and step 9 anchors re-checked with no issue.
- 1: no test checks the #6 criterion that a handler returns the message from the last `fn` call; the miss-causing tests check only the stored state and a later `/gate-status`.

**Decisions**: ask the owner whether to apply it or end the review here.

**User decisions**: the owner asked to cap the review rather than loop further, and chose to apply this finding and end after round 8 (no round 9).

**Changes**: `step_8.md` test 8 asserts that the held `/gate-status` returns text built from config B, on the main and the forced-miss path.

**Status**: committed

## Final Status

- **Rounds:** 8. Commits: `8cf3240`, `724cc4f`, `1fd00e3`, `d065f48`, `d4ab93e`, `e06b033`, `6bf9b36`, plus this round's commit.
- **Owner decisions:** option A for the unset-`headless` kit test (round 1); end the review after round 8 (round 8).
- **Outcome:** no critical findings in any round; the design agreed before the review (step 6's checked-copy contract, issue #6 decision 6) is unchanged. Changes were test-feasibility and step-balancing fixes in steps 7–9.
- **Plan state:** steps 1–5 done; steps 6–9 reviewed and ready. Issue #6 still has `status-06f-blocked:implementation-blocked`; the status label must be changed before implementation resumes at step 6.
