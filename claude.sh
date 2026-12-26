#!/usr/bin/env bash
# Launcher for Claude Code with the mcp-workspace MCP server.
# Adapted from mcp-coder's claude.sh: this repo has no Python project env, so only the
# tool env (where mcp-workspace is installed) is discovered.
# Assumes you're running from the project root.

set -u
clear

# === Warn, never stop, when Claude Code is missing or below the floor in plugin.json ===
CLAUDE_BIN="${CLAUDE_BIN:-$HOME/.local/bin/claude}"
CLAUDE_HAVE="$("$CLAUDE_BIN" --version 2>/dev/null | awk '{print $1}' || true)"
CLAUDE_PAUSE=""
if ! command -v node >/dev/null 2>&1; then
    # Without node the floor comes from plugin.json's engines line.
    CLAUDE_FLOOR="$(sed -n 's/.*"claude-code": *"\([^"]*\)".*/\1/p' plugin/.claude-plugin/plugin.json 2>/dev/null)"
    echo "WARNING: Node.js not found, so the Claude Code version is not checked. mode-gate needs Claude Code ${CLAUDE_FLOOR:-the floor in plugin.json}. Fix: install Node.js and put it on PATH."
    CLAUDE_PAUSE=1
# Exit 0 means no pause; any other code pauses.
elif ! node scripts/claude-version.mjs "$CLAUDE_HAVE"; then
    CLAUDE_PAUSE=1
fi
if [ -n "$CLAUDE_PAUSE" ]; then
    # Claude Code clears the screen as it starts: hold the warning for a key or 5 s.
    echo "Press a key to continue (continuing in 5 s)."
    read -r -s -n 1 -t 5 || true
fi

# === Step 1: Tool env discovery ===
TOOL_VENV_BIN=""
if [ -n "${VIRTUAL_ENV:-}" ]; then
    TOOL_VENV_BIN="$VIRTUAL_ENV/bin"
else
    MCP_WORKSPACE_PATH="$(command -v mcp-workspace 2>/dev/null || true)"
    if [ -n "$MCP_WORKSPACE_PATH" ]; then
        TOOL_VENV_BIN="$(cd "$(dirname "$MCP_WORKSPACE_PATH")" && pwd)"
    fi
fi

if [ -z "$TOOL_VENV_BIN" ]; then
    echo "ERROR: Cannot find mcp-workspace installation."
    echo
    echo "Either:"
    echo "  1. Activate the tool environment: source path/to/tool/.venv/bin/activate"
    echo "  2. Ensure mcp-workspace is on your PATH: pip install mcp-workspace"
    exit 1
fi

# === Step 2: Set tool env variables ===
MCP_CODER_VENV_PATH="$TOOL_VENV_BIN"
MCP_CODER_VENV_DIR="$(cd "$MCP_CODER_VENV_PATH/.." && pwd)"

# === Step 3: MCP tool verification ===
if [ ! -x "$MCP_CODER_VENV_PATH/mcp-workspace" ]; then
    echo "ERROR: mcp-workspace not found in $MCP_CODER_VENV_PATH"
    echo "Please install it: pip install mcp-workspace"
    exit 1
fi
"$MCP_CODER_VENV_PATH/mcp-workspace" --version

# === Step 4: Set env vars and launch ===
export MCP_CODER_VENV_PATH
export MCP_CODER_VENV_DIR
export MCP_CODER_PROJECT_DIR="$PWD"
export DISABLE_AUTOUPDATER=1
# DISABLE_AUTOUPDATER also stops plugin updates; this turns them back on, so mode-gate updates with each push.
export FORCE_AUTOUPDATE_PLUGINS=1
export MCP_TIMEOUT=30000
export PATH="$MCP_CODER_VENV_PATH:$PATH"

# === Step 5: Project setup check, as in mcp-coder (skipped when mcp-coder isn't installed) ===
if [ -x "$MCP_CODER_VENV_PATH/mcp-coder" ]; then
    if ! "$MCP_CODER_VENV_PATH/mcp-coder" setup --check --project-dir "$PWD"; then
        echo
        read -r -p "Press Enter to start Claude anyway " _ || true
    fi
fi

# === Step 6: Platform-specific MCP config override ===
# .mcp.json is Windows-only (uses .exe, backslashes, ${USERPROFILE}, \Lib\).
MCP_CONFIG_OVERRIDE=""
case "$(uname)" in
    Darwin)
        if [ -f "$PWD/.mcp.macos.json" ]; then
            MCP_CONFIG_OVERRIDE="$PWD/.mcp.macos.json"
        fi
        ;;
    Linux)
        if [ -f "$PWD/.mcp.linux.json" ]; then
            MCP_CONFIG_OVERRIDE="$PWD/.mcp.linux.json"
        fi
        ;;
esac

echo "Starting Claude Code with:"
echo "  Tool env:     $MCP_CODER_VENV_PATH"
echo "  Project dir:  $MCP_CODER_PROJECT_DIR"
echo "  Venv dir:     $MCP_CODER_VENV_DIR"
if [ -n "$MCP_CONFIG_OVERRIDE" ]; then
    echo "  MCP config:   $MCP_CONFIG_OVERRIDE (platform override)"
else
    echo "  MCP config:   .mcp.json (default)"
fi

# Claude Code also checks .mcp.json when an override is used, and warns in /mcp
# if a variable named there is unset. USERPROFILE is normally set on Windows only.
export USERPROFILE="${USERPROFILE:-$HOME}"

if [ -n "$MCP_CONFIG_OVERRIDE" ]; then
    # --strict-mcp-config ignores user-level servers (`claude mcp add --scope user`),
    # so the user config that holds them is passed as a second file.
    MCP_CONFIGS=("$MCP_CONFIG_OVERRIDE")
    USER_CONFIG="${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json"
    if grep -q '"mcpServers"' "$USER_CONFIG" 2>/dev/null; then
        MCP_CONFIGS+=("$USER_CONFIG")
    fi
    exec "$CLAUDE_BIN" --mcp-config "${MCP_CONFIGS[@]}" --strict-mcp-config "$@"
else
    exec "$CLAUDE_BIN" "$@"
fi
