# Step 8: repo profiles in native mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 8 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

In native mode `/gate-on <name>` switches on a profile from the project's `.mode-gate.json`, read fresh from the session root, and stores a snapshot in `gate.repoProfiles`. Every later lookup uses the snapshot until `/gate-off` or `/clear`. Mod mode keeps proposals as proposals. A repo profile whose name a user or built-in profile has is ignored with a warning in native mode.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/hooks/config.ts`, `plugin/hooks/register.ts`, `plugin/types/index.d.ts`
- Tests: new `tests/commands-native.test.ts`; `tests/commands-gate-on.test.ts`, `tests/commands-gate-off.test.ts`, `tests/commands-live.test.ts`, `tests/commands-status.test.ts`, `tests/commands-check.test.ts`, `tests/commands-state.test.ts`, `tests/config-native.test.ts`, `tests/gate-hints.test.ts` (subagent hint); kit `plugin/tests/native.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// commands.ts
export interface GateState { ...; repoProfiles?: Record<string, Profile>; }

// private; replaces loaded(result). Stored profiles win over snapshots.
function loaded(gate: GateState & { config: LoadResult }):
  { baseline: RuleSet; profiles: Record<string, Profile> };

/** Handles /gate-on; `fresh` is a load from the current session root, for repo profiles. */
export function gateOn(gate: LoadedGate, args: string, kind: string, fresh: LoadResult): Outcome;
```

- `effectiveInput`, `availableProfiles`, `activeProfiles` (status), `gateOffText` call `loaded(gate)`.
- `gateOff` / `allOff`: remove switched-off names from `repoProfiles` (drop the key when empty).
- `checkReport`: native → `Repo profiles (switch on with /gate-on): <names>` (proposal names that do not clash); mod → `Proposals: ...` as today.
- `config.ts` `buildResult`: native only, one warning per proposal whose name is in `profiles`: `{ severity: "warning", source: "project", path: "profiles.<name>", message: "ignored: a user or built-in profile has this name" }`. Mod mode emits none.
- `index.d.ts`: `ModeGateState.repoProfiles?: Record<string, ModeGateProfile>`.

## HOW

- `register.ts` `gate-on`: it already loads `config` fresh; call `gateOn(withConfig(g, config), e.args, e.origin.kind, config)`.
- `availableProfiles` for the main session reads only stored profiles plus snapshots, and snapshots are active, so main-session headless hints never name a repo profile. A subagent's candidates include a snapshot its parent holds.
- `checkAssignment` gets the merged profiles via `effectiveInput`, so a snapshot's `delegable` is honoured and a repo profile not switched on is unknown.
- `reset()`'s whitelist already drops `repoProfiles`; `start()` keeps it on a hot reload.

## ALGORITHM

```text
gateOn (stored mode native):
  for name: stored profile -> found | active snapshot -> found (snapshot kept)
            | fresh.ok && proposals[name] -> found + new snapshot | else unknown
  if !fresh.ok and some name unresolved: refuse with the fresh load's first error line, nothing switched
  available = stored names + non-clashing fresh proposal names (marked "(repo)")
stored mode mod: as today (proposals from stored config, proposalNote)
```

## DATA

`gate.repoProfiles = { "<name>": Profile }` (plain JSON). `active` holds the name in switch-on order like any profile.

## Tests (write first)

- Native: a repo profile switches on from `fresh` (not from stored proposals: give `fresh` a profile the stored config lacks); its allow applies via `effectiveSet(effectiveInput(...))`.
- Mod: the same name is refused as unknown with the proposal note.
- Failed fresh load: a name outside the stored profiles and snapshots is refused with the load error; a stored profile name still switches on.
- A later `fresh` with a changed profile does not change the active snapshot; `/gate-on` again → "Already active", snapshot unchanged; `/gate-off` then `/gate-on` takes the new one.
- `delegable: false` repo profile: an Agent marker naming it is refused as not delegable; a delegable one held by the main session binds.
- Name clash (native): `/gate-on <name>` switches on the user profile; `/gate-check` and `/gate-status` show the warning; mod mode shows none.
- `MODE_GATE_PROFILES` naming a repo profile → unknown-profile warning, nothing on.
- Hints: a main-session headless hint never names a repo profile; a subagent hint names one its parent holds.
- `/gate-status` lists an active repo profile with its description; `/gate-off <name>` and `/gate-off all` remove its snapshot.
- Hot reload (`start` with started gate) keeps `repoProfiles`.

## Checks and commit

`npm run format`, `npm run check`. README and CHANGELOG: repo profiles in native mode, the snapshot, the name clash.

Commit: `feat(commands): switch on repo profiles in native mode`
