# CLAUDE.md

claude-mode-gate is a Claude Code mod (TypeScript, strict mode) with switchable permission profiles. Goals and open items live in [docs/design.md](../docs/design.md), the entry point of the spec; the detailed decisions live under [docs/design/](../docs/design/). Read it first.

## MCP tools — mandatory

Start Claude with `claude.bat` (Windows) or `claude.sh` (macOS, Linux), not bare `claude`. The launcher finds the `mcp-workspace` install and sets `MCP_CODER_VENV_PATH`, `MCP_CODER_VENV_DIR`, `MCP_CODER_PROJECT_DIR`, `DISABLE_AUTOUPDATER`, `FORCE_AUTOUPDATE_PLUGINS` and `MCP_TIMEOUT`, which `.mcp.json` needs. `.mcp.linux.json` and `.mcp.macos.json` are the platform variants.

**Use the `mcp__mcp-workspace__*` tools for every file, git and GitHub operation they cover**, writes included. Native `Read`, `Write`, `Edit`, `Glob`, `Grep` and Bash are only for what they do not cover. Check the mapping table first.

**Justify any native tool.** Before Read, Write, Edit, Glob, Grep or Bash, say in chat, on two lines:

- _What it does_ — one sentence.
- _Why MCP doesn't_ — which tool you would have used, and what stops it.

If you can't name the gap, use the MCP tool. Exempt: the approved `npm run` scripts (see Commands). Put the same two lines in the Bash `description`, where the permission prompt shows them. Do not ask in chat before a Bash call: the prompt is the one approval. Subagents follow the same rule. Read logs and output files with `read_file` or `search_files`, never with shell `cat`, `tail` or `grep`.

**Protected files** (`.mcp*.json`, `.claude/settings*.json`, `.mcp-file-access`): MCP refuses writes to them by design. Stop and ask the user to edit the file. A refusal is not a gap, so never fall back to native Edit, Write, Bash or PowerShell.

**No session scratchpad.** MCP tools can't write outside the project, so every temporary file goes in `.scratch/`. A tool result too big to return is saved outside the repo: fetch it again with an MCP tool into `.scratch/` (for example `github_issue_view(…, body_file=".scratch/issue_<n>_body.md")`, or `max_lines`) instead of reading the saved file.

**Scratch files** go in `.scratch/`: gitignored, and writable for MCP through its `read-write` rule in `.mcp-file-access`. Other sessions may share it: name your files by issue or topic, and delete only the files you wrote (`delete_this_file`) or a `.scratch/` subfolder you created (`delete_directory(<subfolder>, recursive=True)`), never `.scratch/` itself. The user deletes `.scratch/` by hand, when no session runs in this folder. Exception: `.scratch/logs/` (analysis logs, `/epic_run` journals) is kept, and no session deletes anything there.

### Tool mapping

| Task                                                   | Tool                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Read, edit, write, append files                        | `read_file`, `edit_file`, `save_file`, `append_file`                                                                    |
| Delete file or directory, move                         | `delete_this_file`, `delete_directory`, `move_file`                                                                     |
| List, search                                           | `list_directory`, `search_files`                                                                                        |
| Engine API (`claude-code` types)                       | `read_file` / `search_files` on `plugin/.claude-plugin/types/claude-code/index.d.ts`                                    |
| Dependency source                                      | `read_file` / `search_files` under `node_modules/<package>/`                                                            |
| Reference projects                                     | `get_reference_projects`, `read_reference_file`, `list_reference_directory`, `search_reference_files`                   |
| Branch status, base branch, file size                  | `check_branch_status`, `get_base_branch`, `check_file_size`                                                             |
| Git read (status, diff, log, show, fetch, ls_files, …) | `git`                                                                                                                   |
| Git write (branch, commit, push, force-push)           | `git_branch`, `git_branch_delete`, `git_commit`, `git_push`, `git_push_force`                                           |
| GitHub read                                            | `github_issue_view`, `github_issue_list`, `github_pr_view`, `github_search`, `github_label_list`                        |
| GitHub write                                           | `github_issue_create`, `github_issue_edit`, `github_issue_comment`, `github_pr_create`                                  |
| Issue workflow status                                  | `github_issue_set_status`                                                                                               |
| PR review threads                                      | `github_review_comment_reply`, `github_review_thread_resolve`                                                           |
| Format, type-check, lint, test, every other gate       | `npm run <script>` via Bash (see Commands)                                                                              |
| Check a JS/TS/Node behaviour before claiming it        | scratch probe (below)                                                                                                   |
| Follow mcp-coder's Jenkins builds for an issue         | `/jenkins_watch` (`mcp-coder watch` in the background, followed in the chat by a Monitor on `mcp-coder watch --follow`) |

`.mcp-file-access` exposes `plugin/.claude-plugin/types/` and `node_modules/` read-only, although both are gitignored.

**Never call the tools behind the npm scripts directly:** no `npx tsc`, `npx eslint`, `npx prettier`, `npx vitest`, `npx depcruise`, `npx knip`, and no `node -e`. The scripts carry the config and flags CI uses, and only they are pre-approved. One test file: `npm run test -- tests/<name>.test.ts`.

**Reference projects:** `mcp-coder` (`~/Documents/GitHub/mcp_coder`) is the model for the skills, agents, launcher scripts and settings copied into this repo. Check it before asking how something is done there. `mcp-tools-py` (`~/Documents/GitHub/mcp-tools-py`) is the model for the code-quality MCP tools. The reference tools and `git` with `reference_name` are the only cross-repo route; for a repo that is not a reference project, stop and report.

### Scratch probes

Don't assert JavaScript, TypeScript or Node behaviour you haven't run. Probe it: `save_file(".scratch/probe_<issue or topic>.mjs", …)` (or `.ts`: Node strips the types), then `node .scratch/probe_<issue or topic>.mjs`, which asks for approval. Delete your probe file when done (`delete_this_file`). If you reason instead of running, label the conclusion analytical.

### Git and GitHub

- **Bash only for** `git rebase` and the other steps the `/rebase` skill lists, `git push --force-with-lease` when `git_push_force` refuses, and `gh pr edit` (no MCP tool). Never `git add`, `git commit` or `git push` via Bash.
- **Before every commit:** `npm run format`, then `npm run check`, then `git_commit`.
- **`git_commit`:** always pass `paths`, never `all=True`, which commits every untracked file that is not gitignored.
- **Commit messages and PR text:** conventional format, no attribution footers (`attribution` in `.claude/settings.json` is empty).
- **Status labels:** `github_issue_create` and `github_issue_edit` reject `status-*` labels; use `github_issue_set_status`.
- **Privileged agents:** `commit-pusher`, `issue-updater` and `issue-approver` carry a frontmatter `PreToolUse` hook that allows their extra tools without a prompt (`git_commit` and `git_push`, `github_issue_edit`, `github_issue_set_status`). No `bypassPermissions`. Frontmatter hooks are skipped in untrusted folders and under `-p`, where those tools prompt or are denied.
- **Agent Bash guard:** the agents with Bash (`code-engineer`, `issue-analyst`, `plan-engineer`, `commit-pusher`) carry a `PreToolUse` hook, `scripts/agent-bash-guard.mjs`, that denies every Bash call except `npm run <script>` for the scripts named in the hook, plus `npm run test -- tests/<name>.test.ts` where `test` is named. The first three may run every gate (`issue-analyst` not `format`); `commit-pusher` runs `npm run format` only, so the supervisor runs `npm run check` before launching it. It only denies: a call it lets through still needs the allow rules in `.claude/settings.json`. Where frontmatter hooks are skipped, the agents fall back to those rules alone.
- **Bash discipline:** no `cd` prefix, no `git -C`: commands already run in the project directory. Don't chain approved with unapproved commands.

### Skills, agents and knowledge base

`.claude/skills`, `.claude/agents` and `.claude/knowledge_base` are deployed by `mcp-coder init --just-skills` and then adapted: the Python tools (`mcp-tools-py`) are replaced by the npm scripts (format → `npm run format`, ruff → `npm run lint:fast`, pylint → `npm run lint`, mypy → `npm run typecheck`, pytest → `npm run test`, vulture → `npm run deadcode`, import-linter → `npm run arch`) and `python.md` is dropped. A refresh redeploys them and re-applies those adaptations: see the refresh list in [README.md](README.md), which also lists what still needs mcp-coder (wiki: `Processes/Chore Implementation`, step 3). Chores are collected in the chore list issue #40.

### Obsidian knowledge base

Shared knowledge base across the repos (`obsidian-dev-wiki`), via the `obsidian-wiki` MCP server.

**Read at the start of non-trivial work:** `Home.md`, `Repos/claude-mode-gate.md`, and any `Processes/` note matching the task. If a process note covers the task, follow it.

**Write only what is durable, general and homeless** (see the wiki's `Conventions.md`). Always write to `Field Notes/`; edit `Repos/`, `Processes/` or `Plans/` only when asked. Call the Obsidian tools one at a time.

### Asking questions and MCP outages

Ask questions as plain text in the chat, never with a question tool. Say at once if the MCP tools are not available: it blocks all work.

## Principles

- **TDD.** Write a failing test first, make it pass with the simplest code, then refactor. A bug fix starts with a failing test that reproduces it.
- **KISS.** Choose the simplest design that works. No feature, option or abstraction without a present need. Defer what "Later" and "Open items" in `docs/design.md` leave open.
- **Clean code.** Small functions with one job. Names that state intent. No dead code and no comments that restate the code. Comments explain why, not what.
- **Doc comments.** Exported declarations in `plugin/hooks/` carry a short `/** */` saying what it is for and why; `npm run lint` enforces it.
- **Concise writing.** Chat, commit messages, PR text, docs and comments are short and readable. Lead with the outcome, say it once, and use complete sentences.

**Chat answers: short and plain.** Aim for one screen.

- First line answers the question asked, in plain words.
- Explain _what it does_ and _why it matters_, not where it lives. File paths, line numbers, function names and contract IDs only when I need them to act.
- One recommendation, not a menu. Options only when the choice is really mine — at most three, one line each.
- A three-line example beats a table or a paragraph.
- Detail goes into the issue, plan or file, not the chat.
- Before sending: would someone who hasn't seen the code follow it? If not, cut and simplify.

## Commands

Run everything with `npm run check`. It runs each gate below in order (`scripts/check.mjs`) and stops at the first failure. It prints one line per gate and only the failing gate's last 60 lines, so read its output as it is, without `tail` or `grep`. Individual gates:

| Command                   | Gate                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`       | Lays the engine's types if missing or from another version (`npm run types:lay` forces it), locally with the pinned Claude Code devDependency (run `npm ci` after a bump), then `tsc --noEmit`, strict mode plus noUncheckedIndexedAccess, exactOptionalPropertyTypes and more; scripts included. CI also runs it on the floor |
| `npm run lint:fast`       | oxlint with its correctness rules (`.oxlintrc.json`), in milliseconds. Run it first: it catches plain mistakes before the slower ESLint run                                                                                                                                                                                    |
| `npm run lint`            | ESLint, type-aware `strictTypeChecked` rules, eslint-plugin-security's recommended rules and eslint-plugin-jsdoc's doc-comment rules on the exports of `plugin/hooks/`; any warning fails                                                                                                                                      |
| `npm run format:check`    | Prettier (`npm run format` fixes and lists only the files it changed)                                                                                                                                                                                                                                                          |
| `npm run arch`            | dependency-cruiser architecture rules; fails when a source file is not cruised                                                                                                                                                                                                                                                 |
| `npm run deadcode`        | knip: unused files, exports, dependencies                                                                                                                                                                                                                                                                                      |
| `npm run docs:lint`       | markdownlint                                                                                                                                                                                                                                                                                                                   |
| `npm run check:manifests` | plugin, marketplace and hooks JSON are valid and agree                                                                                                                                                                                                                                                                         |
| `npm run check:catch`     | every gating hook in `register.ts` has a `.catch`                                                                                                                                                                                                                                                                              |
| `npm run check:pins`      | workflow actions are pinned to a full commit SHA                                                                                                                                                                                                                                                                               |
| `npm run check:docs`      | required docs exist (`RELEASE=1` also bans placeholders)                                                                                                                                                                                                                                                                       |
| `npm run plugin:validate` | `claude plugin validate plugin --strict` through `scripts/plugin-validate.mjs`, which accepts only the missing-version warning; locally with the pinned Claude Code; CI also runs it on the floor                                                                                                                              |
| `npm run plugin:test`     | kit tests in `plugin/tests/`, run by `claude plugin test` in the engine's sandbox                                                                                                                                                                                                                                              |
| `npm run test`            | vitest unit tests; the engine types must be laid first (`npm run typecheck` or `npm run types:lay`), since `plugin/tsconfig.json` extends them                                                                                                                                                                                 |
| `npm run test:coverage`   | unit tests with a 95% threshold per file on `policy.ts`, `config.ts`, `commands.ts`, `engine-version.ts`, `gate.ts`, `paths.ts`, `guards.ts`, `assignment.ts`, `log-format.ts`, `explain.ts`, `setup.ts` and `log-lines.ts`                                                                                                    |
| `npm run audit`           | `npm audit` at high severity, minus `audit-allowlist.json`                                                                                                                                                                                                                                                                     |

These commands, plus `npm run types:lay` and `npm run test -- <file>`, are pre-approved in `.claude/settings.json`, so run them freely without asking. Run `npm run check` before every commit.

`typecheck` (its `tsc` step), `lint:fast` and `lint` run their tool through `scripts/run-tool.mjs`: a 120 s limit, after which the tool is killed and the gate fails with exit 124, and the full output in `logs/mcp_tools_ts_<tool>_<YYYYMMDD_HHMMSS>.log` (the newest 20 per tool are kept). A failure ends with `<tool>: <result>, log: <path>`; read that log with `read_file`. A gate that hangs is a bug to report, not one to wait out.

## Testing strategy

The strategy is layered. Cheap, deterministic gates run first, and the security boundary gets the strictest checks.

1. **Static analysis.** oxlint runs first as a fast pass without type information. Strict TypeScript and type-aware ESLint catch type errors, unhandled promises (`no-floating-promises` matters here: an unhandled promise skips the fail-closed `.catch`) and non-exhaustive `switch` statements over verdicts or modes. eslint-plugin-jsdoc requires a `/** */` doc comment with a meaningful description on every export in `plugin/hooks/` and rejects types in JSDoc. Prettier keeps formatting out of reviews.
2. **Architecture checks.** dependency-cruiser enforces the structure in "Architecture rules" below. knip removes dead code, which in a security gate is also attack surface.
3. **Unit tests (vitest).** `policy.ts` is pure, so it is tested with tables: one row per case, with the call, the active rule sets, the guard results, Claude Code's verdict and the expected decision. Cover at least:
   - every rule in the decision order, and the order itself (the first match wins);
   - Bash with chained commands (`&&`, `;`, `|`), substitution (`$()`, backticks), newlines and odd spacing;
   - that a deny from Claude Code is never overridden;
   - that unknown input falls back to `ask` or `deny`, never `allow`.
4. **Wiring tests.** `register.ts` is thin and is tested through the plugin test kit once its API is verified (assumption 4 in `docs/design/assumptions.md`). Include fail-closed tests (when a hook throws, `tool.call` denies; `tool.check` denies without an `approver` and asks with one), the reset test (after `/clear` no switched-on profile stays active; in native mode the start profiles return from the next config load) and the band test.
5. **Contract checks.** `check:manifests` validates the manifests and `check:catch` validates the fail-closed rule. `claude plugin validate --strict` (through `scripts/plugin-validate.mjs`, which accepts only the missing-version warning) and `claude plugin test` run on `plugin/` in `npm run check` and CI, with the Claude Code version pinned in `package.json`. CI also runs `typecheck`, `lint`, `plugin:validate` and `plugin:test` on the floor in `plugin.json` (`floor-checks`, not required), and daily on the latest Claude Code release (`claude-code-latest.yml`, not required).
6. **Documentation checks.** markdownlint, a link check (lychee, CI only) and `check:docs`. A change that alters behaviour updates README.md or the guide that describes it, and CHANGELOG.md, in the same commit.
7. **Security checks.** `npm run lint` runs eslint-plugin-security's recommended rules: any warning fails, and each suppression is inline and names the rule and a reason. `npm audit` and gitleaks in CI. SECURITY.md is kept in step with the security model in `docs/design/security-model.md`.

Rules for writing tests:

- Test behaviour through `decide`, not its internals.
- Every security rule gets a negative test: the case that must not be allowed.
- Write the test before the code (see Principles).
- Tests must not touch the real `~/.claude`, the network or the clock.

## Architecture rules

Enforced by `npm run arch` and `tests/repo-structure.test.ts`.

- `plugin/hooks/policy.ts` is pure. It imports nothing and uses no `$`, no state, no I/O.
- `plugin/hooks/register.ts` is thin wiring that calls `policy.ts`. Nothing imports it.
- The data file `plugin/hooks/builtin-profiles.ts` imports nothing at runtime; it may import types from `policy.ts` only.
- `plugin/hooks/config.ts` may import only `policy.ts`, `builtin-profiles.ts` and `paths.ts`.
- `plugin/hooks/paths.ts` is pure: it imports nothing and uses no `$`. It holds the path string helpers.
- `plugin/hooks/guards.ts` is pure: it imports `paths.ts` at runtime and only types from `policy.ts`, and uses no `$`. It holds the path guard and the redirect hint.
- `plugin/hooks/commands.ts` is pure: it imports only types from `policy.ts` and `config.ts`, and uses no `$`. It holds the `gate` state type, the transitions and the command texts, and the live helpers (held profiles, the effective-set input, available profiles, drop allow lists).
- `plugin/hooks/engine-version.ts` is pure: it imports nothing and uses no `$`. It holds the Claude Code floor and the version check.
- `plugin/hooks/gate.ts` is pure: it imports only `policy.ts` and uses no `$`. It holds the shared decision path of the tool hooks.
- `plugin/hooks/assignment.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the subagent assignment logic: marker, check, effective set, revoke.
- `plugin/hooks/log-format.ts` is pure: it imports nothing and uses no `$`. It holds the log file names and parts, the `/gate-why` text and the band text.
- `plugin/hooks/log-hooks.ts` is the logging wiring: the write queue, the log file lookup and the `/gate-why` reads. Only `register.ts` imports it; it imports only types from `claude-code`, never writes `$.state` or `$.store`, and reaches `gate` only through the `LogWiring` callbacks `register.ts` binds.
- `plugin/hooks/explain.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the `/gate-explain` argument parsing and the text of a dry-run decision with its notes.
- `plugin/hooks/setup.ts` is pure: it imports `config.ts` and only types from `policy.ts`, and uses no `$`. It holds the `/gate-setup` decision and its texts.
- `plugin/hooks/log-lines.ts` is pure: it imports only `paths.ts` and `policy.ts`, and uses no `$`. It holds the masking, the value cutting and the log line builders.
- `plugin/types/index.d.ts` is the engine's `PluginState` contract. It imports nothing and holds a copy of the state types from `plugin/hooks/`; change both in the same commit (`tests/commands-types.test.ts` fails while they differ).
- Production code (`plugin/hooks/`, `plugin/types/`) never imports from `tests/` or from devDependencies.
- No circular imports.
- Every gating hook has a `.catch` that fails closed (`ask` or `deny`, never `allow`). Two exceptions: the `agent.spawn` `.catch` passes through with `next(e)`, so the subagent starts unbound, the restrictive side for assignment; and the catch-all `command.run` logging hook, which decides nothing, has no `.catch`. The engine hands an error inside `next` to the outermost `.catch` of the mod's chain, so one there would answer in place of the `gate-*` hooks' own.

## Workflow

- Work on a feature branch. Commit and push after each major change.
- Run `npm run check` before committing. CI runs the same gates, plus the Windows matrix, link check and secret scan.
- Job and matrix `name:` values in `.github/workflows/ci.yml` are check names. Renaming or removing a required job, or adding one that should be required, also needs the `main` ruleset (an admin step) and `docs/repo-settings.md` updated; changing `node: [24]` renames two required contexts. Never skip a check with a step-level `if`.
- The marketplace is `claude-mode-gate` and the plugin `mode-gate`. The licence is MIT.
