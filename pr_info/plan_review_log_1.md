# review-plan review log 1

## Round 1 — 2026-12-23

**Findings**:

pr_info/steps/step_11.md:55 — high — Step 10 and step 11 disagree on where the log folder comes from. Step 10 passes `logDir` into each `enqueue` call (step_10.md:45-50), and its drain uses a single `logDir` for the whole round. Step 11's `logged` has no `logDir` and calls `enqueue` without it (step_11.md:65), while its HOW says the queue reads it through `loadedGate`, which lives in `register.ts` (that nothing may import) and writes state as it loads. Pick one source, for example a `logDirOf(g)` callback passed in the way `transact` is, and make both steps use it.
pr_info/steps/step_10.md:93 — medium — The session id is read when the queue drains, not when the hook runs, and so is `promptId` (step_10.md:77). After `/clear` the process continues under a new session id, so lines queued before `/clear` but drained after it land in the new session's file with the wrong `session`, and `promptId` can belong to a later prompt. Start the `$.session.id()` and `$.session.info()` promises when the line is queued, as `clockOf` does, and add a test that queues lines across a `/clear`.
pr_info/steps/step_12.md:13 — medium — `logSession` from `session.end` must only run when `e.reason === "clear"`. `session.end` also fires on exit, `resume`, `other` and `unload`, and on `unload` `$` stops answering once the hook returns. Without the check these write session lines wrongly labelled `clear`, or set `logFailing`. Add a negative test to step 12's TESTS, for example `prompt_input_exit` writes no session line.
pr_info/steps/step_12.md:32 — medium — `sessionFacts($, g, trigger)` has no way to reach `loadDeps` or the trusted env. Both live in `register.ts`, which nothing may import, yet HOW (step_12.md:46) says the env names come through `loadDeps`. Pass a deps function or the trusted env into `logSession` and `sessionFacts`, and show it in the signatures.
pr_info/steps/step_10.md:1 — medium — Step 10 is too big for one commit: the new queue, switching the check lines, `/gate-why` over several files, `/gate-status`, removing the old writer, harness ops, a dependency-cruiser rule, moving tests and four doc rewrites, with 11 kit test cases. Move the pure `whyText(texts, args)` rework and its `tests/log-format.test.ts` cases into step 6, so step 10 is only wiring.
pr_info/steps/step_10.md:21 — medium — Once hooks stop awaiting the log, the kit tests have no reliable way to wait for a write. That covers today's `tool-hooks.test.ts` asserts on the file and `logFailing` right after `await $.tool.check`, and the new step 10 to 12 tests. The harness change only "answers `session.waitUntil`". It should keep the work it receives, or offer a `drained()` helper, and TESTS should say the assertions await it.
pr_info/steps/step_10.md:18 — medium — `log-hooks.ts` is a new module that uses `$`, but no structure test pins that it never writes state directly (`$.state.set`, `$.store`). The existing test in `tests/repo-structure.test.ts` covers only `register.ts`. Add `tests/repo-structure.test.ts` to step 10's WHERE and TESTS for `log-hooks.ts`.
pr_info/steps/step_11.md:40 — low — Every `command.run` that is not `gate-*` (for example `/clear`, `/model` or another plugin's command) goes into the main loop's skill history, though the issue tracks typed `/name` skills. Narrow the filter, or list this as a known gap next to "Whether a typed /skill raises command.run".
pr_info/steps/step_10.md:108 — low — The engine has no `$.fs.mkdir` op, and the kit's `fs.write` mock cannot show what the real engine does. `docs/mods-api-notes.md:261` already records that `$.fs.write` creates the folders it needs, so drop the conditional fallback.
pr_info/steps/step_2.md:14 — low — The coverage list in the `test:coverage` row of the `.claude/CLAUDE.md` Commands table also needs `log-lines.ts`. Add it to step 2's WHERE next to the `vitest.config.ts` change.

**Decisions**:

tasks

- Make step 10 and step 11 agree on where the log folder comes from. Pass a `logDirOf(g)` callback into the log queue the same way `transact` is passed. Use it in step 10's `enqueue` and drain (step_10.md:45-50) and in step 11's `logged` (step_11.md:55-65). Remove the claim in step 11's HOW that the queue reads the folder through `loadedGate` in `register.ts`.
- In step_10.md (around lines 77 and 93), start the `$.session.id()` and `$.session.info()` promises (session and promptId) when a line is queued, as `clockOf` does, not when the queue drains. Add a step 10 test that queues lines before a `/clear` and drains them after it, and checks that they land in the old session's file with the old session id and promptId.
- In step_12.md (around line 13), only call `logSession` from `session.end` when `e.reason === "clear"`. Add a negative test to step 12's TESTS: a `session.end` with reason `prompt_input_exit` (and `unload`) writes no session line and leaves `logFailing` unchanged.
- In step_12.md (lines 32 and 46), pass a deps function (or the trusted env) into `logSession` and `sessionFacts`, and show it in their signatures. Nothing must need to import `register.ts` to reach `loadDeps` or the env names.
- Move the pure `whyText(texts, args)` rework and its `tests/log-format.test.ts` cases from step_10.md into step_6.md, so step 10 holds only wiring. Update the WHERE, WHAT and TESTS of both steps.
- In step_10.md (around line 21), extend the kit harness so it keeps the promises passed to `session.waitUntil` and offers a `drained()` helper. Have step 10's TESTS state that existing `tool-hooks.test.ts` assertions on the log file and `logFailing`, and the new tests in steps 10 to 12, await `drained()` before they assert.
- Add `tests/repo-structure.test.ts` to step_10.md's WHERE and TESTS, with a case that `plugin/hooks/log-hooks.ts` never writes state directly (no `$.state.set`, no `$.store`).
- In step_11.md (around line 40), list as a known gap that every non-`gate-*` `command.run` (for example `/clear`, `/model` or another plugin's command) goes into the skill history. Put it next to the existing 'Whether a typed /skill raises command.run' item.
- In step_10.md (around line 108), drop the conditional `$.fs.mkdir` fallback. Rely on `$.fs.write` creating the folders it needs, as recorded in docs/mods-api-notes.md:261.
- In step_2.md (around line 14), add `.claude/CLAUDE.md` to WHERE: append `log-lines.ts` to the coverage list in the `test:coverage` row of the Commands table, next to the `vitest.config.ts` change.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-23

**Findings**:

`pr_info/steps/step_10.md:110` — high — The drain lists the log folder and reads the current part with a plain `list`/`read`, and any error sets `reason`. On a first run the folder and today's file don't exist yet. If `$.fs.list` or `$.fs.read` rejects on a missing path, nothing is ever written, because only `$.fs.write` creates the folder. Today's `readLog` guards with `$.fs.exists` for this reason. Treat a missing folder as an empty listing and a missing part as `""`, here and in `currentLogFile`/`sessionLogTexts`. Add kit tests for a first write into a folder that does not exist (the harness must reject `fs.list` and `fs.read` on missing paths so the test can fail).
`pr_info/steps/step_2.md:43` — high — `maskDeep` keeps keys and masks only by text pattern, so secrets in structured values pass through unmasked. Examples: an MCP argument `{ token: "abc" }` or `{ api_key: "…" }`; a headers object `{ Authorization: "Bearer x" }`; the JSON text step 3 makes for non-string arguments (`{"Authorization":"Bearer x"}` has a quote before the `:` and misses the regex). Mask a value whose key matches the secret-name pattern, let the header pattern allow a quoted key, and add the matching negative tests to step 2's TESTS.
`pr_info/steps/step_12.md:13` — medium — `session.start` fires once per process, so after `/clear` the only session line is the one queued from `session.end`. Its stamp takes `$.session.id()` while the old session ends, so the line likely lands in the old session's file and the new session's file starts with no environment or permission line. Say which session id the `/clear` line must carry (the new one), queue it so that it gets that id, and make step 12's `/clear` test (line 87) check which file and `session` it lands in.
`pr_info/steps/step_12.md:68` — medium — `classic.ConfigChange` "uses `logged` with an empty `fields`", which writes an extra line with no content and a kind outside the issue's 13 line kinds. The `build` should return `undefined` (no line) and only the `config-change` session line should be queued. A test should check that exactly one line, of kind `session`, is written.
`pr_info/steps/step_6.md:47` — medium — Dropping the session filter from `whyText` in step 6 makes `/gate-why` show other sessions' check lines from the shared old file until step 10. That is a user-visible regression across four commits, and the kit tests get rewritten twice. Keep the session filter in `whyText`: it does no harm with per-session files, and it keeps every commit correct.

**Decisions**:

tasks

- In step_10.md (around line 110), and in `currentLogFile` and `sessionLogTexts`, treat a missing log folder as an empty listing and a missing part file as `""`, instead of setting `reason`. Guard with `$.fs.exists` as today's `readLog` does, or catch the not-found case. Make the kit harness reject `fs.list` and `fs.read` on missing paths. Add kit tests for a first write into a folder that does not exist yet.
- In step_2.md (around line 43), make `maskDeep` mask any value whose key matches the secret-name pattern (for example `token`, `api_key`, `Authorization`), and let the header pattern match a quoted key such as `"Authorization":"Bearer x"`. Add negative tests to step 2's TESTS: `{ token: "abc" }`, `{ api_key: "…" }`, a headers object `{ Authorization: "Bearer x" }`, and the JSON text step 3 makes for non-string arguments. Each must come out masked.
- In step_12.md (around line 13), state that the `/clear` session line must carry the new session id. Queue it so its stamp resolves to that id, not to the id of the session that is ending. Make step 12's `/clear` test (around line 87) check which session file the line lands in and its `session` value.
- In step_12.md (around line 68), have `classic.ConfigChange`'s `build` return `undefined`, so no line is written with empty `fields`. Queue only the `config-change` session line. Add a test that checks exactly one line, of kind `session`, is written for a config change.
- In step_6.md (around line 47), keep the session filter in `whyText`, so `/gate-why` never shows other sessions' check lines from the shared file between step 6 and step 10. Adjust step 6's and step 10's TESTS so the kit tests are not rewritten twice.

**Changes**:

applied
applied
applied
applied
applied
applied

## Round 3 — 2026-12-23

**Findings**:

pr_info/steps/step_12.md:94 — high — The drain cannot build the `/clear` session line as planned. It has to call `sessionFacts($, g, deps, …)`, but in step 10 the drain only holds the `$`, `transact` and `logDirOf` of its last enqueue (step_10.md:97), and `enqueue`/`QueuedLine` (step_10.md:50-62) carry no `SessionDeps`. The line that triggers it is usually a `tool.check`, which has no deps. As written, the trusted env names (`MODE_GATE_MACHINE` and the rest) are out of reach there. Suggested fix: have `session.end` enqueue a pending `session` line whose `fields` closure captures `deps`, and have the drain hold it and stamp it with the first line from a different session. Or add `deps` to the queue context in step 10 and to `logged` in step 11.
pr_info/steps/step_10.md:153 — high — This TESTS item says the `gate.test.ts` `/gate-why` tests "only follow the new file location", which does not match the step. (1) "/gate-why without a session id shows all sessions" (gate.test.ts:349) has to become `Log: failing (no session id)`, per step_10.md:98. (2) Those tests run `/gate-why` straight after `await $.tool.check(...)`. Once the hook stops awaiting the write, they also need to await `drained()` first, but line 131 only requires that for assertions on a log file or on `logFailing`. Name these rewrites in WHERE and TESTS, or `npm run check` stays red.
pr_info/steps/step_11.md:36 — medium — The `tool.list` row filters on `next.origin.plugin === "engine"`, but the `build(e, r)` signature (step_11.md:27, ALGORITHM line 70) gets no `next`. So the engine-only filter and its negative test (line 82) cannot be built as specified. Pass `next.origin` (guarded) into `build`.

**Decisions**:

tasks

- Make the `/clear` session line buildable with the trusted env. In step_10.md (lines 50-62 and 97), add `deps: SessionDeps` to the queue context and to `QueuedLine`, so the drain can call `sessionFacts($, g, deps, …)`. Pass `deps` through `logged` in step_11.md. Have step_12.md's `session.end` hand its `deps` to the queued `/clear` session line, so the line no longer depends on the next `tool.check` having deps. Update step 12's signatures and its `/clear` test (around line 94).
- In step_10.md (around line 153), name the `gate.test.ts` `/gate-why` rewrites in WHERE and TESTS. (1) The 'without a session id shows all sessions' test (gate.test.ts:349) becomes a test that expects `Log: failing (no session id)`. (2) Every `/gate-why` test that runs right after `await $.tool.check(...)` must await `drained()` first. Widen the rule at step_10.md:131 so it covers `/gate-why` output as well as log-file and `logFailing` assertions.

**Changes**:

applied
applied
applied

## Round 4 — 2026-12-23

**Findings**:

pr_info/steps/step_11.md:23 — high — `logged(transact, logDirOf, deps, kind, build)` is built once at registration, when there is no `$`. But step 10 (`step_10.md:89`, `:109`) builds `transact` (which wraps `update($, GATE_REF, …)`), `logDirOf` (the hook's own lazy load) and `deps` (`loadDeps($)`) from each hook's `$`. As written, `logged` can't get the `$`-bound callbacks it needs. Fix: have `logged` take factories of `$` (for example `(\$) => Transact`), or build all three inside the returned hook.
pr_info/steps/step_12.md:66 — medium — the `classic.ConfigChange` body has to call `logSession($, …)` after `next(e)`. A `logged` builder `(e, r)` gets no `$`, so this hook can't be "a `logged` builder returning undefined". Name it as a hand-written pass-through body (same `.catch`, returns `next(e)`'s object).
pr_info/steps/step_9.md:62 — high — `logFailing` changes from a boolean to an optional reason string, and the status text changes from `log: failing` to `Log: failing (…)`. That breaks the existing `plugin/tests/tool-hooks.test.ts` asserts (`logFailing` `toBe(true)`/`toBe(false)`, `toContain("log: failing")`, lines 682–828). Step 9's WHERE and TESTS list that file only as integration and don't say those tests are rewritten, so the step can't leave `npm run check` green as planned.
pr_info/steps/step_10.md:122 — medium — `drain` returns early when `logDir` is `""` and never reaches `transact`. With no home folder, `after` steps (`withSkill`) are then dropped, and a stale `logFailing` reason is never cleared.
pr_info/steps/step_8.md:22 — medium — the log deny becomes `tree: true` on the whole `logDir`. A user config whose relative `logDir` is `.` or the project root would now deny writes to the whole project. No test or validation covers a `logDir` that contains the project root or home folder.

**Decisions**:

tasks

- In step_11.md (around line 23), give `logged` the `$`-bound callbacks it needs. Have it take factories of `$`, for example `transactOf: ($) => Transact`, `logDirOf: ($, g) => string` and `depsOf: ($) => SessionDeps`, or build all three inside the hook it returns from that hook's `$`. Update the signature, the ALGORITHM and the calls in step 11 and step 12 to match step_10.md:89 and :109.
- In step_9.md (around line 62), add `plugin/tests/tool-hooks.test.ts` to WHERE and TESTS as a rewrite. The `logFailing` asserts at lines 682-828 change from `toBe(true)`/`toBe(false)` to the optional reason string (defined or undefined), and `toContain("log: failing")` becomes `Log: failing (…)`. That keeps `npm run check` green after step 9.

**Changes**:

applied
applied
applied

## Round 5 — 2026-12-23

**Findings**:

pr_info/steps/step_11.md:33 — high — The `logged` builder signature is `build(e, r)`, and the ALGORITHM at :81 calls `build(e, r)`, so the builder never sees `next`. The `tool.list` row at :45 needs `next.origin.plugin === "engine"`, which the issue requires so that other mods' `$.tool.list()` calls are not logged. Its negative test at :95 therefore cannot be built as specified. Pass a guarded `next.origin` into `build`, or give `tool.list` its own hand-written pass-through body.
pr_info/steps/step_10.md:122 — medium — The drain reads `(await $.state.get(GATE)).value`, but the only state key is `GATE_REF` in `register.ts`. `tests/repo-structure.test.ts:192` pins the `"mode-gate"`/`"gate"` literals there, and `log-hooks.ts` cannot import `register.ts`. Hand in a gate reader the way `transact` is handed in, so the key is not duplicated.
pr_info/steps/step_1.md:31 — medium — The catch-all `command.run` (a gating event) gets a pass-through `.catch(($, e, next) => next(e))`. The documented rule says `agent.spawn` is the only pass-through exception: `.claude/CLAUDE.md:169`, `docs/architecture/architecture.md:52`, and the Failure text in `docs/design.md:245` and `:330`. No step updates those texts, and `docs/architecture/architecture.md` is not in any step's WHERE.

**Decisions**:

tasks

- In step_11.md (signature around line 33, ALGORITHM around line 81), give the `tool.list` row (line 45) access to `next.origin`. Either pass a guarded `next.origin` into `build(e, r, origin)`, or make `tool.list` its own hand-written pass-through body with the same `.catch`. Then the `next.origin.plugin === "engine"` filter and its negative test (line 95), that another mod's `$.tool.list()` call writes no line, can be built as specified.

**Changes**:

applied
applied
