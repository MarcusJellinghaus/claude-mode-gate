# Development

This guide is for people working on the mod itself.

## Set up

Clone the repo and install the dependencies:

```sh
npm ci
```

## Run the working copy

Start Claude Code with the working copy of the mod:

```sh
claude.bat --plugin-dir ./plugin     # Windows
./claude.sh --plugin-dir ./plugin    # macOS, Linux
```

The launchers pass their arguments on to Claude Code (`claude.bat` with `%*`, `claude.sh` with `"$@"`), so this gives you both the MCP tools and the working copy. This was read from the scripts, not run. Bare `claude --plugin-dir ./plugin` (or `CLAUDE_CODE_PLUGIN_DIRS`) loads the working copy without the launcher's MCP setup.

**Warning:** the working copy silently replaces an installed `mode-gate`, while `claude plugin list` still shows the installed one as enabled. `claude --plugin-dir ./plugin plugin list` shows which copy is loaded. See Claude Code's [plugin loading docs](https://code.claude.com/docs/en/plugins/loading.md).

## Dev loop

Run `npm run check` before each commit. It runs every gate in order and stops at the first failure. The full gate list is in [`.claude/CLAUDE.md`](../../.claude/CLAUDE.md#commands).

## Security note

A copy loaded with `--plugin-dir` is not protected by the mod's own path guards (see [SECURITY.md](../../SECURITY.md#conditional-limitations)).

See [the code structure](../design/code-structure.md) and [the architecture map](../architecture/architecture.md).
