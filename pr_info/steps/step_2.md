# Step 2: README restructure, guarded by `tests/readme-examples.test.ts`

See [summary.md](summary.md). One commit: the test and the README land together, because the test fails until the README is rewritten and `npm run check` must pass before a commit.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_2.md`). Check the preconditions. Write `tests/readme-examples.test.ts` first and run `npm run test -- tests/readme-examples.test.ts`: it must fail. Then restructure `README.md` in the section order below, moving existing paragraphs mostly verbatim and adding every item of the content checklist, until the test passes. Wording comes from `docs/design.md` and the code; never claim more than they say. Run `npm run docs:lint`, `npm run format`, then `npm run check`; commit with `git_commit` (explicit `paths`) and push with `git_push`.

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
readmeScripts: [...between(readme, "readme-scripts").matchAll(/`([^`]+)`/g)].map(m => m[1])
exampleScripts: JSON.parse(config).baseline.allow.filter(r => r.startsWith("Bash(npm run ")).map(r => r.slice(5, -1))
tableCharacters: rows = lines of the block starting with "|", minus header and separator
  cell = row.split(/(?<!\\)\|/)[1].trim()
  cell === "newline" ? "\n" : cell.replaceAll("\\|", "|").replace(/^`+ ?/, "").replace(/ ?`+$/, "")
```

### DATA

- `readmeScripts()` and `exampleScripts()` return the 20 strings in config order, `npm run test -- *` last.
- `tableCharacters()` returns 10 one-character strings in `BASH_METACHARACTERS` order.

### Lint

- `readFileSync` of `README.md` and `examples/config.json` is literal: no suppression.
- The fixture read (`` `tests/fixtures/readme-${name}.txt` ``) and the `read` callback passed to `findDocProblems` each need `// eslint-disable-next-line security/detect-non-literal-fs-filename -- <reason>`.
- No `RegExp` is built from a name (markers are found with `indexOf`), so no `detect-non-literal-regexp` suppression. No indexed lookup by a variable key, so no `detect-object-injection` suppression.
- `tsconfig` has `checkJs`; the JSDoc of `findDocProblems` makes `exists` and `read` required, so pass both.

Run `npm run test -- tests/readme-examples.test.ts`: it fails (placeholders, missing `/gate-on` … examples, missing markers).

## Part B: the README

### WHERE

`README.md` only. Headings below are fixed (step 3 links to them).

### Section order and headings

1. `# claude-mode-gate`: tagline, status, version, permission modes; then `## Goals`
2. `## Install`
3. `## Setup`
4. `## What it can reach`
5. `## What it allows`
6. `## Commands`
7. `## Band`
8. `## Decision log`
9. `## Path guards`
10. `## Subagents`
11. `## Headless runs and starting profiles`
12. `## Redirect hints`
13. `## Known limits`

Keep the existing same-file links valid (`[Setup](#setup)`; markdownlint MD051 checks them). Link `SECURITY.md` as a file (no anchor) in this step: its sections arrive in step 3.

### HOW: move, then add

Move today's text mostly verbatim: "What the gate does with each call" goes into What it allows and Subagents; "Starting profiles" into Headless runs; Commands, Setup, Band, Decision log, Path guards and Redirect hints keep their text. Before committing, walk the old README line by line and confirm each fact is still present. No `_To be written._` remains.

### Content checklist

1. **Top.** Tagline unchanged (equal to `package.json`, `plugin.json` and `docs/design.md`'s repo description). Status: version 0, pre-release, the features of Drafts 01 to 15 implemented. Keep "Requires Claude Code 2.1.326 or newer." (`plugin.json` `engines`). The mod is built for the default permission modes; auto and bypass mode are out of scope. Goals as today.
2. **Install.** Add the marketplace from `MarcusJellinghaus/claude-mode-gate`, then install `mode-gate` from it: `/plugin marketplace add MarcusJellinghaus/claude-mode-gate`, then `/plugin install mode-gate@claude-mode-gate`.
3. **Setup** (today's text plus): not set up, every call keeps Claude Code's verdict except the protected-path denies, "cannot verify" path denies and an organisation `deny` ceiling; the band and the commands say so. Preview, `write [name]`, `add [name]` (numbered clones share one profile). Imported asks become the mod's own asks, so they turn into denies in headless and SDK runs. The remaining ask gaps. The metacharacter warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings. The `MODE_GATE_CONFIG` caveat. `MODE_GATE_PROFILES=<profile>` for headless runs (mcp-coder, Jenkins). `examples/config.json` as a further starting point.
4. **What it can reach**, in this order:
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

   4. _What stays unprotected:_ one sentence pointing to [Known limits](#known-limits).
5. **What it allows.**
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
6. **Commands.** The existing list (`/gate-on`, `/gate-off`, `/gate-status`, `/gate-check`, `/gate-why`, `/gate-explain`, `/gate-setup [write|add] [name]`). Examples, each a ` ```text ` block equal to its fixture, preceded by the command typed: `/gate-on git-write` (`readme-gate-on.txt`), `/gate-off git-write` (`readme-gate-off.txt`), `/gate-status` (`readme-gate-status.txt`), `/gate-why` (`readme-gate-why.txt`), `/gate-explain Bash npm install` (`readme-gate-explain-bash.txt`), the JSON input (`readme-gate-explain-json.txt`) and `--agent a1` (`readme-gate-explain-agent.txt`). Code blocks stay unindented, at top level. `/gate-explain` text: it decides with a stand-in Claude Code verdict of `allow`; `--agent` and headless-converted results are approximations; raw-argument spacing is kept; the notes in the order of `plugin/hooks/explain.ts` (`notesOf`, `sourceNotes`): the approximation note (`--agent`, else the headless "approximation: a headless run turned the mod's ask into this deny"), the source notes (active-rule allow: "unless Claude Code denies, or asks from a setting, hook or plugin"; stand-in verdict: "unless Claude Code denies or asks" then "Claude Code's own verdict was assumed to be allow"; other non-deny results: "unless Claude Code denies"; ceiling and version notes), the version note, "an organisation's managed settings may still ask or deny" on every non-deny result, the config-invalid note, the not-set-up note. Copy note texts from `explain.ts`, do not paraphrase.
7. **Band:** the five texts and the ` (version check failed)` suffix (today's text).
8. **Decision log:** today's text: `mode-gate.log.jsonl` in `logDir`, window of the last 1000 verdicts, no arguments, nothing logged while not set up, and its limits (sessions sharing a folder can lose entries, the hook budget, a UNC `logDir`, `log: failing`).
9. **Path guards:** covered tools: native `Edit` and `Write`, the mcp-workspace write tools, and `github_issue_view` with `body_file`. A summary of the deny and ask tiers (today's two bullets), stating that the ask tier is not limited to `.npmrc`, `.github/workflows/**` and `.git/**`, with a pointer to `docs/design.md`, Protected paths, and to `SECURITY.md` for the full tiers. Keep today's "cannot verify", headless and not-set-up bullets.
10. **Subagents:** the `mode-gate-profiles: a, b` marker on the first line of the Agent prompt; an absent or empty marker means baseline only; an invalid assignment (not held, not delegable, unknown) denies the Agent call; the main session's deny and ask lists apply to every subagent; any call with an agent id is a subagent call, and engine forks and teammates carry one (documented, not observed: assumption row 21); a subagent's Bash call needs an active allow rule and a hook's allow does not help, so the npm scripts that Bash-using agents run belong in the baseline, not a project profile; the profile hints (today's text); `/gate-off` revokes delegated copies. Agents that rely on a frontmatter `PreToolUse` allow (this repo's privileged agents, for `git_commit`, `git_push`, `github_issue_edit`, `github_issue_set_status`) work only while no mod ask or deny rule matches their tools: no `*` rule, no server-wide `mcp__mcp-workspace` rule, no ask inherited from the main session's active profiles. Allow rules are harmless; a deny-only profile that stops them is intended. Link [.claude/README.md](.claude/README.md) for the repo's own mcp-coder dependency.
11. **Headless runs and starting profiles:** a call is headless when its `tool.check` event has no `approver` (`-p` runs, SDK hosts without a permission callback, background subagents, `$.tool.check` queries, MCP calls that go straight to their server); there the mod's own asks become denies naming the profiles that would help; Claude Code's own asks stay asks; SDK hosts that answer asks through a callback keep their prompts. `isInteractive` is read only for the commands. `MODE_GATE_PROFILES` as today. A repo's project or local settings `env` is not trusted for any of `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`; set them in the shell or the user settings.
12. **Redirect hints:** today's text.
13. **Known limits:** one line each, then "Details: [SECURITY.md](SECURITY.md)." Lines: sandbox (`dangerouslyDisableSandbox` covered by an allow rule, as in Claude Code); Bash deny and ask rules are substring matches, so wrapped or re-spelled forms fall back to an ask (a deny in subagents and headless runs) and a Bash deny is not a hard block; other write routes (PowerShell is a documented gap, NotebookEdit, other servers' file tools, hard links, a relocated Documents folder, `CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_PLUGIN_CACHE_DIR`); path spellings (symlinks best effort, 8.3 names expanded, case aliases normalised, hard links and volume spellings not); an allowed Bash command is not path-guarded; relative paths of a tool rooted elsewhere; directory containment checks fixed entries only; the unprotected working tree (`plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/`, root `.claude-plugin/`) and unrestricted `npm run test -- *` arguments; auto-memory asks only through the covered tools; the subagent deny is Bash-only and the mode is invisible to the tool hooks; `tool.call` is Bash-only and costs Bash its background move, live output and Code Mode wait; the git limits (`--amend`, `--no-verify`, `add -f`, `checkout -b x -f`, `--pathspec-from-file=`, `-e`, `all=True`); `issues` cannot restrict arguments (`reference_name`, `state: closed`); Claude Code asks from a tool's own check stay overridable, plus the `/gate-setup` ask gaps; `/gate-explain` approximations; the `docs/design.md` Known limits (other plugins and `$.state`, the `/clear` reset bound, a refused `claude -p "/gate-on x"` exits 0, the `session.start` `.catch` write, cached `logDir` and proposals); built for the default permission modes; the conditional limitations (rows 2, 10, 11, 18 as facts; row 9 the installed copy is protected only under `~/.claude/plugins/**`, which moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`, and a `--plugin-dir` mod is not protected; rows 20, 22, 26, 28 with their open part). Do not advise `Bash(dangerouslyDisableSandbox:true)`.

Note: the `MODE_GATE_PROFILES=… claude -p …` example is manual; say that no test covers it.

## Checks and commit

- `npm run test -- tests/readme-examples.test.ts` passes; `npm run docs:lint` passes (MD056 for the table, MD051 for links).
- `npm run format`, then `npm run check`. Re-run the test after `format`: Prettier must not have changed an example block or the table cells.
- `git_commit(message="docs(readme): restructure around reach, allows and limits", paths=["tests/readme-examples.test.ts", "README.md"])`, then `git_push`.
