# Step 4: `setup.ts` skeleton, its gates, arguments, origin and refusals

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_4.md`, and implement step 4 only.
> TDD: write `tests/setup.test.ts` and `tests/fixtures/setup/inputs.ts` first and see them fail. Then create `plugin/hooks/setup.ts` and register it with every gate in this same commit: `tests/repo-structure.test.ts` fails on a cruiser rule path that matches no file.
> If writing `vitest.config.ts`, `.dependency-cruiser.cjs` or `.claude/CLAUDE.md` is asked or denied by a guard, write one line to `pr_info/.blocked.txt` and stop.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): add the /gate-setup decision skeleton`.

## WHERE

- `plugin/hooks/setup.ts` (new)
- `tests/setup.test.ts` (new)
- `tests/fixtures/setup/inputs.ts` (new; builders only, no tests, cruisable)
- `vitest.config.ts`: add `"plugin/hooks/setup.ts"` to `coverage.include`.
- `.dependency-cruiser.cjs`: add two rules after the `explain` pair, modelled on the `guards` pair:
  - `setup-imports-only-config-and-policy`: from `^plugin/hooks/setup\.ts$`, to `pathNot: "^plugin/hooks/(config|policy)\\.ts$"`;
  - `setup-imports-only-types-from-policy`: to `path: "^plugin/hooks/policy\\.ts$"`, `dependencyTypesNot: ["type-only"]`.
- `tests/repo-structure.test.ts`: its own row. `setup.ts` has no `$.(state|store|ui|on)`. Every runtime import line is `from "./config"`; every other import line is `import type`.
- `.claude/CLAUDE.md`:
  - add `setup.ts` to the `test:coverage` row;
  - add an Architecture rules bullet: `plugin/hooks/setup.ts` is pure; it imports `config.ts` and only types from `policy.ts`, and uses no `$`; it holds the `/gate-setup` decision and its texts.
- `docs/architecture/architecture.md`: a table row and a rule bullet in the same words.

## WHAT (`setup.ts`)

```ts
import type { Issue, LoadResult } from "./config";
// No runtime import yet: steps 5 and 6 add each one where it is first used.

/** One settings source as register.ts read it: the settings object, or why the read failed. */
export type SourceRead = { value: unknown } | { error: string };
/** Everything /gate-setup decides on, read by register.ts. */
export interface SetupInput {
  args;
  originKind;
  load;
  fileText;
  settings: Record<SourceName, SourceRead>;
  root;
}
/** What /gate-setup shows and, when it acts, the file to write. */
export interface SetupResult {
  text;
  exitCode;
  isTextDisplayOnly: true;
  write?: { path; text };
}
/** Decides /gate-setup: preview, write or add, or a refusal. Pure. */
export function runSetup(input: SetupInput): SetupResult;
```

Each export has an importer in this step, so `npm run deadcode` (knip) passes:

- `SetupInput` and `SourceRead`: the builder in `tests/fixtures/setup/inputs.ts` imports both types (`input(overrides: Partial<SetupInput>)` fills `settings` with `SourceRead` values).
- `SetupResult`: `tests/setup.test.ts` imports the type for its shared assertion helper `expectDisplayOnly(r: SetupResult)`, used by the "every row above" row.
- `runSetup`: `tests/setup.test.ts`.

`RELOAD_FAILED` is not declared here: step 12 adds it, where `register.ts` first imports it.

Internal helpers, each small:

- `parseArgs(args)` returns `{ mode: "preview" | "write" | "add"; name?: string } | "usage"`.
- `refusal(text)` returns `{ text, exitCode: 1, isTextDisplayOnly: true }`.
- `render(plan, header)`.

Declare nothing that step 4 does not use, so the lint gate passes: `isPlainObject` comes in step 5 and `BOM` in step 9.

## ALGORITHM (`runSetup`, step 4 version)

```text
p = parseArgs(trim(args)); if usage -> refusal(USAGE)            // exact lowercase write|add, name = 2nd token, >2 tokens -> usage
if p.mode != preview and originKind not in {composer, bridge} -> refusal("only from the prompt")
if !load.ok || load.configPath === undefined -> refusal(load errors; + MODE_GATE_CONFIG workaround when an error has path env.MODE_GATE_CONFIG)
   // configPath is undefined only with a load error: the second test is a type guard, not its own case
for user, policy, project, local: if settings[s] has error -> refusal(that error)   // after the load check, so a load error wins
setUp = load.setUp; if write && setUp -> refusal("a config exists"); if add && !setUp -> refusal("not set up — run /gate-setup write")
plan = setUp ? planAdd(…) : planWrite(…)        // step 4: write plan = { baseline: { allow: [], ask: [], deny: [] } }, add plan = nothing to add
if add && plan.nothingToAdd -> refusal("nothing to add")         // preview shows the same text with exit 0
mode == preview ? render(plan, "Preview, nothing written") : { …render(plan, `Wrote ${path}`), write: { path, text } }
```

Texts:

- **Usage:** `Usage: /gate-setup [write|add] [name]`.
- **`MODE_GATE_CONFIG` workaround:** "unset MODE_GATE_CONFIG, run /gate-setup write (it writes the default path), then move the file to the MODE_GATE_CONFIG path". It is shown with the loader's error text and never offers "create the file by hand" alone.

## DATA

- **File text:** `JSON.stringify(file, null, 2) + "\n"`.
- **`write.path`:** `load.configPath`.
- **Exit code:** 0 on success; 1 for every refusal, the usage text and every error.

## Tests (`tests/setup.test.ts`, table rows)

**Builders (`tests/fixtures/setup/inputs.ts`):**

- `loaded(files, env?)` awaits the real `loadConfig(fakeDeps(files, …))` from `tests/config-fixtures.ts`, with `DEFAULT_CONFIG` as the default path.
- `input(overrides)` fills empty `{ value: {} }` settings for all five sources and the root `/work/claude-mode-gate`.

**Cases:**

| Case                                                 | Expectation                                                                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `"  write  "` while not set up                       | acts (trimmed)                                                                                                             |
| `WRITE`, `Add`, `write a b`, `foo`                   | usage text, exit 1, no `write`                                                                                             |
| `write myname`                                       | name is the second token (asserted once names exist, step 5)                                                               |
| `write` from `composer`, `bridge`                    | `write` present                                                                                                            |
| `write` / `add` from `sdk`, `plugin`, `unclassified` | refused, exit 1, no `write`                                                                                                |
| preview from `sdk`                                   | preview shown (no origin check for the preview)                                                                            |
| `write` with a config present                        | refused "exists", no `write`                                                                                               |
| `add` without a config file                          | refused with "not set up — run /gate-setup write"                                                                          |
| config failed to load (`{` in the file)              | load errors shown, no preview, exit 1                                                                                      |
| `MODE_GATE_CONFIG` naming a missing file             | text contains the unset, write, move workaround, exit 1                                                                    |
| `user` or `policy` read `{ error }`                  | the error shown, exit 1, no `write`, also for the preview                                                                  |
| `project` read `{ error }`                           | the error shown, exit 1, no `write`                                                                                        |
| `local` read `{ error }`                             | the error shown, exit 1, no `write`                                                                                        |
| `write` while not set up, empty sources              | `write.text` parses to `{ baseline: { allow: [], ask: [], deny: [] } }`, and the result text contains `write.text` exactly |
| preview while not set up                             | names the config path; no `write`                                                                                          |
| `add` with a valid config present (step 4 stub plan) | refused with "nothing to add", exit 1, no `write`                                                                          |
| preview with a valid config present                  | shows "nothing to add", exit 0, no `write`                                                                                 |
| every row above                                      | `isTextDisplayOnly === true`                                                                                               |
