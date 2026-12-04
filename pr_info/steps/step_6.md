# Step 6: rule conversion, per-rule validation, second pass, `flag` and managed-only

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_6.md`, and implement step 6 only.
> TDD: add the failing rows to `tests/setup.test.ts` first, then extend `plugin/hooks/setup.ts`.
> Match the validator's messages through the `config.ts` constants (`OVER_BROAD_ERROR`, `OVER_BROAD_WARNING`, `ARG_ON_NON_BASH`, `STAR_POSITION`, `METACHARACTER_WARNING`), never through copied strings.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`.
> Commit message: `feat(setup): convert and validate imported rules`.

## WHERE

- `plugin/hooks/setup.ts`
- `tests/setup.test.ts`

## WHAT (internal)

```ts
import { parseRule, validateConfig } from "./config"; // first used here
import type { Rule } from "./policy"; // first used here
function mapRule(raw: string): string; // Task -> Agent, mcp__s__* -> mcp__s
function checkRule(entry: Entry, list: "allow" | "ask"): { rule: Rule } | { leftOut: LeftOut };
function secondPass(file: unknown): { errors: Issue[]; warnings: Issue[] };
```

## ALGORITHM

```text
mapRule: raw == "Task" -> "Agent"; raw.startsWith("Task(") -> "Agent" + raw.slice(4); /^mcp__([^_]…)__\*$/ i.e. ends with "__*" and has mcp__ prefix -> raw.slice(0, -3)
checkRule: errs = validateConfig({ baseline: { [list]: [entry.text] } }, "user").filter(error)
  errs non-empty -> leftOut(entry.raw, entry.source, errs.map(message).join("; "))
  else rule = parseRule(entry.text).rule  (ok by construction)
secondPass: issues = validateConfig(file, "user"); errors non-empty -> refusal("bug: built config is invalid" + issues), nothing written
render: warnings under the heading "Validator warnings for the whole file (existing ones included):"
```

## HOW

- **Where conversion runs:** `collect` runs `mapRule` and `checkRule` on every allow. Asks are wired in step 7, but `checkRule` already takes the list name. `Entry.raw` keeps the original text for the left-out list; `Entry.text` holds the mapped text written to the file.
- **Building the validation input:** build the one-rule input with literal keys, `list === "allow" ? { allow: [t] } : { ask: [t] }`, to avoid computed-key lint findings.
- **Managed-only:** when `allowManagedPermissionRulesOnly === true` appears either at the top level of the `policy` value or under its `permissions`, `collect` reads only `policy`. A note says only managed rules were imported, and why.
- **`flag`:** it is never imported.
  - When its value's `permissions` holds a non-empty `allow`, `ask` or `deny` array, add a note: its rules are not imported, and a run relying on `--settings` Bash allows needs a profile started with `MODE_GATE_PROFILES`.
  - When the `flag` read failed, add the note "flag settings could not be read and were skipped".
- **Second pass:** it runs on every built file, before rendering. An error-level issue means nothing is written, the issues are shown and the exit code is 1.

## Tests

| Case                                                                                                                 | Expectation                                                               |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| allow `Edit(src/**)`                                                                                                 | left out, reason contains `ARG_ON_NON_BASH`, shown as `Edit(src/**)`      |
| allow `Bash(git*)`                                                                                                   | left out with `STAR_POSITION`                                             |
| allow `Bash`, `Bash(*)`, `*`                                                                                         | left out with `OVER_BROAD_ERROR`                                          |
| allow `mcp__s`                                                                                                       | kept; second-pass warning `OVER_BROAD_WARNING` shown under the heading    |
| allow `Bash(a && b)`                                                                                                 | kept; warning `METACHARACTER_WARNING` shown                               |
| allow `Frobnicate`                                                                                                   | kept; unknown-tool warning shown                                          |
| allow `mcp__s__*`                                                                                                    | written as `mcp__s`                                                       |
| allow `Task`, `Task(x)` (`x` makes it a parser error)                                                                | `Agent` written; `Task(x)` left out with its original text                |
| left-out list                                                                                                        | shows `Task(x)` and `mcp__s__*`-style originals, never the mapped text    |
| `flag` with `permissions.allow: ["Bash(x)"]`                                                                         | not imported; the `flag` note present                                     |
| `flag` with `{}`                                                                                                     | no `flag` note                                                            |
| `flag` read `{ error }`                                                                                              | the skipped note; the preview still shown                                 |
| `policy` `{ allowManagedPermissionRulesOnly: true }` or `{ permissions: { allowManagedPermissionRulesOnly: true } }` | only `policy` rules imported; the reason shown                            |
| `allowManagedPermissionRulesOnly: "true"` (a string)                                                                 | ignored (requires `=== true`)                                             |
| generated file in every row                                                                                          | `validateConfig(JSON.parse(write.text), "user")` has no error-level issue |
