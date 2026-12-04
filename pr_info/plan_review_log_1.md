# review-plan review log 1

## Round 1 — 2026-12-04

**Findings**:

pr_info/steps/step_4.md:59 — medium — The `--agent a1` "a real assignment changes nothing" row can never fail. It compares an `Edit` that the main session's active deny list already blocks, and a subagent inherits that deny whether or not it is bound, so a broken strip (`assignments: {}`, `pending: {}`) still produces the same text. Use a call that a real assignment would change. Example: seed `a1` with a profile that allows `Bash(git status)`, then check that `--agent a1 Bash git status` still gives `subagent-bash` with the generic hint. Also say the seed must land before explain reads state: the harness merges it into the first `gate` write, but `loadedGate` returns the gate the mod built itself, without the seed merged in. So run `session.start` or `/gate-on` first.
pr_info/steps/step_2.md:115 — low — The step says "gate from `okResult(...)`", but `okResult` returns a `LoadResult`, not a `LoadedGate`. The rebuilt `depsFor` closures (`effectiveInput`, `availableProfiles`) need a gate, so name the wrap: `withConfig(undefined, okResult({ baseline: <empty>, profiles: {} }))`. For the agent fixture, strip that gate the same way.

**Decisions**:

tasks

- In pr_info/steps/step_4.md (around line 59), replace the `--agent a1` 'a real assignment changes nothing' row so it can actually fail. Seed `a1` with a profile that allows `Bash(git status)`, then assert that `--agent a1 Bash git status` still gives `subagent-bash` with the generic hint. A stripped assignment (`assignments: {}`, `pending: {}`) must give a different result. State that the seed must land before explain reads state: run `session.start` or `/gate-on` first, because `loadedGate` returns the mod's own gate without the harness seed merged in.
- In pr_info/steps/step_2.md (around line 115), correct 'gate from `okResult(...)`'. `okResult` returns a `LoadResult`, not a `LoadedGate`. Name the wrap explicitly: `withConfig(undefined, okResult({ baseline: <empty>, profiles: {} }))`. Also say that the agent fixture strips that gate the same way.

**Changes**:

applied
applied
applied
