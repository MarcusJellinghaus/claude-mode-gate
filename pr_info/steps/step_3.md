# Step 3: SECURITY.md — threat model, path tiers and known limits

See [summary.md](summary.md). One commit. Documentation only; the guarding test is step 2's `tests/readme-examples.test.ts` (its release check also scans `SECURITY.md` for placeholders). No new test: there is no behaviour to drive.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_3.md`). Rewrite `SECURITY.md` as specified below, wording every fact from `docs/design.md` (Threat model, Protected paths, Security model and its Known limits, Assumptions) and the merged code. Keep the "Supported Claude Code versions" section and the private-reporting pointer. Run `npm run docs:lint`, `npm run format`, then `npm run check`; commit with `git_commit` (explicit `paths`) and push with `git_push`.

## Precondition

`README.md` has the headings from step 2 (`## What it can reach`, `## What it allows`, `## Path guards`, `## Known limits`). If not, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

`SECURITY.md` only. Optionally the README's Known limits link becomes `[SECURITY.md](SECURITY.md#known-limits)` once that heading exists; if so, add `README.md` to the commit paths.

## WHAT: section order

1. **Intro** (keep): gates Claude's tool calls only; not a sandbox; a mod runs with the user's permissions; deny rules and organisation policy keep precedence. Keep the link to `docs/design.md`, Security model.
2. `## Threat model`: the mod guards against mistakes and prompt injection, not an adversary who can write code and run it (Claude can write a test file under `tests/` and run it with the allowed `npm run test`; the `npm run test -- *` arguments are not restricted). Then the four plain sentences:
   - Only the user switches profiles, and the mod registers no tool for it.
   - A repo cannot set the starting profiles: the project and local settings `env` is not trusted for `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `HOME`, `USERPROFILE` and `XDG_CONFIG_HOME`, and a project `.mode-gate.json` holds proposals only, never active.
   - The mod does not defend against other mods; install only trusted mods.
   - The mod does not protect against anything done outside Claude's tool calls.
3. `## Path guards`: the covered tools (native `Edit` and `Write`; the mcp-workspace write tools `edit_file`, `save_file`, `append_file`, `move_file` with both fields, `delete_this_file`, `delete_directory`; `github_issue_view` with `body_file`). The full **deny** tier and the full **ask** tier, copied from `docs/design.md`, Protected paths (config and log file; `settings*.json` in any `.claude` folder; `~/.claude/plugins/**`; the shell profiles including the PowerShell `*profile*.ps1` entries / the rest of `.claude/`; `package.json`; `scripts/**`; the named tool configs; `.mcp.json` and `.mcp.*.json`; `.github/workflows/**`; `.git/**`; any `.npmrc`; `~/.claude.json`). "Cannot verify" asks, which are denies while not set up and in headless runs. No profile unlocks a protected path for the covered tools.
4. `## Known limits`: the full list, at least one sentence each:
   - **Sandbox.** `decide` ignores Bash input fields other than `command`, so an allow rule also covers a call with `dangerouslyDisableSandbox`, as in Claude Code; no prompt shows while such a rule is active. Do not advise an ask rule `Bash(dangerouslyDisableSandbox:true)`.
   - **Bash deny and ask rules** match by boundary-checked substring. `bash -c "git push"`, `sh -c '...'`, `/usr/bin/git push`, `\git push`, a double space, `git -C . push`, and `rm -rf /*` against `rm -rf /` do not match and fall back to an ask (a deny in subagents and headless runs). A deny rule is not a hard block for Bash.
   - **Other write routes.** PowerShell is a documented gap (v1 gates Bash only; a Claude Code `PowerShell` deny rule in `settings.json` is an untested user option). The native NotebookEdit, other servers' file tools, hard links, a relocated Documents folder (OneDrive `Documents\PowerShell\...profile.ps1` after a Known Folder Move: the PowerShell profile entries are protected only at the default location), and `CLAUDE_CONFIG_DIR` or `CLAUDE_CODE_PLUGIN_CACHE_DIR`, which move Claude Code's files or the installed copy out of the protected `~/.claude/**` locations.
   - **Path spellings.** Symbolic links are resolved on the covered tools, best effort. 8.3 short names are expanded by `realPath`, so the deny applies; only a `~digit` segment that does not resolve asks "cannot verify". Case aliases are normalised. Hard links and volume spellings keep their own spelling.
   - **A Bash command that a profile rule allows is not path-guarded** (an allowed `git add *` is not checked for the file it names). "No profile unlocks a protected path" holds for the covered tools only, and while not set up the mod does not stop a Bash command that Claude Code allows from writing its config.
   - **Relative paths** of a tool rooted outside the project folders the guard knows (session root, cwd, `MCP_CODER_PROJECT_DIR`).
   - **Directory containment.** Deleting or moving a folder is checked against the fixed protected entries only; a protected file nested in an arbitrary subfolder (`src/x/.claude/settings.json`, a nested `.npmrc`) is not found.
   - **Unprotected working tree.** `plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/` and the root `.claude-plugin/` are not protected, so the mod can be developed with itself active, although `npm run test` and `npm run check` execute them. `npm run test -- *` arguments are not restricted.
   - **Auto-memory.** A memory write through the covered tools asks (`~/.claude/**`), by design. That holds only for the covered tools: the `memory_write` that `config.ts` names is not a covered tool.
   - **Subagents.** The subagent deny is Bash-only; an unmatched non-Bash call keeps Claude Code's verdict (allow in a `bypassPermissions` agent). The mod cannot see the permission mode in the tool hooks.
   - **`tool.call`** is registered for Bash only, and a `tool.call` hook costs Bash its background move, live output and Code Mode wait (source: `plugin/.claude-plugin/types/claude-code/index.d.ts`, `tool.run`).
   - **Git.** Only the exact `git push` is allowed and every other push asks; an approved force push can overwrite remote history. `git commit -m x --amend` and `--no-verify` are allowed (flags after the prefix); `git add -f` stages ignored files; `git checkout -b x -f <start>` discards uncommitted changes; `git add --pathspec-from-file=<path>` and `git commit -m x --pathspec-from-file=<path>` print the file's content into Claude's context (reasoned from git's behaviour, not run), and no v1 ask rule catches the `=` form; `git commit -m x -e` opens an editor (not a security issue); the example's `git_commit` allows `all=True`.
   - **`issues`** cannot restrict arguments: `reference_name` (a write to another repository) and `state: closed` pass.
   - **Claude Code asks** from a tool's own check carry no `setting`, `hook` or `plugin` and stay overridable by a mod allow. `/gate-setup` ask gaps: asks added after setup, `flag` asks and plugin-layer rules are not imported; another mod can rewrite `settings.read` answers.
   - **`/gate-explain`** is exact only up to its stand-in Claude Code verdict of `allow`; `--agent` and headless-converted results are approximations.
   - **From `docs/design.md`, Known limits:** any plugin can read `$.state`, and another can rewrite `gate` (through `state.set`) or a command's `args`; a reset that throws or overruns the `session.end` bound leaves profiles active after `/clear`; a refused `claude -p "/gate-on x"` exits 0; a failed write in the `session.start` `.catch` leaves `headless` unset (read as false), so an `sdk` `/gate-on` under `claude -p` would be accepted; `logDir` and the proposals stay cached after the session root changes, until the next reset.
   - The mod is built for the default permission modes; auto and bypass mode are out of scope.
5. `## Conditional limitations`: word each from the Status and Evidence cells of `docs/design.md`, Assumptions (`verified` as a fact, `documented` as "documented, not observed", `partly verified` as the verified part plus the open part, `open` as "not yet known"):
   - Rows 2, 10, 11, 18 (verified), as facts: the subagent Bash deny sees the agent id; assignment binding uses `agent.spawn`, whose order is observed, not guaranteed, and a lost race costs a denial, never wider access; `bypassPermissions` agents are gated like any other (with the Subagents limit above); a module that fails to load leaves everything ungated, reported only in the transcript on hot reload, in `claude --debug` otherwise and on stderr under `claude -p`; `claude plugin validate` catches parse errors and `import()` in CI.
   - Row 9 (documented), the one conditional limit: the installed copy is protected only under `~/.claude/plugins/**`, and the plugins root moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`. A mod loaded with `--plugin-dir` loads in place, so its copy is not protected. Say nothing beyond the Status and Evidence cells, in particular not that installed plugins cannot run under `-p`.
   - Rows 20 (`/clear` and resume not run interactively), 22 (macOS and Linux environment values not run), 26 (a server rooted elsewhere is a known gap), 28 (a subagent's log entries may carry its own session id, so `/gate-why` would not show them), each with its open part.
6. `## Supported versions` and `## Supported Claude Code versions`: keep as they are.
7. `## Reporting a vulnerability`: keep the GitHub private-reporting pointer and the response times. Edit the scope paragraph: a bypass of a documented guarantee (for example a deny that does not fire for a form the docs say it covers, an allow where the docs say ask or deny, or a way for Claude to change its own profiles) is in scope; the documented known limits and an adversary who can write code and run it are out of scope (they are limits, not vulnerabilities), as is anything outside Claude's tool calls.

## HOW

- Links to the README use the step-2 headings (`README.md#what-it-allows`, `README.md#path-guards`, `README.md#known-limits`); lychee checks them in CI only, so verify the slugs by eye.
- Never claim force pushes are blocked, PowerShell is gated or a Bash deny is a hard block.

## Checks and commit

- `npm run docs:lint`, `npm run format`, then `npm run check` (the step-2 release check must still pass).
- `git_commit(message="docs(security): add threat model, path tiers and known limits", paths=["SECURITY.md"])` (plus `README.md` if its link changed), then `git_push`.
