# review-plan review log 1

## Round 1 — 2026-12-01

**Findings**:

pr_info/steps/step_8.md:36 — high — The harness's bottom `tool.call` answers `{ deny: "bottom: ran" }` without calling `next`. The engine types say `tool.call` hooks run ahead of the permission check, and the test's own hook sits beneath `classic.PreToolUse` (index.d.ts:4034, 19108, 22098). So `tool.check` is probably never raised for `$.tool.call` rows. This is inferred from the type docs, not run.
pr_info/steps/step_8.md:90 — high — Probe row 2 expects a main-session Bash call with no rule to come back from `$.tool.call` with the headless deny message. With the step 8 harness, the mod's `tool.call` returns `next(e)` for a `bash-downgrade` ask, which reaches the harness bottom, so the result is `bottom: ran`. The probe would then mark the step blocked because of how the harness is built, not because of a kit limit.
pr_info/steps/step_8.md:100 — high — The matcher row expects `h.log` to contain `tool.check Read` after `$.tool.call({ tool: "Read" })`. That cannot appear if the harness's bottom `tool.call` answers before the permission check. The bottom `tool.call` needs a different design (for example, call `next` and answer at `tool.run`), or the row must assert something else.
pr_info/steps/step_8.md:107 — medium — "No config file: a subagent Bash call is not denied" is ambiguous through `$.tool.call`, because the default bottom answer is itself a deny (`bottom: ran`). The row should name the hook it uses and the exact result it expects.
pr_info/steps/step_7.md:47 — low — A converted `rule` ask builds its reason after the conversion, so the template `${verdict} by rule …` reads "deny by rule X" for an ask rule. Build the source text from the verdict before the conversion.
pr_info/steps/step_5.md:87 — low — `isVerdict` is private in `policy.ts`, and `claudeVerdictOr` is not defined anywhere. The step should say `gate.ts` adds a local helper, as it already says for `commandOf`, or that `policy.ts` exports `isVerdict`.
pr_info/steps/step_8.md:128 — low — When a floor job fails, the step says to write `.blocked.txt` and stop after the commit was already pushed. The summary says a blocked step leaves its work uncommitted. State that this blocked case comes after the push and is reported to the owner.

**Decisions**:

tasks

- pr_info/steps/step_8.md:36 — Redesign the harness's bottom `tool.call` so that the permission check still runs. It should call `next(e)` instead of answering `{ deny: "bottom: ran" }`, and the harness should answer at the bottom `tool.run` instead, for example `bottom: ran`. Note that the engine types (index.d.ts:4034, 19108, 22098) put `tool.call` ahead of the permission check, and that the probe must confirm this ordering.
- pr_info/steps/step_8.md:90 — Update probe row 2 to match the new harness. A main-session Bash call with no rule must come back from `$.tool.call` with the headless deny message, and must not fall through to the harness bottom. Make sure a `bash-downgrade` ask from the mod's `tool.call` cannot be read as `bottom: ran`, so a harness artefact cannot mark the step blocked.
- pr_info/steps/step_8.md:100 — Make the matcher row's expectation reachable. With the redesigned bottom, `$.tool.call({ tool: "Read" })` must reach the permission check, so `h.log` contains `tool.check Read`. If the redesign doesn't make that reachable, change the row to assert something it can observe.
- pr_info/steps/step_8.md:107 — Make the row 'No config file: a subagent Bash call is not denied' explicit. Name the hook it uses and the exact result it expects, for example the harness bottom's run marker, so that the result can't be confused with the bottom's own answer.
- pr_info/steps/step_7.md:47 — When a `rule` ask is converted, build the reason's source text from the verdict before the conversion. The message should say 'ask by rule X', not 'deny by rule X'. Add a test row for a converted ask rule that checks the reason text.
- pr_info/steps/step_5.md:87 — Settle the undefined helpers. Either state that `gate.ts` adds local `isVerdict` and `claudeVerdictOr` helpers, as the step already does for `commandOf`, or state that `policy.ts` exports `isVerdict` and define where `claudeVerdictOr` lives.
- pr_info/steps/step_8.md:128 — Resolve the conflict with the summary. State that a floor-job failure is the one blocked case that comes after the commit has been pushed: `.blocked.txt` is written and the owner is told. Every other blocked step leaves its work uncommitted.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-01

**Findings**:

pr_info/steps/step_8.md:116 — medium — Three kit rows depend on the harness's bottom `tool.run` answer `{ result: "bottom: ran" }`: the allowed Bash row here, the "No config file" row at :122, and the matcher reasoning. No probe row first checks that the kit raises `tool.run` after an allowed `tool.check`, or that it accepts a plain-string `result` for Bash. The engine checks a hook's answer against the tool's output schema (index.d.ts:18681), and probe row 2 covers only the deny path. Add a probe row for the run path, with the same `.blocked.txt` rule. If the exact result is not reliable, assert `tool.run Bash` in `h.log` instead.
pr_info/steps/step_2.md:19 — medium — Step 2 exports `LoadedGate`, but nothing imports it until `register.ts` does in step 8, and the step 2 tests are not required to import it. knip reports unused exported types, so `npm run deadcode` (part of `npm run check`) can fail in steps 2–7. The knip fallback in step 4 covers only `gate.ts`. Export `LoadedGate` in step 8, or have `tests/commands-live.test.ts` import it.
pr_info/steps/step_4.md:22 — low — If step 4 adds `plugin/hooks/gate.ts` to knip's `entry`, nothing removes it after step 8, when `register.ts` imports it. knip never reports unused exports of an entry file, so the dead-code gate stays off for a security-path module. Remove the entry in step 8.
pr_info/steps/step_4.md:84 — low — The normaliser rows pass fresh object literals with `command`, `consent` or `requestMeta` to `callFromToolCall(e: ToolCallLike)`. `ToolCallLike` has no index signature, so strict `tsc` rejects them as excess properties and the step 4 tests fail `typecheck`. Give `ToolCallLike` a `readonly [key: string]: unknown` index signature, or state how the rows avoid the check.

**Decisions**:

tasks

- pr_info/steps/step_8.md:116 — Add a probe row for the run path, with the same `.blocked.txt` rule as probe row 2. It should check that the kit raises `tool.run` after an allowed `tool.check`, and that the kit accepts the bottom's plain-string `result` for Bash (the output schema is checked at index.d.ts:18681). In the allowed Bash row (:116), the 'No config file' row (:122) and the matcher reasoning, assert `tool.run Bash` in `h.log` rather than the exact `bottom: ran` result, unless the probe shows that the result is reliable.
- pr_info/steps/step_2.md:19 — Stop `npm run deadcode` from failing on an unused `LoadedGate` export in steps 2–7. Either add the `export` only in step 8, when `register.ts` imports it, or have `tests/commands-live.test.ts` import `LoadedGate` from step 2 onwards.
- pr_info/steps/step_4.md:22 — If step 4 adds `plugin/hooks/gate.ts` to knip's `entry`, add an instruction to step 8 that removes it once `register.ts` imports `gate.ts`. That way knip checks the module's exports again.
- pr_info/steps/step_4.md:84 — Make the normaliser test rows pass strict `tsc`. Either give `ToolCallLike` a `readonly [key: string]: unknown` index signature, or state that the rows assign their inputs to typed variables first, so that the excess-property check doesn't reject `command`, `consent` or `requestMeta`.

**Changes**:

applied
applied
applied
applied
applied

## Round 3 — 2026-12-01

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
