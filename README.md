# claude-mode-gate

A Claude Code mod with switchable permission profiles. It starts from Claude Code's own permissions ([native mode](docs/guide/configuration.md#native-and-baseline-mode), the default without a user config) or from a baseline you set up, in which Bash that no active rule allows asks. Named profiles you switch on and off add allows, asks and denies. For other tools the mod adds only its own rules and guards; Claude Code's own verdict applies to the rest.

**Status:** version 0, pre-release. The features of Drafts 01 to 15 are implemented: the config loader, the [commands](docs/guide/commands.md), the permission gate, the path guards and the subagent profile assignments. See [docs/design.md](docs/design.md) for goals, decisions and open points.

Requires Claude Code 2.1.334 or newer.

The mod is built for Claude Code's default permission modes. Auto and bypass mode are out of scope.

## Documentation

- [Configuration](docs/guide/configuration.md): config file, native and baseline mode, /gate-setup, profiles, what the mod allows.
- [Logging](docs/guide/logging.md): where the logs are and what they hold.
- [Commands](docs/guide/commands.md): every /gate-* command and the band.
- [Subagents and headless runs](docs/guide/subagents-headless.md): subagent profiles, MODE_GATE_PROFILES, CI.

## Goals

1. Limited access, chosen by you: a baseline you set up with `/gate-setup`, started from your Claude Code allow and ask rules.
2. Profiles: named bundles of rules you switch on and off, several at once.
3. Simple, visible control: one command per action, and the active profiles are always shown.
4. Tighter security: with a baseline, Bash asks unless an active rule allows that call, and a denied call says which tool to use instead. Native mode keeps Claude Code's own Bash verdict.

## Install

Add the marketplace from `MarcusJellinghaus/claude-mode-gate`, then install `mode-gate` from it:

1. `/plugin marketplace add MarcusJellinghaus/claude-mode-gate`
2. `/plugin install mode-gate@claude-mode-gate`

Then run `/gate-setup` (see [Setup](docs/guide/configuration.md#setup)).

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

The guards check the paths that native `Edit` and `Write`, the mcp-workspace write tools (`edit_file`, `save_file`, `append_file`, both fields of `move_file`, `delete_this_file`, `delete_directory`) and `github_issue_view` with a `body_file` name, also through symlinks and for files not there yet.

- Denied: the mod's config file and its whole log folder, `settings*.json` in any `.claude` folder, `~/.claude/plugins/**` and the shell profiles.
- Ask: files that the allowed `npm run` scripts, git and Claude Code run or load, such as `package.json`, `scripts/**`, the tool configs, `.mcp*.json`, `.github/workflows/**`, `.git/**`, any `.npmrc`, the rest of `.claude/` and `~/.claude.json`. The project's `.mode-gate.json` asks too: it holds the repo's mode-gate profiles.
- A spelling the guard cannot check asks "cannot verify". So does a path outside the project when there is no home folder; a `HOME` set by the repo's settings is ignored.
- In a headless run, such as mcp-coder's automation, these asks are denies.
- In native mode a "cannot verify" ask is a deny, and the risky-file asks leave the call to Claude Code; the field asks and the `.mode-gate.json` ask still ask.

These lists are a summary: the ask tier is not limited to `.npmrc`, `.github/workflows/**` and `.git/**`. The full tiers are in [docs/design/protected-paths.md](docs/design/protected-paths.md#protected-paths) and in [SECURITY.md](SECURITY.md). No profile unlocks a protected path for these tools.

## Known limits

- **Sandbox.** An allow rule also covers a Bash call with `dangerouslyDisableSandbox`, as in Claude Code.
- **Bash deny and ask rules** are boundary-checked substring matches, so wrapped or re-spelled forms (`bash -c "git push"`, `/usr/bin/git push`, `git -C . push`) miss them. In mod mode they fall back to an ask (a deny in subagents and headless runs); in native mode, the default without a user file, they fall back to Claude Code's verdict, which can be allow. A Bash deny rule is not a hard block.
- **Other write routes** are not guarded: PowerShell (a documented gap), NotebookEdit, other servers' file tools, hard links, a relocated Documents folder, and `CLAUDE_CONFIG_DIR` or `CLAUDE_CODE_PLUGIN_CACHE_DIR` moving files out of the protected locations.
- **Path spellings.** Symbolic links are resolved best effort, 8.3 short names are expanded and case aliases are normalised; hard links and volume spellings are not.
- **An allowed Bash command is not path-guarded**: an allowed `git add *` is not checked for the file it names. "No profile unlocks a protected path" holds for the covered tools only, and in native mode a Bash command that Claude Code allows can still write the mod's config.
- **Relative paths** of a tool rooted outside the project folders the guard knows (session root, working folder, `MCP_CODER_PROJECT_DIR`) are checked against the wrong folder.
- **Directory containment** checks the fixed protected entries only: a nested `.claude` or `.npmrc` inside a deleted or moved folder is not found.
- **The working tree is unprotected**: `plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/` and the root `.claude-plugin/` can be edited, and the arguments of `npm run test -- *` are not restricted.
- **Auto-memory** writes ask only through the covered tools.
- **Subagents.** The subagent deny is Bash-only: an unmatched non-Bash call keeps Claude Code's verdict, which is allow in a `bypassPermissions` agent. The permission mode is invisible to the tool hooks.
- **`tool.call`** is registered for Bash only, and costs Bash its background move, live output and Code Mode wait.
- **Git.** `--amend`, `--no-verify`, `git add -f`, `git checkout -b x -f`, `--pathspec-from-file=` and `-e` pass after an allowed prefix, and the example's `git_commit` allows `all=True`. With `--pathspec-from-file=<path>`, git prints the named file's content into Claude's context (reasoned from git's behaviour, not run).
- **`issues`** cannot restrict arguments: `reference_name` (a write to another repository) and `state: closed` pass.
- **Claude Code asks** from a tool's own check stay overridable by a mod allow, and the `/gate-setup` ask gaps remain (see [Setup](docs/guide/configuration.md#setup)).
- **`/gate-explain`** decides with a stand-in `allow` for Claude Code; `--agent` and headless-converted results are approximations.
- **Other plugins** can read `$.state` and rewrite `gate` or a command's `args`.
- **`/clear` reset.** A reset that throws or overruns the `session.end` bound leaves profiles active after `/clear`.
- **A refused `claude -p "/gate-on x"`** exits 0, so a script cannot see the refusal.
- **`session.start` `.catch`.** If its own write fails, `headless` reads as false, so an `sdk` `/gate-on` under `claude -p` would be accepted.
- **Cached config parts.** `logDir` and the proposals stay cached after the session root changes, until the next reset.
- **Permission modes.** The mod is built for the default permission modes; auto and bypass mode are out of scope.
- **The log holds arguments and rules**, masked for the obvious secret forms only (see [Logging](docs/guide/logging.md)); the mod never deletes it.
- **Conditional limitations** (from the assumptions in [docs/design/assumptions.md](docs/design/assumptions.md#assumptions)):
  - The subagent Bash deny relies on the agent id on both tool events (row 2), and `bypassPermissions` agents are gated like any other for the calls a rule set or guard matches (row 11); an unmatched non-Bash call keeps Claude Code's verdict, which is allow there (see [Subagents and headless runs](docs/guide/subagents-headless.md)).
  - Assignment binding uses `agent.spawn`; its order is observed, not guaranteed, and a lost race costs a denial, never wider access (row 10).
  - A module that fails to load leaves everything ungated; `claude plugin validate` in CI catches parse errors and `import()` (row 18).
  - The installed copy is protected only under `~/.claude/plugins/**`, which moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`; this is documented, not observed. A mod loaded with `--plugin-dir` loads in place, so its copy is not protected (row 9).
  - `/clear` and resume were not run interactively (row 20).
  - The environment values on macOS and Linux were not checked (row 22).
  - A file-tool server rooted elsewhere is a known gap (row 26).
  - A subagent's log entries may carry its own session id, so `/gate-why` in the main session would not show them (row 28).

Details: [SECURITY.md](SECURITY.md#known-limits).
