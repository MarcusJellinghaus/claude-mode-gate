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
