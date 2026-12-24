# Step 3: Generalise the docs-example test; add the native `/gate-status` fixture

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_3.md`. Implement step 3 only: make the docs-example test read (file, fixture) pairs and find each marker block in a named file, still pointing every pair at `README.md`, and pin a new native-mode `/gate-status` fixture in the status test. Test first. Make exactly one commit once the project's checks pass.

## WHERE

- `tests/readme-examples.test.ts`
- `tests/commands-status.test.ts`
- New: `tests/fixtures/readme-gate-status-native.txt`

## WHAT

`tests/readme-examples.test.ts`:

```ts
/** A doc file's text with CR removed. */
function doc(file: string): string;

/** The text between `<!-- name -->` and `<!-- /name -->` in `file`; throws naming the file when a marker is missing. */
function between(file: string, name: string): string;

// Which doc shows which fixture; the later steps only edit this list and the two constants.
const EXAMPLES: readonly (readonly [file: string, fixture: string])[] = [
  ["README.md", "gate-on"],
  ["README.md", "gate-off"],
  ["README.md", "gate-status"],
  ["README.md", "gate-why"],
  ["README.md", "gate-explain-bash"],
  ["README.md", "gate-explain-json"],
  ["README.md", "gate-explain-agent"],
];
const SCRIPTS_FILE = "README.md"; // holds <!-- readme-scripts -->
const METACHARACTERS_FILE = "README.md"; // holds <!-- readme-metacharacters -->
```

- `it.each(EXAMPLES)("%s shows the %s fixture", (file, name) => …)` expects `doc(file)` to contain `"```text\n" + fixture + "\n```"`.
- `readmeScripts()` and `tableCharacters()` read their block through `between(SCRIPTS_FILE, …)` and `between(METACHARACTERS_FILE, …)`; their logic is unchanged.
- The `describe` becomes "docs examples"; the `check:docs` test is unchanged.
- Keep the existing `eslint-disable-next-line security/detect-non-literal-fs-filename` style: one inline suppression with a reason where a path comes from the fixed lists.

`tests/commands-status.test.ts`: the test "shows native mode without a user file" (or a new test beside "prints the pinned /gate-status output") compares the native text with the fixture, using the home log path as the baseline pinned test does:

```ts
const pinned = readFileSync("tests/fixtures/readme-gate-status-native.txt", "utf8");
const log = "/home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl";
expect(status([], notSetUpResult(), {}, log)).toBe(pinned);
```

## HOW

No production code changes. Fixture names stay `readme-*.txt`. The new fixture is not shown in any doc yet; step 10 adds the pair `["README.md", "gate-status-native"]`.

## ALGORITHM

```text
write the status test against the missing fixture -> it fails
create the fixture with exactly statusText's native output (no trailing newline, like readme-gate-status.txt)
refactor readme-examples.test.ts to doc()/between(file, name) and the pair list
run the tests: every pair still resolves in README.md
```

## DATA

`tests/fixtures/readme-gate-status-native.txt`, expected content (confirm against the test output):

```text
Base: native (Claude Code's own permissions; no baseline)
Active profiles: none
Config: /home/me/.config/mode-gate/config.json (no file, native mode)
Warnings: none
Log: on, /home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl
```

## TESTS

- Changed: `tests/readme-examples.test.ts`, `tests/commands-status.test.ts`.
- Slow or integration tests: none.
