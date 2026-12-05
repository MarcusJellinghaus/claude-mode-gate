# Step 2: `tests/readme-examples.test.ts` and the README parts it checks

See [summary.md](summary.md). One commit: the test and the README parts it checks land together, because the test fails until the README has them and `npm run check` must pass before a commit. The section reorder and the remaining README text follow in step 3.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_2.md`). Check the preconditions. Write `tests/readme-examples.test.ts` first and run `npm run test -- tests/readme-examples.test.ts`: it must fail. Then make only the README changes in Part B, in place (no reorder), until the test passes. Wording comes from `docs/design.md` and the code; never claim more than they say. Run `npm run docs:lint`, `npm run format`, then `npm run check`; commit with `git_commit` (explicit `paths`) and push with `git_push`.

## Preconditions

All must hold, else write one line to `pr_info/.blocked.txt` and stop:

- The seven fixtures exist: `tests/fixtures/readme-gate-{on,off,status,why,explain-bash,explain-json,explain-agent}.txt`.
- `examples/config.json`'s `baseline.allow` has 19 exact `Bash(npm run …)` rules plus `Bash(npm run test -- *)`.
- `BASH_METACHARACTERS` in `plugin/hooks/policy.ts` has 10 entries: `&`, `;`, `|`, `$`, `(`, `)`, `` ` ``, `<`, `>`, `\n`.
- `LICENSE` exists.

## Part A: the test (write first)

### WHERE

`tests/readme-examples.test.ts` (new). Imports:

```ts
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BASH_METACHARACTERS } from "../plugin/hooks/policy";
import { findDocProblems } from "../scripts/check-docs.mjs";
```

knip treats `tests/**/*.test.ts` as entries; no kit file, cruiser rule or coverage entry is needed.

### WHAT

```ts
const readme: string; // README.md with "\r" removed
const EXAMPLES: readonly string[]; // "gate-on", "gate-off", "gate-status", "gate-why",
// "gate-explain-bash", "gate-explain-json", "gate-explain-agent"
function between(text: string, name: string): string; // text between <!-- name --> and <!-- /name -->; throws if missing
function readmeScripts(): string[]; // code spans inside the readme-scripts block
function exampleScripts(): string[]; // "npm run …" texts of the example baseline's Bash rules
function tableCharacters(): string[]; // first cell of each body row of the readme-metacharacters table
```

Tests:

1. `it.each(EXAMPLES)("README shows the %s fixture", …)`: `expect(readme).toContain("```text\n" + fixture + "\n```")`.
2. `"README lists the example baseline's npm run scripts"`: `expect(readmeScripts()).toEqual(exampleScripts())`.
3. `"README's metacharacter table matches BASH_METACHARACTERS"`: `expect(tableCharacters()).toEqual([...BASH_METACHARACTERS])`.
4. `"docs pass the release check"`: `expect(findDocProblems({ exists: existsSync, read: (f) => readFileSync(f, "utf8"), release: true })).toEqual([])`.

### ALGORITHM

```text
between: i = text.indexOf(`<!-- ${name} -->`); j = text.indexOf(`<!-- /${name} -->`); throw if i < 0 or j < i; return text.slice(i, j)
readmeScripts: [...between(readme, "readme-scripts").matchAll(/`([^`]+)`/g)].map(m => m[1] ?? "")
exampleScripts: const config = JSON.parse(readFileSync("examples/config.json", "utf8")) as { baseline: { allow: string[] } }
  config.baseline.allow.filter(r => r.startsWith("Bash(npm run ")).map(r => r.slice(5, -1))
tableCharacters: rows = lines of the block starting with "|", minus header and separator
  cell = (row.split(/(?<!\\)\|/)[1] ?? "").trim()
  cell === "newline" ? "\n" : cell.replaceAll("\\|", "|").replace(/^`+ ?/, "").replace(/ ?`+$/, "")
```

The `as { baseline: { allow: string[] } }` cast (as in `tests/repo-structure.test.ts`) keeps `no-unsafe-member-access` and `no-unsafe-call` quiet. The `?? ""` on `m[1]` and on the split cell narrows `string | undefined` (`noUncheckedIndexedAccess`) to `string`, so the declared `string[]` return types hold; an empty string cannot match a fixture entry, so a malformed row still fails the comparison.

### DATA

- `readmeScripts()` and `exampleScripts()` return the 20 strings in config order, `npm run test -- *` last.
- `tableCharacters()` returns 10 one-character strings in `BASH_METACHARACTERS` order.

### Lint

- `readFileSync` of `README.md` and `examples/config.json` is literal: no suppression.
- The fixture read (`` `tests/fixtures/readme-${name}.txt` ``) and the `read` callback passed to `findDocProblems` each need `// eslint-disable-next-line security/detect-non-literal-fs-filename -- <reason>`.
- No `RegExp` is built from a name (markers are found with `indexOf`), so no `detect-non-literal-regexp` suppression. No indexed lookup by a variable key, so no `detect-object-injection` suppression.
- `tsconfig` has `checkJs`; the JSDoc of `findDocProblems` makes `exists` and `read` required, so pass both.

Run `npm run test -- tests/readme-examples.test.ts`: it fails (placeholders, missing `/gate-on` … examples, missing markers).

## Part B: the README, in place

### WHERE

`README.md` only. Keep today's section order and headings; step 3 reorders them. Add no same-file link to a heading that does not exist yet (MD051): link `SECURITY.md` as a file only, if at all.

### WHAT

1. **Commands: the three new examples.** Under today's `/gate-on`, `/gate-off` and `/gate-status` bullets, add one ` ```text ` block each, equal to its fixture and preceded by the command typed: `/gate-on git-write` (`readme-gate-on.txt`), `/gate-off git-write` (`readme-gate-off.txt`), `/gate-status` (`readme-gate-status.txt`). Blocks unindented, at top level, like the existing `/gate-why` block. The four existing blocks (`/gate-why`, the three `/gate-explain`) already equal their fixtures after step 1; leave them.
2. **`## What it can reach`**: replace `_To be written._` with:
   1. _The mod's own footprint._ Reads: the user config, a project `.mode-gate.json`, Claude Code's settings through `$.settings.read`, the decision log, `$.fs.stat` to resolve paths. Writes: the log file, the user config only on `/gate-setup write` or `add`, its session state in `$.state`. Environment names (the `$.env.get` calls in `register.ts`): `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `XDG_CONFIG_HOME`, `HOME`, `USERPROFILE`, and `MCP_CODER_PROJECT_DIR` for the guard context. It registers no tools of its own and makes no network calls.
   2. _The built-in `git-write`:_ `Bash(git add *)`, `Bash(git commit -m *)`, `Bash(git checkout -b *)` and the exact `Bash(git push)`; what they reach is under What it allows, git.
   3. _`examples/config.json`_, labelled as an example, not something the mod ships. Baseline: the mcp-workspace read tools (`github_issue_view` among them; its `body_file` writes a file, which the path guard covers); all six mcp-workspace write tools (`edit_file`, `save_file`, `append_file`, `move_file`, `delete_this_file`, `delete_directory`; the server confines them to the project folder; git restores tracked files, but deleting an untracked file cannot be undone); the `npm run` scripts as the marked list below; Skill and Agent; WebFetch and WebSearch, which can leak data and carry injected instructions. The script list, exactly in config order, one code span per bullet:

      ```markdown
      <!-- readme-scripts -->

      - `npm run check`
      - … (the 19 exact names, config order)
      - `npm run test -- *`

      <!-- /readme-scripts -->
      ```

      Then: the arguments of `npm run test -- *` are not restricted. `issues` profile: the mcp-workspace GitHub writes plus `github_label_list` and `github_subissue_list`; it hardcodes the server name `mcp-workspace`, so users of another server write their own. Its `git-write` replaces the built-in and adds `git_branch`, `git_commit` and `git_push`.

   The "What stays unprotected" pointer to Known limits comes in step 3, with that heading.

3. **`## What it allows`**: replace `_To be written._` with:
   - A Claude Code deny passes through unchanged. Then deny beats ask beats allow across the active set; guards come before rules within a class.
   - Verbatim: "Only Bash is downgraded to ask. A non-Bash tool that no rule or guard matches keeps Claude Code's own verdict (allow stays allow). In a headless run only the mod's own asks become denies."
   - The mod's allow rules override asks from Claude Code's `permissions.ask` rules (which is why `/gate-setup` imports them), never a Claude Code deny or a protected ask (one carrying `setting`, `hook` or `plugin`; an ask with `setting` comes from an option's own check, such as `permissions.blockReadsOutsideWorkingDirectories`, not from a settings-file ask rule). Use a deny rule for a hard stop on a non-Bash tool.
   - `npm ci` and `npm install` ask: no rule allows them (they run install scripts), and a Claude Code allow rule does not lift the Bash downgrade while the mod is active.
   - Rule syntax, a subset of Claude Code's: exact rules and a trailing ` *` prefix rule; a trailing `:*` means exactly ` *` (`Bash(git push:*)` is `Bash(git push *)`, a word boundary); a `:` anywhere else is literal. Rule errors: a mid-string `*` (`Bash(git push * --force)`), a `*` glued to a word (`Bash(git*)`), leading whitespace, an empty argument, an exact argument with trailing whitespace. Globs in deny and ask rules are a later item.
   - Bash matching: the metacharacter table, then: a command containing one never matches an allow rule, so it asks; a subagent's unmatched Bash call is denied, and a headless run turns the ask into a deny. Example: `git commit -m "a;b"` asks. Deny and ask rules match by a boundary-checked substring, so they fire with metacharacters present. The backslash is not a metacharacter. Table format (first column parsed by the test; `|` escaped as `\|`, the backtick in a double-backtick span, the newline named by the plain word `newline`):

     ```markdown
     <!-- readme-metacharacters -->

     | Character | Name                |
     | --------- | ------------------- |
     | `&`       | ampersand           |
     | `;`       | semicolon           |
     | `\|`      | pipe                |
     | `$`       | dollar sign         |
     | `(`       | opening parenthesis |
     | `)`       | closing parenthesis |
     | `` ` ``   | backtick            |
     | `<`       | less-than sign      |
     | `>`       | greater-than sign   |
     | newline   | line break          |

     <!-- /readme-metacharacters -->
     ```

   - Version check: until it passes, the mod's allow rules are off; its denies and asks and Claude Code's verdict still apply. An organisation `deny` ceiling denies, also when not set up. When the gate itself fails, it denies, or asks where someone can answer.
   - Git (built-in `git-write`): only the exact `git push` is allowed; every other push asks, force forms (`--force-with-lease` included) and `git push -u origin HEAD` among them. An approved force push can overwrite remote history. The first push of a new branch needs `git config push.autoSetupRemote true`. `git commit -F <path>` and the heredoc form ask. A commit message with a metacharacter asks: use the `git_commit` tool for conventional `type(scope): description` messages (parentheses are metacharacters, so Bash `git commit -m "feat(x): y"` asks), and one-line messages without metacharacters for Bash.
   - Staging: `.claude/CLAUDE.md`'s rule "`git_commit`: always pass `paths`, never `all=True`" is advice, not enforcement: `git-write` allows `git add *`, and the example's `git_commit` allows `all=True`.

No other README change in this step: "What the gate does with each call" stays where it is until step 3 merges it.

## Checks and commit

- `npm run test -- tests/readme-examples.test.ts` passes; `npm run docs:lint` passes (MD056 for the table).
- `npm run format`, then `npm run check`. Re-run the test after `format`: Prettier must not have changed an example block or the table cells.
- `git_commit(message="docs(readme): add reach, allows and command examples, guarded by a test", paths=["tests/readme-examples.test.ts", "README.md"])`, then `git_push`.
