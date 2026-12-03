import { describe, expect, it } from "vitest";
import { guardTargets, type GuardTargets, type PathHit } from "../plugin/hooks/guards";
import { edit, ws } from "./guards-fixtures";

/** The ordinary ask for a field the guard cannot read. */
function fieldAsk(tool: string, field: string): PathHit {
  return {
    path: field,
    result: { kind: "ask", message: `${tool} has no string ${field}: cannot check its path` },
  };
}

const WS = "mcp__mcp-workspace__";

describe("guardTargets: covered tools", () => {
  it.each([
    ["Edit", { file_path: "C:\\x\\a.ts" }, ["C:\\x\\a.ts"]],
    ["Write", { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}edit_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}save_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}append_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}delete_this_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}delete_directory`, { dir_path: "src" }, ["src"]],
    [`${WS}move_file`, { source_path: "a.ts", destination_path: "b.ts" }, ["a.ts", "b.ts"]],
    [`${WS}github_issue_view`, { number: 1, body_file: ".scratch/b.md" }, [".scratch/b.md"]],
    ["mcp__plugin_x_mcp-workspace__edit_file", { file_path: "a.ts" }, ["a.ts"]],
    ["mcp__other__edit_file", { file_path: "a.ts" }, ["a.ts"]],
  ])("%s returns its path fields", (toolName, input, paths) => {
    const expected: GuardTargets = { paths, asks: [] };
    expect(guardTargets({ toolName, input })).toStrictEqual(expected);
  });

  it("builds the same call through the fixtures", () => {
    expect(guardTargets(edit("a.ts"))).toStrictEqual({ paths: ["a.ts"], asks: [] });
    expect(guardTargets(ws("save_file", { file_path: "b.ts" }))).toStrictEqual({
      paths: ["b.ts"],
      asks: [],
    });
  });
});

describe("guardTargets: tools it does not cover", () => {
  it.each([
    [`${WS}github_pr_view`, { number: 1 }],
    ["edit_file", { file_path: "a.ts" }],
    ["Read", { file_path: "a.ts" }],
    ["Bash", { command: "ls" }],
    [undefined, { file_path: "a.ts" }],
    [42, { file_path: "a.ts" }],
    [`${WS}github_issue_view`, { number: 1 }],
    [`${WS}github_issue_view`, { number: 1, body_file: null }],
  ])("%s with %j is not covered", (toolName, input) => {
    expect(guardTargets({ toolName, input })).toBeUndefined();
  });
});

describe("guardTargets: fields it cannot read", () => {
  it.each([
    ["missing", {}],
    ["undefined", { file_path: undefined }],
    ["a number", { file_path: 7 }],
    ["null", { file_path: null }],
  ])("Edit with a %s file_path gives one ordinary ask", (_label, input) => {
    expect(guardTargets({ toolName: "Edit", input })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("Edit", "file_path")],
    });
  });

  it("asks for an mcp__other__edit_file call without file_path", () => {
    expect(guardTargets({ toolName: "mcp__other__edit_file", input: {} })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("mcp__other__edit_file", "file_path")],
    });
  });

  it("asks for a github_issue_view body_file that is not a string", () => {
    expect(guardTargets(ws("github_issue_view", { body_file: 3 }))).toStrictEqual({
      paths: [],
      asks: [fieldAsk(`${WS}github_issue_view`, "body_file")],
    });
  });

  it.each([null, "a.ts", 3, ["a.ts"]])("asks once per field for a non-object input %j", (input) => {
    expect(guardTargets(ws("move_file", input))).toStrictEqual({
      paths: [],
      asks: [
        fieldAsk(`${WS}move_file`, "source_path"),
        fieldAsk(`${WS}move_file`, "destination_path"),
      ],
    });
  });

  it("keeps checking the other fields after one it cannot read", () => {
    const call = ws("move_file", { source_path: 1, destination_path: ".claude/settings.json" });
    expect(guardTargets(call)).toStrictEqual({
      paths: [".claude/settings.json"],
      asks: [fieldAsk(`${WS}move_file`, "source_path")],
    });
  });

  it("ignores an inherited field", () => {
    const input = Object.create({ file_path: "a.ts" }) as object;
    expect(guardTargets({ toolName: "Write", input })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("Write", "file_path")],
    });
  });
});
