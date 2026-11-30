# review-implementation review log 1

## Round 1 — 2026-11-30

**Findings**:

plugin/hooks/register.ts:92 — low — `checkVersion` turns a `$.session.version()` answer that is null or not an object (for example from another plugin) into "no version", but no kit test covers that branch. The harness `version` option can only give a valid answer or leave the call unanswered. If this narrowing broke, the hook would throw at `found.base` and fall into the `.catch` path, which writes no `versionOk`. Add a harness option that answers with `null` and a kit test that expects the "unknown" warning and `versionOk: false`.

**Decisions**:

tasks

- Add a harness option in the plugin kit test harness that makes `$.session.version()` answer with `null` (and, if simple, a non-object value), then add a kit test in `plugin/tests/` that covers the narrowing in `checkVersion` (plugin/hooks/register.ts:92): with a null answer, session start shows the 'unknown version' warning and sets `versionOk: false` in the gate state.

**Changes**:

applied
applied — not verified: Bash is disabled in this session, so I could not run npm run format, npm run check or npm run plugin:test.

## Round 2 — 2026-11-30

**Findings**:

plugin/hooks/register.ts:90 — low — The null/non-object check on the `$.session.version()` answer (lines 90–94) never changes the result. `versionPasses` already runs inside the same try, so a `null` answer throws at `found.base` and the catch handles it. A non-object answer has no `base` or `version` and fails the check anyway. The comment on line 90 says the opposite. The round-1 tests at plugin/tests/gate.test.ts:253 (`versionAnswer` `null` and `42`) pass with or without this check, so they test nothing extra. Either drop the check, the `versionAnswer` harness option and those tests (KISS), or correct the comment and call it defence in depth.
plugin/tests/harness.ts:39 — low — In the harness, `version: null` means "leave the call unanswered, so it rejects", while `versionAnswer: null` (line 41) means "answer with null". Two options that read alike do opposite things, which makes the "rejected call" test at plugin/tests/gate.test.ts:246 easy to misread. Name the first case explicitly, for example `version: "unanswered"`.
claude.bat:15 — low — When `node` is missing, the launcher pauses but prints no `WARNING:` line, only cmd's "'node' is not recognized" and "Press a key to continue". Before this change it printed a warning naming the version and the fix. `claude.sh:14` has the same gap. Requirement 4 is met (it still pauses), but the user is not told why it paused.

**Decisions**:

tasks

- Remove the redundant null/non-object check and its misleading comment at plugin/hooks/register.ts:90-94, so `checkVersion` relies on the existing try/catch around `versionPasses`. Keep the `versionAnswer` harness option and the `null` and `42` tests at plugin/tests/gate.test.ts:253: they test the behaviour (an 'unknown' warning and `versionOk: false`), not the removed check. Confirm both still pass.
- In plugin/tests/harness.ts:39, replace `version: null` (meaning 'leave the call unanswered, so it rejects') with a value that says so, such as `version: "unanswered"`. Update the 'rejected call' test at plugin/tests/gate.test.ts:246 and any other callers to match.
- Restore a `WARNING:` line in claude.bat:15 and claude.sh:14 for when `node` is not found. It should say that Node is missing, name the required version and give the fix, then pause as it does now.

**Changes**:

applied
applied, not verified. I removed the null/non-object check at plugin/hooks/register.ts:90-94. A one-line comment now says a null answer throws in versionPasses and lands in the existing catch. I kept the versionAnswer option and the null/42 tests. Bash is disabled here, so I could not run npm run plugin:test and can't confirm they pass. Reasoning through the code, both should still pass: null throws inside the try, and 42 fails the check, so both give the "unknown" warning and versionOk: false.
applied, not verified. In plugin/tests/harness.ts:39 the option is now version?: … | "unanswered", the check at line 123 matches, and plugin/tests/gate.test.ts:246 passes version: "unanswered". No other code used version: null.
applied, not verified. claude.bat:14-25 and claude.sh:13-23 now check for node first. If it is missing, they print WARNING: Node.js not found, so the Claude Code version is not checked. mode-gate needs Claude Code <range from plugin.json>. Fix: install Node.js and put it on PATH. and pause as before. The range is read from plugin.json with findstr (cmd) and sed (sh), since node can't be used. I also updated the CHANGELOG launcher entry. Nothing is formatted, checked or committed: Bash is disabled, so npm run format and npm run check must run before the commit.

## Round 3 — 2026-11-30

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
