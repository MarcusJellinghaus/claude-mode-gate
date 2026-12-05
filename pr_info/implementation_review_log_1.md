# review-implementation review log 1

## Round 1 — 2026-12-05

**Findings**:

plugin/hooks/commands.ts:392 — low — In native mode, a broken `.mode-gate.json` (bad JSON or schema errors) only adds load warnings and never fails the load, and `nativeLookup` passes on only the proposals. So `/gate-on <repo-profile>` answers `Unknown: <name>` with no reason; show the fresh load's project warnings when a name is unknown.
README.md:74 — low — "When the file fails to load, `/gate-on` refuses every name … with the load's first error" reads as if a broken `.mode-gate.json` gets this refusal, but only a failed user-config load does (`freshFailure`, which needs `fresh.ok === false`). The same wording is in CHANGELOG.md:8 ("a failed load of the file"). Say it is the user config's load error, or describe what happens with a broken `.mode-gate.json`.

**Decisions**:

tasks

- In plugin/hooks/commands.ts (around line 392, the native-mode `nativeLookup` / `/gate-on` path): when a requested name is unknown and the fresh load reported project (`.mode-gate.json`) warnings, include those warnings in the `Unknown: <name>` reply so the user sees why the repo profile is missing. Add a failing unit test first: a broken `.mode-gate.json` (bad JSON and a schema error), then `/gate-on <repo-profile>` in native mode, and assert that the reply contains the load warning.
- Fix README.md:74 and CHANGELOG.md:8 so they match the behaviour. The refusal of every name with the load's first error applies only when the user config fails to load (`freshFailure`, `fresh.ok === false`). Say so, and describe separately what happens with a broken `.mode-gate.json`: its warnings are shown with the unknown-name reply once the commands.ts fix is in.

**Changes**:

applied
applied
applied
