# Step 5: allow routing, input shape and profile names

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_5.md`, and implement step 5 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then extend `plugin/hooks/setup.ts`.
> Rules are imported as written in this step. Conversion and validation come in step 6, so these tests use only valid rules.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): route allows to the baseline and the project profile`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts`

## WHAT (internal)

```ts
import { BUILTIN_PROFILE_NAMES, isValidProfileName, profileNameMessage } from "./config"; // first used here
function isPlainObject(value: unknown): value is Record<string, unknown>; // own copy: config.ts keeps its own private
function permissionLists(
  source: SourceName,
  value: unknown,
): { allow: Entry[]; ask: Entry[]; leftOut: LeftOut[] };
function collect(settings: SetupInput["settings"]): Collected; // allows split by scope; asks follow in step 7
function folderName(root: string): string; // "" for a filesystem root
function profileName(
  root: string,
  explicit: string | undefined,
): { name: string } | { refusal: string };
```

## ALGORITHM

```text
permissionLists: perms = value.permissions; undefined -> nothing; not plain object -> leftOut("permissions", "not an object")
  for list of [allow, ask]: undefined -> []; not an array -> leftOut(list, "not a list"); non-string entry -> leftOut(JSON.stringify(e), "not a string")
collect: for src of [user, policy, project, local] (for…of): user/policy allows -> baselineAllows; project/local allows -> profileAllows
folderName: s = root without trailing / or \; last = s.split(/[\\/]/).at(-1) ?? ""; /^[A-Za-z]:$/.test(last) -> "" ; return last
default name: n = lower(folder).replace(/[^a-z0-9-]/g, "-"); "" -> "project"; !isValidProfileName(n) or n in BUILTIN_PROFILE_NAMES -> "project-" + n
explicit name: !isValidProfileName -> refusal(profileNameMessage(name)); in BUILTIN_PROFILE_NAMES -> refusal("built-in profile name")
```

## HOW

- **Write plan:** `{ baseline: { allow: [...baselineAllows.text], ask: [], deny: [] }, profiles: { [name]: { description: \`Rules from ${name}'s Claude Code settings\`, delegable: true, allow: [...] } } }`.
- **Empty profile:** when the profile has no allow, omit it, including the `profiles` key.
- **Object keys:** build `profiles` with `Object.fromEntries` so the profile name never resolves through the prototype chain.
- **Settings keys:** read them with literals (`value.permissions`, `perms.allow`) to satisfy eslint-plugin-security.
- **Left-out list:** the rendered text lists each entry as `<raw> (<source>): <reason>`.

## Tests

| Case                                                                  | Expectation                                                                             |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `user` allow `Read`, `policy` allow `Grep`                            | in `baseline.allow`, in that order                                                      |
| `project` allow `Bash(npm run check)`, `local` allow `Bash(npm test)` | in `profiles.claude-mode-gate.allow`                                                    |
| `permissions: "x"` in `local`                                         | left out with "not an object"                                                           |
| `permissions.allow: "Read"`                                           | left out with "not a list"                                                              |
| `permissions.allow: [3, "Read"]`                                      | `3` left out with "not a string"; `Read` kept                                           |
| root `C:\`, `C:/`, `/`                                                | profile `project`                                                                       |
| root `/a/claude-mode-gate/` and `C:\a\claude-mode-gate\`              | `claude-mode-gate` (both separators, trailing separator ignored)                        |
| root `/a/claude-mode-gate_5`                                          | `claude-mode-gate-5`                                                                    |
| root `/a/all`, `/a/5x`                                                | `project-all`, `project-5x`                                                             |
| root `/a/git-write` while not set up                                  | `project-git-write`                                                                     |
| `write Bad_Name`                                                      | refused with `profileNameMessage("Bad_Name")`, exit 1                                   |
| `write git-write`                                                     | refused, exit 1                                                                         |
| `write mine`                                                          | profile `mine`, description `Rules from mine's Claude Code settings`, `delegable: true` |
| no `project` or `local` allows                                        | no `profiles` key                                                                       |
| no `user` or `policy` allows                                          | `write` still writes, with an empty baseline                                            |
