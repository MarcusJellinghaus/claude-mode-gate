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

const FLOOR = (
  JSON.parse(readFileSync("plugin/.claude-plugin/plugin.json", "utf8")) as {
    engines: Record<string, string>;
  }
).engines["claude-code"]?.slice(2);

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
  it("warns, then pauses, below the floor", () => {
    const output = launcherOutput(fakeClaude("0.0.1"));
    const warning = `WARNING: Claude Code 0.0.1 is not supported: mode-gate needs ${String(FLOOR)} or newer. Fix: claude install ${String(PIN)}`;
    expect(output).toContain(warning);
    expect(output.indexOf(PAUSE)).toBeGreaterThan(output.indexOf(warning));
  });

  it.each([
    ["the floor", String(FLOOR)],
    ["the pin", String(PIN)],
  ])("stays quiet at %s", (_name, version) => {
    const output = launcherOutput(fakeClaude(version));
    // The tool env check comes after the warning, so the launcher ran past it.
    expect(output).toContain("mcp-workspace");
    expect(output).not.toContain("WARNING:");
    expect(output).not.toContain("Note:");
    expect(output).not.toContain(PAUSE);
  });

  it("notes a version newer than the pin without pausing", () => {
    const output = launcherOutput(fakeClaude("999.0.0"));
    expect(output).toContain(`Note: Claude Code 999.0.0 is newer than ${String(PIN)}`);
    expect(output).toContain("mcp-workspace");
    expect(output).not.toContain(PAUSE);
  });

  it("warns, then pauses, when the binary is missing", () => {
    const missing = join(tmpdir(), "launcher-no-such-dir", isWindows ? "claude.exe" : "claude");
    const output = launcherOutput(missing);
    expect(output).toContain("WARNING: Claude Code not found.");
    expect(output).toContain(PAUSE);
  });
});
