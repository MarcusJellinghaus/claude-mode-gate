# Step 10: `/gate-on` switches on repo profiles in native mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 10 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

In native mode `/gate-on <name>` switches on a profile from the project's `.mode-gate.json`, read fresh from the session root, and stores a snapshot in `gate.repoProfiles` (the lookups exist since step 9). Mod mode keeps proposals as proposals. The name-clash warning and the `/gate-check` "Repo profiles" line already exist (step 8); here a clashing name resolves to the user or built-in profile.

## WHERE

- `plugin/hooks/commands.ts` (`gateOn`), `plugin/hooks/register.ts` (`gate-on`)
- Tests: `tests/commands-native.test.ts`, `tests/commands-gate-on.test.ts`, `tests/config-native.test.ts` (`MODE_GATE_PROFILES` naming a repo profile); kit `plugin/tests/native.test.ts`.
- `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// commands.ts
/** Handles /gate-on; `fresh` is a load from the current session root, for repo profiles. */
export function gateOn(gate: LoadedGate, args: string, kind: string, fresh: LoadResult): Outcome;
```

## HOW

- `register.ts` `gate-on`: it already loads `config` fresh; call `gateOn(withConfig(g, config), e.args, e.origin.kind, config)`.
- The mode is the stored config's (`modeOf(gate.config)`).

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

A switched-on repo profile adds `repoProfiles[name]` and appends `name` to `active`.

## Tests (write first)

- Native: a repo profile switches on from `fresh` (not from stored proposals: give `fresh` a profile the stored config lacks) and stores its snapshot; its allow applies via `effectiveSet(effectiveInput(...))`.
- Mod: the same name is refused as unknown with the proposal note.
- Failed fresh load: a name outside the stored profiles and snapshots is refused with the load error; a stored profile name still switches on.
- A later `fresh` with a changed profile does not change the active snapshot; `/gate-on` again → "Already active", snapshot unchanged; `/gate-off` then `/gate-on` takes the new one.
- Name clash (native): `/gate-on <name>` switches on the user or built-in profile, not the repo profile, and stores no snapshot.
- The available list names non-clashing repo profiles in native mode only; the proposal note stays mod-only.
- `MODE_GATE_PROFILES` naming a repo profile → unknown-profile warning, nothing on.
- Kit: no user file, `.mode-gate.json` with a profile → `/gate-on <name>` switches it on and the band shows it.

## Checks and commit

`npm run format`, `npm run check`. README and CHANGELOG: repo profiles in native mode, the snapshot, and that a clashing name switches on the user or built-in profile.

Commit: `feat(commands): switch on repo profiles in native mode`
