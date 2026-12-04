import { describe, expect, it } from "vitest";
import { parseExplainArgs } from "../plugin/hooks/explain";

describe("parseExplainArgs", () => {
  it.each<[string, string, string]>([
    ["keeps inner spacing", "Bash git  status", "git  status"],
    ["removes only the one separating space", "Bash   x  ", "  x  "],
    ["takes Bash alone as an empty command", "Bash", ""],
    [
      "keeps a chained command verbatim",
      "Bash gh issue edit 1 && rm -rf .",
      "gh issue edit 1 && rm -rf .",
    ],
  ])("Bash: %s", (_name, args, command) => {
    expect(parseExplainArgs(args)).toEqual({ call: { toolName: "Bash", input: { command } } });
  });

  it("sets the agent id from --agent", () => {
    expect(parseExplainArgs("--agent a1 Bash git status")).toEqual({
      call: { toolName: "Bash", input: { command: "git status" }, agentId: "a1" },
    });
  });

  it("parses a JSON object as the input of any other tool", () => {
    expect(
      parseExplainArgs('mcp__mcp-workspace__edit_file {"file_path": ".claude/settings.json"}'),
    ).toEqual({
      call: {
        toolName: "mcp__mcp-workspace__edit_file",
        input: { file_path: ".claude/settings.json" },
      },
    });
  });

  it("sets the agent id for a JSON tool", () => {
    expect(parseExplainArgs('--agent a1 Edit {"file_path": "src/x.ts"}')).toEqual({
      call: { toolName: "Edit", input: { file_path: "src/x.ts" }, agentId: "a1" },
    });
  });

  it("has no agentId key without --agent", () => {
    const parsed = parseExplainArgs("Bash git status");
    expect("call" in parsed && "agentId" in parsed.call).toBe(false);
  });

  it.each([
    "",
    "--agent",
    "--agent ",
    "--agent a1",
    "--agent a1 ",
    "Edit",
    "Edit {bad",
    "Edit []",
    "Edit null",
    "Edit 5",
    'Edit "s"',
  ])("returns the usage text for %j", (args) => {
    const parsed = parseExplainArgs(args);
    expect(parsed).toEqual({ usage: expect.stringMatching(/^Usage: \/gate-explain /) as string });
  });
});
