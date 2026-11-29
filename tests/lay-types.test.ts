import { describe, expect, it, vi } from "vitest";
import { claudeEnv, laidVersionOf, layTypes, pinnedVersion } from "../scripts/lay-types.mjs";

describe("claudeEnv", () => {
  it("keeps the environment and adds a placeholder key so no model is called", () => {
    const env = claudeEnv({ PATH: "/bin" });
    expect(env["PATH"]).toBe("/bin");
    expect(env["ANTHROPIC_API_KEY"]).toMatch(/^sk-ant-placeholder/);
  });

  it("asks Claude Code to watch the plugin folder, which 2.1.323 and newer need to lay the types", () => {
    expect(claudeEnv({})["CLAUDE_CODE_PLUGIN_DIR_WATCH"]).toBe("1");
  });
});

describe("laidVersionOf", () => {
  it.each([
    ["an LF first line", "// Written by Claude Code 2.1.326.\n// more", "2.1.326"],
    ["a CRLF first line", "// Written by Claude Code 2.1.326.\r\n// more", "2.1.326"],
    ["no file", undefined, undefined],
    ["another first line", "// Something else.\n// Written by Claude Code 2.1.326.", undefined],
  ])("reads the version from %s", (_name, text, expected) => {
    expect(laidVersionOf(text)).toBe(expected);
  });
});

describe("pinnedVersion", () => {
  it("reads the Claude Code devDependency", () => {
    expect(pinnedVersion({ devDependencies: { "@anthropic-ai/claude-code": "2.1.326" } })).toBe(
      "2.1.326",
    );
  });

  it("returns undefined when Claude Code is not pinned", () => {
    expect(pinnedVersion({ devDependencies: { vitest: "1.0.0" } })).toBeUndefined();
    expect(pinnedVersion({})).toBeUndefined();
  });
});

describe("layTypes", () => {
  const pin = "2.1.326";

  /** Returns `before` until `run` is called, then `after`. */
  function laidSequence(before: string | undefined, after: string | undefined) {
    let laid = before;
    const run = vi.fn(() => {
      laid = after;
      return 1;
    });
    return { laidVersion: () => laid, run };
  }

  it("does nothing when the laid types match the pin", () => {
    const deps = laidSequence(pin, pin);
    expect(layTypes({ ...deps, pin })).toEqual({ ok: true, version: pin });
    expect(deps.run).not.toHaveBeenCalled();
  });

  it("lays the missing types, whatever the exit code", () => {
    const deps = laidSequence(undefined, pin);
    expect(layTypes({ ...deps, pin })).toEqual({ ok: true, version: pin });
    expect(deps.run).toHaveBeenCalledOnce();
  });

  it("lays again when the laid types come from another version", () => {
    const deps = laidSequence("2.1.292", pin);
    expect(layTypes({ ...deps, pin })).toEqual({ ok: true, version: pin });
    expect(deps.run).toHaveBeenCalledOnce();
  });

  it("lays again when forced, even if the types match the pin", () => {
    const deps = laidSequence(pin, pin);
    expect(layTypes({ ...deps, pin, force: true })).toEqual({ ok: true, version: pin });
    expect(deps.run).toHaveBeenCalledOnce();
  });

  it("fails with both versions when the run lays another version", () => {
    const deps = laidSequence("2.1.292", "2.1.292");
    const result = layTypes({ ...deps, pin, force: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("2.1.292");
    expect(result.message).toContain(pin);
    expect(result.message).toContain("run `npm ci`");
  });

  it("fails when the types are still missing after the run", () => {
    const deps = laidSequence(undefined, undefined);
    const result = layTypes({ ...deps, pin });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("run `npm ci`");
  });
});
