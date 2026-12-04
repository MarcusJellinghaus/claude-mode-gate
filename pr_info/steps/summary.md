# Summary: `/gate-setup` — starter config from Claude Code's permission rules (#50)

## Goal

Add `/gate-setup [write|add] [name]`. It reads the user's Claude Code permission rules per settings source and builds a mode-gate config from them:

- `user` and `policy` allows go into the **baseline**;
- `project` and `local` allows go into a suggested **project profile**;
- the expressible **asks** from every scope go into the baseline.

The command shows what it built and every rule it left out, with the reason.

- `/gate-setup` alone is a preview and writes nothing.
- `write` creates the config file; it refuses when one exists.
- `add` merges the repo's profile and the new asks into an existing file.

After a write the command reloads the config into `gate`. The band redraws and the mod gates from the next tool call.

The issue text (#50) is the specification. This summary records the design chosen for it, including the simplifications agreed in the plan review.

## Architectural and design changes

### New pure module `plugin/hooks/setup.ts`

- It holds the whole decision in one exported function, `runSetup(input): SetupResult`.
- It imports only `config.ts` at runtime and only types from `policy.ts`. It uses no `$` and no `claude-code` types: the origin kind is a `string` and each source is `unknown`.
- The texts live here: preview, usage, refusals and `RELOAD_FAILED`. `register.ts` keeps no prose, because `check:catch` counts parentheses inside strings.
- It joins the same gates as `guards.ts`:
  - the 95% per-file coverage include;
  - a dependency-cruiser pair;
  - its own row in `tests/repo-structure.test.ts`;
  - the Architecture rules in `.claude/CLAUDE.md` and `docs/architecture/architecture.md`.

### One pipeline instead of three modes

The plan review simplified the design in eight ways.

1. **One plan.** `runSetup` always builds a single plan:
   - while not set up, the `write` plan;
   - while set up, the `add` plan.

   The preview renders that plan's changes without writing; with a config present it shows only what `add` would change, never the full existing file (step 9). `write` and `add` render the same change lines with a "Wrote <path>" header, followed by the full file text, which makes "prints exactly what it wrote" true by construction.

2. **One collector.** `collect(settings)` reads the sources once. It returns:
   - the baseline-allow candidates (`user`, `policy`);
   - the profile-allow candidates (`project`, `local`);
   - the expressible asks of every scope, with whole-tool `Edit` and `Read` expanded to their families;
   - the inexpressible asks;
   - the left-out list;
   - the flags for the notes.
3. **Asks first, then a filter on the allows.** Every expressible ask goes into the baseline. A same-pattern clash is therefore always an allow against a baseline ask, and one rule covers both cases in the issue: drop an allow whose pattern equals a baseline ask. `add` applies the same comparison the other way: a new ask equal to an existing baseline allow removes that allow, and a new ask equal to an existing baseline deny is dropped.
4. **One duplicate check.** It uses a `seen` set per list type, keyed by `samePattern`. For `write` it is seeded with the starter baseline, for `add` with the existing file's baseline.
5. **Narrowing only for inexpressible asks.** An expressible ask never drops or warns on an allow, so only inexpressible asks are checked. What happens to a narrowed allow depends on where it is:
   - an allow the plan adds is dropped and listed;
   - an existing baseline allow (`add` only) gets a warning.
6. **Validation one rule at a time.** Each mapped rule goes through `validateConfig({ baseline: { [list]: [text] } }, "user")`. An error-level issue (a parser error or an over-broad allow) drops the rule and lists it with the validator's message. This reuses the validator and copies none of its checks, and no `Issue.path` strings are mapped back to indexes. The required second pass over the whole built file stays: an error-level issue there is a bug (nothing is written, the issues are shown), and its warnings appear under one heading that says they cover the whole file.
7. **Settings reads that never reject.** `register.ts` reads each of the five sources as `{ value } | { error }`, and `runSetup` decides what to show:
   - a failed load shows the load errors, so the load error wins;
   - a failed `user` or `policy` read shows the error;
   - a failed `project` or `local` read also shows the error, since nothing is written;
   - a failed `flag` read becomes a note.
8. **One config file read.** `register.ts` wraps `readFile` so `loadConfig` and `runSetup` see the same config text.

### Other changes

- **`config.ts`** gains exports, each with a `/** */` comment:
  - `samePattern` (wraps the private `patternKey`);
  - `isValidProfileName` and `profileNameMessage` (the text `checkProfile` builds inline today); `RESERVED_NAMES` stays private, since `isValidProfileName` applies it;
  - `BUILTIN_PROFILE_NAMES`;
  - `OVER_BROAD_ERROR` and `OVER_BROAD_WARNING`.

  `validateConfig` gains a warning-level check for an allow that contains a `BASH_METACHARACTERS` character (`METACHARACTER_WARNING`). The warning travels through the `loadConfig` warnings to `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings.

- **`commands.ts`** gains the pure `replaceConfig(gate, config)`. It always returns a new object, so `transact` writes.
- **`register.ts`** gains:
  - `gate-setup` as the seventh `COMMANDS` entry, after `gate-explain`, with `argumentHint: "[write|add] [name]"` and without `immediate`, so `isTextDisplayOnly` is honoured;
  - a `readSettings($)` helper;
  - one `command.run` handler: load → `runSetup` → `$.fs.write` → reload → `transact(replaceConfig)`.

  Everything after `$.fs.write` is caught inside the handler and shows `RELOAD_FAILED`. The `.catch` returns `failureText("gate-setup")` with `exitCode: 1` and `isTextDisplayOnly: true`.

- **`plugin/tests/harness.ts`**:
  - `settings` accepts any `SettingsSource`;
  - a new `rejectSettings` option rejects reads per source;
  - `null` stays as "reject all".
- **Exit codes:** success is 0; every refusal, the usage text and every error is 1.

### Data shapes (`setup.ts`)

```ts
type SourceName = "user" | "policy" | "project" | "local" | "flag";
export type SourceRead = { value: unknown } | { error: string };
export interface SetupInput {
  args: string; // raw e.args
  originKind: string; // e.origin.kind
  load: LoadResult; // fresh loadConfig result
  fileText: string | undefined; // the config file's text as loadConfig read it
  settings: Record<SourceName, SourceRead>;
  root: string; // $.session.root()
}
export interface SetupResult {
  text: string;
  exitCode: number; // 0 or 1
  isTextDisplayOnly: true;
  write?: { path: string; text: string }; // present only for write/add that act
}
// internal
interface Entry {
  raw: string;
  text: string;
  source: SourceName;
} // raw = as written, text = mapped
interface LeftOut {
  raw: string;
  source: string;
  reason: string;
}
```

## Files

### Created

| Path                             | Purpose                                                                 |
| -------------------------------- | ----------------------------------------------------------------------- |
| `plugin/hooks/setup.ts`          | The pure `/gate-setup` decision and texts                               |
| `tests/setup.test.ts`            | Table-driven unit tests of `runSetup`                                   |
| `tests/fixtures/setup/inputs.ts` | Input builders for the setup tests (cruisable TypeScript, no test body) |
| `tests/config-exports.test.ts`   | Tests of the new `config.ts` exports                                    |

### Modified

| Path                                                            | Change                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `plugin/hooks/config.ts`                                        | New exports; metacharacter warning in `validateConfig`                                 |
| `plugin/hooks/commands.ts`                                      | `replaceConfig`                                                                        |
| `plugin/hooks/register.ts`                                      | `gate-setup` registration, `readSettings`, handler                                     |
| `plugin/tests/harness.ts`                                       | Any-source `settings`, `rejectSettings`                                                |
| `plugin/tests/gate.test.ts`                                     | Command pins (seven, all but `gate-setup` immediate) and the `/gate-setup` kit rows    |
| `plugin/tests/guard-hooks.test.ts`                              | Not-set-up row: a write to `USER_CONFIG` is denied                                     |
| `tests/config-validate.test.ts`, `tests/commands-check.test.ts` | Metacharacter warning rows                                                             |
| `tests/commands-state.test.ts`                                  | `replaceConfig` rows                                                                   |
| `tests/repo-structure.test.ts`                                  | `setup.ts` purity row                                                                  |
| `vitest.config.ts`                                              | `setup.ts` in the coverage include                                                     |
| `.dependency-cruiser.cjs`                                       | `setup.ts` rule pair                                                                   |
| `.claude/CLAUDE.md`                                             | `test:coverage` row and Architecture rules                                             |
| `docs/architecture/architecture.md`                             | `setup.ts` table row and rule                                                          |
| `docs/design.md`                                                | Boy Scout updates listed in the issue                                                  |
| `README.md`, `CHANGELOG.md`                                     | Metacharacter warning (step 2); setup, `add`, ask gaps, headless, workaround (step 12) |

## Steps

1. `config.ts` exports.
2. Metacharacter warning in `validateConfig`, with its README and CHANGELOG lines.
3. `replaceConfig` in `commands.ts`.
4. `setup.ts` skeleton and its gates: arguments, origin, refusals, empty plan.
5. Allow routing, input shape and profile names.
6. Rule conversion, per-rule validation, the second pass, `flag` and managed-only.
7. Asks into the baseline, the same-pattern filter, duplicates, families and broad repo asks.
8. Narrowing by inexpressible asks.
9. The `add` plan.
10. Preview notes.
11. Kit regression row: not set up, a write to the user config is denied.
12. Wiring: harness, `register.ts`, kit rows and pins, README and CHANGELOG.
13. `docs/design.md` Boy Scout updates.

## Decisions taken in planning

- **Kit rows.** The `/gate-setup` kit rows go into `plugin/tests/gate.test.ts`. It passes 750 lines, which the file-size check flags but no npm or CI gate enforces; `tool-hooks.test.ts` is already at 901. The issue forbids a new kit file.
- **Per-rule validation.** Validating each rule on its own replaces the path mapping the issue sketches under Constraints. The behaviour is the same.
- **`write` and `add` output.** Both print the full file text they wrote, after the removed-allow, skipped-profile and left-out lines.

## Rules for every step

- TDD: write the failing tests first, then the code.
- Use the MCP tools for all file and git work.
- Run `npm run format`, then `npm run check`, then `git_commit` with `paths`.
- One commit per step, with a conventional commit message and no attribution footer.
- When a precondition fails, write one line to `pr_info/.blocked.txt` and stop.
- Do not edit `pr_info/TASK_TRACKER.md`.
