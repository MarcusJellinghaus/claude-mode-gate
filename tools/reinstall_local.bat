@echo off
REM Reinstall this repository's dependencies (developer convenience).
REM Adapted from mcp-coder's tools\reinstall_local.bat: drives
REM `mcp-coder setup --refresh`, which runs the steps in mcp-coder.toml
REM (npm ci, then npm run types:lay). This repo has no .venv, so there is
REM nothing to activate afterwards.

setlocal
for %%d in ("%~dp0..") do set "REPO=%%~fd"

set "MC="
if defined MCP_CODER_VENV_PATH if exist "%MCP_CODER_VENV_PATH%\mcp-coder.exe" set "MC=%MCP_CODER_VENV_PATH%\mcp-coder.exe"
if not defined MC for /f "delims=" %%i in ('where mcp-coder 2^>nul') do if not defined MC set "MC=%%i"
if not defined MC (
    echo [FAIL] No mcp-coder found.
    echo        Install the tool env first ^(pip install "mcp-coder[python]"^) or set
    echo        MCP_CODER_VENV_PATH to its Scripts directory.
    exit /b 1
)

"%MC%" setup --project-dir "%REPO%" --refresh
if errorlevel 1 (
    echo [FAIL] mcp-coder setup failed
    exit /b 1
)
endlocal
