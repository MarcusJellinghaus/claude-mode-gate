#!/usr/bin/env bash
# Reinstall this repository's dependencies (developer convenience).
# Adapted from mcp-coder's tools/reinstall_local.sh: drives
# `mcp-coder setup --refresh`, which runs the steps in mcp-coder.toml
# (npm ci, then npm run types:lay). This repo has no .venv, so there is
# nothing to activate afterwards.
#
# Usage: bash tools/reinstall_local.sh

set -u

REPO_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"

MC=""
if [ -n "${MCP_CODER_VENV_PATH:-}" ] && [ -x "$MCP_CODER_VENV_PATH/mcp-coder" ]; then
    MC="$MCP_CODER_VENV_PATH/mcp-coder"
else
    MC="$(command -v mcp-coder 2>/dev/null || true)"
fi

if [ -z "$MC" ]; then
    echo "[FAIL] No mcp-coder found."
    echo '       Install the tool env first (pip install "mcp-coder[python]") or set'
    echo "       MCP_CODER_VENV_PATH to its bin directory."
    exit 1
fi

if ! "$MC" setup --project-dir "$REPO_DIR" --refresh; then
    echo "[FAIL] mcp-coder setup failed"
    exit 1
fi
