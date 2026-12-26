# review-plan review log 1

## Round 1 — 2026-12-26

**Findings**:

`pr_info/steps/step_1.md:30` — medium — `spawnClaude(args, env, stdio)` takes no encoding, yet `captureClaude` must pass `encoding: "utf8"` (step_1.md:46). The declared return type `SpawnSyncReturns<string>` is also wrong for `runClaude`'s path, which has no encoding and so returns Buffer or null stdout. Under the checked scripts typecheck this won't hold as written. Make `spawnClaude` take a spawn-options object (`stdio`, optional `encoding`) and type its result to match.
`pr_info/steps/step_1.md:57` — low — The algorithm looks only at lines carrying the warning or error marker, so an unknown unmarked line before the plugin-directory section passes silently next to the version warning. That only partly meets the issue's "output it doesn't recognise fails". At least state that unmarked lines are ignored on purpose, so the implementer doesn't guess.

**Decisions**:

tasks

- In pr_info/steps/step_1.md around line 30, change `spawnClaude` to take a spawn-options object (`stdio`, optional `encoding`) instead of a bare `stdio` argument. Type its result to match each call: `SpawnSyncReturns<string>` when `encoding: "utf8"` is passed (the `captureClaude` path, step_1.md:46), and the Buffer/null-stdout form for `runClaude`'s path, which passes no encoding. Update both call sites in the step so the plan passes the scripts typecheck as written.
- In pr_info/steps/step_1.md around line 57, say how the algorithm treats lines without the warning or error marker. Either make an unknown unmarked line before the plugin-directory section fail, as the issue requires for unrecognised output, or state explicitly that unmarked lines are ignored on purpose and why. Add a matching test case to the step either way.

**Changes**:

applied
applied
applied
