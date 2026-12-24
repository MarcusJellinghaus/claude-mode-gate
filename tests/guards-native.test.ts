import { describe, expect, it } from "vitest";
import { redirectHint, type PathHit } from "../plugin/hooks/guards";
import type { Call, GuardResult } from "../plugin/hooks/policy";
import { CTX, edit, hitOf, HOME, ws } from "./guards-fixtures";

const native = (call: Call): PathHit | undefined => hitOf(call, CTX, "native");

const PROJECT_FILE_ASK: GuardResult = {
  kind: "ask",
  message: ".mode-gate.json needs approval: it holds the repo's mode-gate profiles",
};

describe("checkPaths in native mode", () => {
  it.each([
    [".claude/settings.json", ".claude/settings*.json is protected"],
    [`${HOME}\\.config\\mode-gate\\config.json`, "the mod's config file is protected"],
    ["logs/tool-calls-2026-10-09-s1.jsonl", "<logDir>/** is protected"],
    ["logs/a/new.txt", "<logDir>/** is protected"],
  ])("denies the protected path %s", (path, start) => {
    const result = native(edit(path))?.result;
    expect(result?.kind).toBe("deny");
    expect(result?.message.startsWith(start)).toBe(true);
  });

  it.each(["package.json", "scripts/x", ".git/config", ".claude/CLAUDE.md", ".npmrc"])(
    "drops the risky-file ask for %s",
    (path) => {
      expect(hitOf(edit(path))?.result.kind).toBe("ask");
      expect(native(edit(path))).toBeUndefined();
    },
  );

  it("asks for .mode-gate.json", () => {
    expect(native(edit(".mode-gate.json"))).toStrictEqual({
      result: PROJECT_FILE_ASK,
      path: ".mode-gate.json",
    });
  });

  it("keeps the .mode-gate.json ask behind a risky source on move_file", () => {
    const call = ws("move_file", { source_path: "scripts/x", destination_path: ".mode-gate.json" });
    expect(native(call)).toStrictEqual({ result: PROJECT_FILE_ASK, path: ".mode-gate.json" });
    expect(hitOf(call)?.result.kind).toBe("ask");
  });

  it.each([
    ["\\\\?\\C:\\x", "an extended-length or device path"],
    ["C:x", "a drive-relative path"],
  ])("denies the cannot-verify spelling %j, where mod asks", (path, reason) => {
    const message = `cannot verify ${path}: ${reason}`;
    expect(native(edit(path))).toStrictEqual({ result: { kind: "deny", message }, path });
    expect(hitOf(edit(path))).toStrictEqual({ result: { kind: "ask", message }, path });
  });

  it("keeps the field ask for a missing path field", () => {
    const call: Call = { toolName: "mcp__other__edit_file", input: {} };
    expect(native(call)).toStrictEqual({
      path: "file_path",
      result: {
        kind: "ask",
        message: "mcp__other__edit_file has no string file_path: cannot check its path",
      },
    });
  });
});

describe("redirectHint by mode", () => {
  it("names the active profiles' ask rule in native mode", () => {
    expect(redirectHint("cat x", {}, "native")).toBe(
      "an active profile's ask rule holds this Bash command. use Read to read files",
    );
  });

  it("keeps the allow-rule reason in mod mode", () => {
    expect(redirectHint("cat x", {}, "mod")).toBe(redirectHint("cat x"));
    expect(redirectHint("cat x", {}, "mod")?.startsWith("Bash runs only the commands")).toBe(true);
  });
});
