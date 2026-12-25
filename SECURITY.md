# Security

mode-gate gates Claude's tool calls only. It is not a sandbox: a mod runs with the user's permissions. Deny rules and organisation policy keep precedence.

See [the design's security model](docs/design/security-model.md#security-model) for known routes around the gate and how each is closed.

## Threat model

The mod guards against mistakes (a model that wanders off or picks the wrong command) and prompt injection (instructions hidden in a fetched page or a file). It does not stop an adversary who can write code and run it: Claude can write a test file under `tests/` and run it with the allowed `npm run test`, and the arguments of `npm run test -- *` are not restricted.

- Only the user switches profiles, and the mod registers no tool for it.
- A repo cannot set the starting profiles. The project and local settings `env` is not trusted for `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `MODE_GATE_MACHINE`, `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`, `COMPUTERNAME` and `HOSTNAME`. A project `.mode-gate.json` profile is never active by itself: in mod mode it is a proposal, and in native mode only the user's explicit `/gate-on <name>` switches it on, as a snapshot.
- The mod does not defend against other mods. Install only trusted mods.
- The mod does not protect against anything done outside Claude's tool calls.

## What it can reach

**The mod's own footprint.** It reads the user config, a project `.mode-gate.json`, its log folder and files, Claude Code's settings (through `$.settings.read`) and, for the log's session line, its own `plugin.json`, `/etc/hostname`, `/.dockerenv` and `/run/.containerenv`; it calls `$.fs.stat` to resolve paths. It writes the log files, the user config only on `/gate-setup write` or `add`, and its session state in `$.state`. It reads the environment variables `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `XDG_CONFIG_HOME`, `HOME`, `USERPROFILE`, `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`, and `MCP_CODER_PROJECT_DIR` for the guard context. It registers no tools of its own and makes no network calls.

**The built-in `git-write` profile** allows `Bash(git add *)`, `Bash(git commit -m *)`, `Bash(git checkout -b *)` and the exact `Bash(git push)`. What they reach is under [What the mod allows](docs/guide/configuration.md#what-the-mod-allows), Git.

**`examples/config.json`** is an example, not something the mod ships. Its baseline allows:

- the mcp-workspace read tools, `github_issue_view` among them (its `body_file` writes a file, which the path guard covers);
- all six mcp-workspace write tools: `edit_file`, `save_file`, `append_file`, `move_file`, `delete_this_file` and `delete_directory`. The server confines them to the project folder. Git restores tracked files, but deleting an untracked file cannot be undone;
- the `npm run` scripts listed below;
- Skill and Agent;
- WebFetch and WebSearch, which can leak data and carry injected instructions.

The scripts, in config order:

<!-- readme-scripts -->

- `npm run check`
- `npm run typecheck`
- `npm run types:lay`
- `npm run lint:fast`
- `npm run lint`
- `npm run format`
- `npm run format:check`
- `npm run test`
- `npm run test:coverage`
- `npm run arch`
- `npm run deadcode`
- `npm run docs:lint`
- `npm run check:manifests`
- `npm run check:catch`
- `npm run check:pins`
- `npm run check:docs`
- `npm run plugin:validate`
- `npm run plugin:test`
- `npm run audit`
- `npm run test -- *`

<!-- /readme-scripts -->

The arguments of `npm run test -- *` are not restricted.

The example's `issues` profile allows the mcp-workspace GitHub writes plus `github_label_list` and `github_subissue_list`. It hardcodes the server name `mcp-workspace`, so users of another server write their own. Its `git-write` replaces the built-in one and adds `git_branch`, `git_commit` and `git_push`.

**What stays unprotected.** The working tree, Bash commands an allow rule holds and the write routes the guards do not cover are open; see [Known limits](#known-limits).

## Path guards

The path guard covers these tools: the native `Edit` and `Write`; the mcp-workspace write tools `edit_file`, `save_file`, `append_file`, `move_file` (both of its fields), `delete_this_file` and `delete_directory`; and `github_issue_view` with a `body_file`, which writes the issue body there. An MCP tool name matches on the part after the last `__`, so any server prefix counts. It checks a path also through symbolic links and for files that do not exist yet.

Denied: the mod's config and log folder, Claude Code's `settings*.json` files, the installed copy of the mod and the shell profiles. Ask: the rest of any `.claude/` folder, the project's tooling, scripts and CI files, `.git/`, `.npmrc`, `~/.claude.json` and `.mode-gate.json`. The full lists are in [the design's protected paths](docs/design/protected-paths.md#protected-paths).

A spelling the guard cannot read asks "cannot verify". So does a path outside the project when there is no home folder; a `HOME` set by the repo's settings is ignored. In native mode, and in headless runs, these asks are denies; in headless runs the ordinary path asks are denies too. In native mode the risky-file asks above do not apply, except the `.mode-gate.json` ask. No profile unlocks a protected path for the covered tools.

## Native mode trade-off

[Native mode](docs/guide/configuration.md#native-and-baseline-mode) (no user file, or `"base": "native"`) gives up the design goal that Bash needs manual approval unless a rule allows the call. While it is on:

- A repo can allow itself Bash through its own settings, as in plain Claude Code, and can offer profiles that one explicit `/gate-on` switches on. Claude cannot change such a profile through the covered write tools without an ask, and a switched-on profile is a snapshot. A Bash command can still write `.mode-gate.json`, the known Bash gap of every guarded file.
- The risky-file asks do not apply (`.git/**`, the rest of `.claude/`, `package.json`, `scripts/**`, `.npmrc` and the others above). A user who moves from a mod file to a native file loses them; the protected-path denies stay.
- A profile deny's known bypass forms (`/usr/bin/git push`, `bash -c "…"`) fall back to Claude Code's verdict, which can be allow, instead of degrading to an ask (see "Bash deny and ask rules" below).
- Redirect hints and headless profile hints attach only to the mod's own asks, so Claude Code's Bash asks get none.
- `bypassPermissions` agents and engine forks (compaction, memory) get Claude Code's Bash verdict.

The mod is never looser than plain Claude Code plus the path guards plus the profiles the user switched on.

## Known limits

These are limits of the design, not vulnerabilities.

- **Sandbox.** `decide` ignores Bash input fields other than `command`, so an allow rule also covers a call with `dangerouslyDisableSandbox`, as in Claude Code. No prompt shows while such a rule is active.
- **Bash deny and ask rules** match by boundary-checked substring. `bash -c "git push"`, `sh -c '...'`, `/usr/bin/git push`, `\git push`, a double space, `git -C . push`, and `rm -rf /*` against a rule `rm -rf /` do not match. They fall back to an ask, which is a deny in subagents and headless runs; in native mode they fall back to Claude Code's verdict, which can be allow. A deny rule is not a hard block for Bash.
- **Other write routes.** PowerShell is a documented gap: version 1 gates Bash only, and a Claude Code `PowerShell` deny rule in `settings.json` is an untested user option. The native NotebookEdit, other servers' file tools and hard links are not guarded. Neither is a relocated Documents folder: after a Known Folder Move the profile sits at `OneDrive\Documents\PowerShell\...profile.ps1`, and the PowerShell profile entries are protected only at the default location. `CLAUDE_CONFIG_DIR` and `CLAUDE_CODE_PLUGIN_CACHE_DIR` move Claude Code's files or the installed copy out of the protected `~/.claude/**` locations.
- **Path spellings.** Symbolic links are resolved on the covered tools, best effort. 8.3 short names are expanded by `realPath`, so the deny applies; only a `~digit` segment that does not resolve asks "cannot verify". Case aliases are normalised. Hard links and volume spellings keep their own spelling.
- **A Bash command that a profile rule allows is not path-guarded.** An allowed `git add *` is not checked for the file it names. "No profile unlocks a protected path" holds for the covered tools only, and in native mode it does not stop a Bash command that Claude Code allows from writing its config or `.mode-gate.json`.
- **Relative paths** of a tool rooted outside the project folders the guard knows (the session root, the working folder and `MCP_CODER_PROJECT_DIR`) are checked against the wrong folder.
- **Directory containment.** Deleting or moving a folder is checked against the fixed protected entries only. A protected file nested in an arbitrary subfolder, such as `src/x/.claude/settings.json` or a nested `.npmrc`, is not found.
- **Unprotected working tree.** `plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/` and the root `.claude-plugin/` are not protected, so the mod can be developed with itself active, although `npm run test` and `npm run check` execute them. The arguments of `npm run test -- *` are not restricted.
- **Auto-memory.** A memory write through the covered tools asks, since it matches `~/.claude/**`; this is by design. It holds only for the covered tools: the `memory_write` tool that `config.ts` names is not a covered tool.
- **Subagents.** The subagent deny is Bash-only, and native mode has none. An unmatched non-Bash call keeps Claude Code's verdict, which is allow in a `bypassPermissions` agent. The mod cannot see the permission mode in the tool hooks.
- **`tool.call`** is registered for Bash only. A `tool.call` hook costs Bash its background move, live output and Code Mode wait (see `tool.run` in the engine's type declarations).
- **Git.** Only the exact `git push` is allowed and every other push asks; an approved force push can overwrite remote history. `git commit -m x --amend` and `--no-verify` are allowed, since flags after the prefix pass. `git add -f` stages ignored files. `git checkout -b x -f <start>` discards uncommitted changes. `git add --pathspec-from-file=<path>` and `git commit -m x --pathspec-from-file=<path>` print the file's content into Claude's context (reasoned from git's behaviour, not run), and no version 1 ask rule catches the `=` form. `git commit -m x -e` opens an editor, which is not a security issue. The example config's `git_commit` rule allows `all=True`.
- **`issues`** cannot restrict arguments: `reference_name` (a write to another repository) and `state: closed` pass.
- **Claude Code asks** that come from a tool's own check carry no `setting`, `hook` or `plugin` and stay overridable by a mod allow. In mod mode so does an ask from a settings `ask` rule, which carries `rule`; native mode passes it through. `/gate-setup` leaves ask gaps: asks added after setup, `flag` asks and plugin-layer rules are not imported, and another mod can rewrite what `settings.read` returns (see [Setup](docs/guide/configuration.md#setup)).
- **`/gate-explain`** is exact only up to its stand-in Claude Code verdict of `allow`. Its `--agent` and headless-converted results are approximations.
- **Other plugins** can read `$.state`. Another plugin can rewrite `gate` through `state.set`, or rewrite a command's `args`.
- **`/clear` reset.** A reset that throws or overruns the `session.end` bound leaves profiles active after `/clear`.
- **A refused `claude -p "/gate-on x"`** exits 0, so a script cannot see the refusal.
- **`session.start` `.catch`.** If its own write fails, `headless` stays unset and reads as false, so an `sdk` `/gate-on` under `claude -p` would be accepted.
- **Cached config parts.** `logDir` and the proposals stay cached after the session root changes, until the next reset. `/gate-on` reads repo profiles fresh from the current root, and an active repo profile stays the snapshot it took.
- **Permission modes.** The mod is built for the default permission modes. Auto and bypass mode are out of scope.
- **The log holds arguments and rules.** The always-on log records each call's arguments (a Bash command, file paths, MCP arguments), Claude Code's rule strings, a permission prompt's suggestions, slash command arguments and, on each session line, the permission rules of all five settings layers and the repo's remote URL, masked by the mod's own patterns. Masking catches the obvious forms only: a secret passed as a separate word (`--password x`, `curl -u user:pass`) stays readable, and the other gaps are listed in [docs/design/logging.md, Decision log](docs/design/logging.md#decision-log). File contents, prompt text and tool output are never logged. The log folder is denied to the covered write tools, not to reads; anyone who can read the user's home folder can read it. The mod never deletes log files.

## Conditional limitations

These depend on Claude Code behaviour recorded in [docs/design/assumptions.md](docs/design/assumptions.md#assumptions).

- The subagent Bash deny sees the agent id: `tool.call` and `tool.check` carry it, and it is absent on the main loop (row 2, verified).
- Assignment binding uses `agent.spawn`, which resolved before the subagent's first tool call in every probe. That order is observed, not guaranteed; a lost race costs a denial, never wider access (row 10, verified).
- `bypassPermissions` agents are gated like any other: their calls raise the tool hooks and a mod deny is enforced (row 11, verified). The Subagents limit above still applies.
- A module that fails to load leaves everything ungated. It is reported only in the transcript on hot reload, in `claude --debug` otherwise and on stderr under `claude -p`. `claude plugin validate` catches parse errors and `import()` in CI (row 18, verified).
- The installed copy is protected only under `~/.claude/plugins/**`, and the plugins root moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`. This is documented, not observed. A mod loaded with `--plugin-dir` loads in place, so its copy is not protected (row 9).
- What `/clear` and resume do to the session id and `session.start` is documented, not observed: they were not run interactively (row 20).
- `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME` and `MODE_GATE_*` were checked on Windows. On macOS and Linux they are not yet known (row 22, partly verified).
- The mcp-workspace tools resolve relative paths against their server's project folder. A server rooted anywhere else is a known gap, and a case where the session root and the working folder differ was not run (row 26, partly verified).
- A subagent's hook may get its own session id. It is documented, not observed; if so, its log entries carry that id and `/gate-why` in the main session does not show them (row 28).

## Supported versions

Only the latest release receives security fixes.

## Supported Claude Code versions

mode-gate supports Claude Code 2.1.334 and newer, as declared in `plugin.json`. Below that floor the mod may not run, and then nothing is gated. Where it runs, it checks `$.session.version()` at session start, records the result and warns in the transcript when the version is below the floor or unknown. While the check has not passed, the mod's allow rules are off. Claude Code's own verdict and the mod's denies and asks still apply.

The check does not defend against other plugins: another plugin can answer `$.session.version()` or rewrite a `ui.log` line.

## Reporting a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue for a vulnerability.

I aim to acknowledge a report within 7 days and to say how I plan to proceed within 14 days.

A bypass of a documented guarantee is in scope: for example a deny that does not fire for a form the docs say it covers, an allow where the docs say ask or deny, or a way for Claude to change its own profiles. The [known limits](#known-limits) and an adversary who can write code and run it are out of scope: they are limits, not vulnerabilities. So is anything outside Claude's tool calls.
