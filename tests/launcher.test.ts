import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Each platform runs its own launcher: claude.bat on Windows, claude.sh elsewhere.
const isWindows = process.platform === "win32";

const PIN = (
  JSON.parse(readFileSync("package.json", "utf8")) as { devDependencies: Record<string, string> }
).devDependencies["@anthropic-ai/claude-code"];

/** A stand-in for the Claude Code binary that only prints a version. */
function fakeClaude(version: string): string {
  const dir = mkdtempSync(join(tmpdir(), "launcher-claude-"));
  const file = join(dir, isWindows ? "claude.cmd" : "claude");
  const body = isWindows
    ? `@echo ${version} (Claude Code)\r\n`
    : `#!/bin/sh\necho "${version} (Claude Code)"\n`;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fresh temp folder from mkdtempSync
  writeFileSync(file, body);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fresh temp folder from mkdtempSync
  chmodSync(file, 0o755);
  return file;
}

/** Runs the launcher up to its tool env check; an empty VIRTUAL_ENV stops it before Claude Code starts. */
function launcherOutput(binary: string): string {
  const env = {
    ...process.env,
    VIRTUAL_ENV: mkdtempSync(join(tmpdir(), "launcher-venv-")),
    CLAUDE_EXE: binary,
    CLAUDE_BIN: binary,
    TERM: "dumb",
  };
  // Constant paths with an explicit ".\": cmd.exe parses its argument as a shell command, and
  // NoDefaultCurrentDirectoryInExePath stops it from finding a bare "claude.bat".
  const result = isWindows
    ? spawnSync("cmd.exe", ["/d", "/c", ".\\claude.bat"], { env, encoding: "utf8" })
    : spawnSync("bash", ["./claude.sh"], { env, encoding: "utf8" });
  return result.stdout;
}

// Claude Code clears the screen as it starts, so the launcher holds the warning briefly.
const PAUSE = "Press a key to continue (continuing in 5 s).";

describe(`launcher version warning (${isWindows ? "claude.bat" : "claude.sh"})`, () => {
  it("warns, then pauses, when the binary differs from the pin", () => {
    const output = launcherOutput(fakeClaude("0.0.1"));
    const warning = `WARNING: Claude Code 0.0.1 differs from the version pinned in package.json (${String(PIN)}). Fix: claude install ${String(PIN)}`;
    expect(output).toContain(warning);
    expect(output.indexOf(PAUSE)).toBeGreaterThan(output.indexOf(warning));
  });

  it("stays quiet when the binary matches the pin", () => {
    const output = launcherOutput(fakeClaude(String(PIN)));
    // The tool env check comes after the warning, so the launcher ran past it.
    expect(output).toContain("mcp-workspace");
    expect(output).not.toContain("WARNING:");
    expect(output).not.toContain(PAUSE);
  });

  it("warns when the binary is missing", () => {
    const missing = join(tmpdir(), "launcher-no-such-dir", isWindows ? "claude.exe" : "claude");
    expect(launcherOutput(missing)).toContain("WARNING: Claude Code not found differs");
  });
});
