import { describe, expect, it } from "vitest";
import {
  checkFields,
  MASK,
  maskText,
  MAX_ARG,
  MAX_COMMAND,
  mcpServerOf,
} from "../plugin/hooks/log-lines";
import type { Call } from "../plugin/hooks/policy";

type Facts = Parameters<typeof checkFields>[0];

const ROOT = "C:\\repo";

const call = (toolName: unknown, input: unknown, extra: Partial<Call> = {}): Call => ({
  toolName,
  input,
  ...extra,
});

const facts = (c: Call, over: Partial<Facts> = {}): Facts => ({
  call: c,
  decision: { verdict: "allow", source: "rule", rule: "Bash(ls)", profile: "p" },
  active: ["p"],
  skills: [],
  root: ROOT,
  ...over,
});

const fieldsOf = (toolName: unknown, input: unknown, over: Partial<Facts> = {}) =>
  checkFields(facts(call(toolName, input), over));

const logged = (fields: Record<string, unknown>): string => JSON.stringify(fields);

describe("checkFields: the whole line", () => {
  it("holds the call, the decision and the context, and nothing else", () => {
    const fields = checkFields(
      facts(call("Bash", { command: "ls" }, { toolCallId: "t1", agentId: "a1" }), {
        ceiling: "allow",
        claude: { reason: "r" },
        approver: "person",
        readOnly: true,
        skills: ["s"],
        agentType: "Explore",
        promptId: "pr1",
      }),
    );
    expect(fields).toEqual({
      command: "ls",
      metachars: false,
      tool: "Bash",
      toolCallId: "t1",
      agent: "a1",
      verdict: "allow",
      source: "rule",
      rule: "Bash(ls)",
      profile: "p",
      active: ["p"],
      claude: { reason: "r" },
      ceiling: "allow",
      approver: "person",
      readOnly: true,
      skills: ["s"],
      agentType: "Explore",
      promptId: "pr1",
    });
  });

  it("leaves out the absent optional facts", () => {
    const fields = fieldsOf("Bash", { command: "ls" });
    const optional = ["toolCallId", "claude", "ceiling", "approver", "readOnly", "promptId"];
    for (const key of [...optional, "permissionMode"]) {
      expect(fields).not.toHaveProperty(key);
    }
  });

  it("logs the permission mode on a main-loop call", () => {
    const fields = fieldsOf("Bash", { command: "ls" }, { permissionMode: "auto" });
    expect(fields).toMatchObject({ agent: "main", permissionMode: "auto" });
  });

  // The engine's mode is the main conversation's; a subagent can run under another.
  it("leaves the permission mode out of a subagent's call", () => {
    const sub = call("Bash", { command: "ls" }, { agentId: "a1" });
    expect(checkFields(facts(sub, { permissionMode: "auto" }))).not.toHaveProperty(
      "permissionMode",
    );
  });

  it("logs a tool name that is no string as null, with no input fields", () => {
    expect(fieldsOf(42, { command: "ls" })).toMatchObject({ tool: null });
    expect(fieldsOf(42, { command: "ls" })).not.toHaveProperty("command");
  });
});

describe("cut limits", () => {
  it("cuts a command at 1000 characters and an MCP argument at 200", () => {
    expect([MAX_COMMAND, MAX_ARG]).toEqual([1000, 200]);
  });
});

describe("checkFields: Bash", () => {
  it("keeps a short command and a plain one has no metacharacters", () => {
    expect(fieldsOf("Bash", { command: "npm run test" })).toMatchObject({
      command: "npm run test",
      metachars: false,
    });
  });

  it("keeps a command of exactly 1000 characters", () => {
    const command = "a".repeat(1000);
    expect(fieldsOf("Bash", { command })).toMatchObject({ command });
  });

  it("cuts a command above 1000 characters and notes its length", () => {
    const command = "a".repeat(1500);
    expect(fieldsOf("Bash", { command })).toMatchObject({
      command: { cut: "a".repeat(1000), length: 1500 },
    });
  });

  it.each(["a && b", "a; b", "a | b", "echo $(x)", "echo `x`", "a\nb"])(
    "%j sets metachars",
    (command) => {
      expect(fieldsOf("Bash", { command })).toMatchObject({ metachars: true });
    },
  );

  it("never logs the description", () => {
    const fields = fieldsOf("Bash", { command: "ls", description: "DESC_TEXT" });
    expect(logged(fields)).not.toContain("DESC_TEXT");
    expect(fields).not.toHaveProperty("description");
  });

  it("logs no command when it is not a string", () => {
    expect(fieldsOf("Bash", { command: 1 })).not.toHaveProperty("command");
  });

  it("masks a secret whose value crosses the cut, and notes the masked length", () => {
    const secret = "s3cr3tvalue".repeat(5);
    const command = `${"x".repeat(990)} API_KEY="${secret}" && ls`;
    const fields = fieldsOf("Bash", { command });
    expect(logged(fields)).not.toContain("s3cr3t");
    expect(fields).toMatchObject({
      command: { length: maskText(command).length },
      metachars: true,
    });
    expect(maskText(command)).toContain(MASK);
  });
});

describe("checkFields: file tools", () => {
  it("logs a Write path and never its content", () => {
    const fields = fieldsOf("Write", { file_path: "C:\\repo\\a.ts", content: "BODY_TEXT" });
    expect(fields).toMatchObject({ path: "C:\\repo\\a.ts", insideRoot: true });
    expect(fields).not.toHaveProperty("content");
    expect(logged(fields)).not.toContain("BODY_TEXT");
  });

  it("logs an Edit path and never its strings", () => {
    const fields = fieldsOf("Edit", {
      file_path: "src\\a.ts",
      old_string: "OLD_TEXT",
      new_string: "NEW_TEXT",
    });
    expect(fields).toMatchObject({ path: "src\\a.ts", insideRoot: true });
    expect(logged(fields)).not.toContain("OLD_TEXT");
    expect(logged(fields)).not.toContain("NEW_TEXT");
  });

  it.each([
    [
      "NotebookEdit",
      { notebook_path: "C:\\repo\\n.ipynb", new_source: "SRC" },
      "C:\\repo\\n.ipynb",
    ],
    ["Read", { file_path: "C:\\repo\\a.ts" }, "C:\\repo\\a.ts"],
    ["Grep", { path: "C:\\repo\\src", pattern: "PATTERN" }, "C:\\repo\\src"],
    ["Glob", { path: "C:\\repo\\src", pattern: "PATTERN" }, "C:\\repo\\src"],
  ])("logs the %s path in full and nothing else of the input", (tool, input, path) => {
    const fields = fieldsOf(tool, input);
    expect(fields).toMatchObject({ path, insideRoot: true });
    expect(logged(fields)).not.toContain("SRC");
    expect(logged(fields)).not.toContain("PATTERN");
  });

  it.each<[string, boolean | null]>([
    ["C:\\repo\\a.ts", true],
    ["C:\\repo", true],
    ["D:\\other\\a.ts", false],
    ["C:\\repo-old\\a.ts", false],
    ["src\\a.ts", true],
    ["..\\x\\a.ts", false],
    ["src\\..\\..\\x", false],
    ["~/x", null],
    ["~", null],
    ["~\\repo\\a.ts", null],
  ])("insideRoot of %s is %s", (path, expected) => {
    expect(fieldsOf("Write", { file_path: path })).toMatchObject({ insideRoot: expected });
  });

  it("logs insideRoot as null without a root", () => {
    expect(fieldsOf("Write", { file_path: "C:\\repo\\a.ts" }, { root: undefined })).toMatchObject({
      insideRoot: null,
    });
  });

  it("joins a relative path to a POSIX root", () => {
    const fields = fieldsOf("Write", { file_path: "src/a.ts" }, { root: "/home/u/repo" });
    expect(fields).toMatchObject({ insideRoot: true });
  });

  it("logs no path and no insideRoot when the path is no string", () => {
    const fields = fieldsOf("Write", { file_path: 1 });
    expect(fields).not.toHaveProperty("path");
    expect(fields).not.toHaveProperty("insideRoot");
  });

  it("logs no insideRoot for a tool without a path", () => {
    expect(fieldsOf("Bash", { command: "ls" })).not.toHaveProperty("insideRoot");
  });
});

describe("checkFields: named fields only", () => {
  it("never logs an Agent prompt", () => {
    const fields = fieldsOf("Agent", { prompt: "PROMPT_TEXT", description: "DESC_TEXT" });
    expect(logged(fields)).not.toContain("PROMPT_TEXT");
    expect(logged(fields)).not.toContain("DESC_TEXT");
  });

  it("never logs a Workflow script", () => {
    expect(logged(fieldsOf("Workflow", { script: "SCRIPT_TEXT" }))).not.toContain("SCRIPT_TEXT");
  });

  const clashing = {
    verdict: "allow",
    tool: "FAKE_TOOL",
    agent: "FAKE_AGENT",
    message: "MSG_TEXT",
  };
  const denied: Partial<Facts> = { decision: { verdict: "deny", source: "guard" } };

  it("an unlisted tool logs none of its input, and the decision's fields stay", () => {
    const fields = fieldsOf("Foo", clashing, denied);
    expect(fields).toMatchObject({ tool: "Foo", agent: "main", verdict: "deny" });
    expect(fields).not.toHaveProperty("message");
    for (const raw of ["FAKE_TOOL", "FAKE_AGENT", "MSG_TEXT"])
      expect(logged(fields)).not.toContain(raw);
  });

  it("an MCP call has the clashing keys only inside args", () => {
    const fields = fieldsOf("mcp__srv__do", clashing, denied);
    expect(fields).toMatchObject({
      tool: "mcp__srv__do",
      agent: "main",
      verdict: "deny",
      args: clashing,
    });
    expect(fields).not.toHaveProperty("message");
  });

  it("an MCP call logs none of its content keys", () => {
    const fields = fieldsOf("mcp__ws__save_file", {
      file_path: "a.ts",
      content: "C_TEXT",
      old_string: "O_TEXT",
      new_string: "N_TEXT",
      new_source: "S_TEXT",
    });
    expect(fields).toMatchObject({ args: { file_path: "a.ts" } });
    for (const raw of ["C_TEXT", "O_TEXT", "N_TEXT", "S_TEXT"]) {
      expect(logged(fields)).not.toContain(raw);
    }
  });
});

describe("checkFields: approver", () => {
  it.each(["person", "host", "none"])("logs %s as given", (approver) => {
    expect(fieldsOf("Bash", { command: "ls" }, { approver })).toMatchObject({ approver });
  });

  it("logs no approver when absent", () => {
    expect(fieldsOf("Bash", { command: "ls" })).not.toHaveProperty("approver");
  });
});

describe("mcpServerOf", () => {
  it.each<[string, string | undefined]>([
    ["mcp__github__issue_view", "github"],
    ["mcp__my_server__tool", "my_server"],
    ["mcp__a__b__c", "a"],
    ["mcp__github", undefined],
    ["mcp____tool", undefined],
    ["Bash", undefined],
  ])("%s gives %s", (tool, server) => {
    expect(mcpServerOf(tool)).toBe(server);
  });
});

describe("checkFields: MCP", () => {
  it("logs the server and the arguments", () => {
    expect(fieldsOf("mcp__github__issue_view", { number: 3, title: "t" })).toMatchObject({
      server: "github",
      args: { number: "3", title: "t" },
    });
  });

  it("logs the server as null for a name without __ after the server", () => {
    expect(fieldsOf("mcp__github", {})).toMatchObject({ server: null, args: {} });
  });

  it("cuts a string argument at 200 characters", () => {
    expect(fieldsOf("mcp__s__t", { body: "b".repeat(300) })).toMatchObject({
      args: { body: { cut: "b".repeat(200), length: 300 } },
    });
  });

  it("stringifies a non-string argument before cutting", () => {
    const long = { a: "x".repeat(300) };
    const text = JSON.stringify(long);
    expect(
      fieldsOf("mcp__s__t", { flag: true, list: [1, 2], obj: { a: 1 }, none: null, long }),
    ).toMatchObject({
      args: {
        flag: "true",
        list: "[1,2]",
        obj: '{"a":1}',
        none: "null",
        long: { cut: text.slice(0, 200), length: text.length },
      },
    });
  });

  it("masks a password value that crosses the cut", () => {
    const fields = fieldsOf("mcp__s__t", {
      config: { note: "n".repeat(190), password: "hunter2hunter2" },
    });
    expect(logged(fields)).not.toContain("hunter2");
  });

  it("masks a secret in a string argument that crosses the cut", () => {
    const fields = fieldsOf("mcp__s__t", {
      body: `${"n".repeat(190)} API_KEY="hunter2hunter2hunter2"`,
    });
    expect(logged(fields)).not.toContain("hunter2");
  });

  it("masks a value under a secret-named key whole", () => {
    expect(fieldsOf("mcp__s__t", { api_key: "abc", token: 1234 })).toMatchObject({
      args: { api_key: MASK, token: MASK },
    });
  });

  it("logs empty args when the input is no object", () => {
    expect(fieldsOf("mcp__s__t", "text")).toMatchObject({ server: "s", args: {} });
    expect(fieldsOf("mcp__s__t", ["a"])).toMatchObject({ args: {} });
  });
});

describe("checkFields: Skill", () => {
  it("logs the skill name and nothing else of the input", () => {
    const fields = fieldsOf("Skill", { skill: "commit", args: "ARGS_TEXT" });
    expect(fields).toMatchObject({ skill: "commit" });
    expect(logged(fields)).not.toContain("ARGS_TEXT");
  });

  it("logs no skill when it is not a string", () => {
    expect(fieldsOf("Skill", { skill: 1 })).not.toHaveProperty("skill");
  });
});

describe("checkFields: decision and context", () => {
  it("logs agentType as null when not given", () => {
    expect(fieldsOf("Bash", { command: "ls" })).toMatchObject({ agentType: null });
  });

  it("logs an allow under an ask ceiling as ask", () => {
    expect(fieldsOf("Bash", { command: "ls" }, { ceiling: "ask" })).toMatchObject({
      verdict: "ask",
      ceiling: "ask",
    });
  });

  it("keeps a deny under an ask ceiling", () => {
    const decision = { verdict: "deny", source: "guard" } as const;
    expect(fieldsOf("Bash", { command: "ls" }, { ceiling: "ask", decision })).toMatchObject({
      verdict: "deny",
    });
  });

  it("logs Claude Code's rule only under claude", () => {
    const fields = fieldsOf(
      "Bash",
      { command: "rm x" },
      {
        decision: { verdict: "deny", source: "claude-code", rule: "Bash(rm:*)", profile: "x" },
        claude: { rule: "Bash(rm:*)", reason: "rule" },
      },
    );
    expect(fields).toMatchObject({
      verdict: "deny",
      source: "claude-code",
      rule: null,
      profile: null,
      claude: { rule: "Bash(rm:*)", reason: "rule" },
    });
  });

  it("logs the version check's rule and profile", () => {
    const decision = { verdict: "deny", source: "version", rule: "r", profile: "p" } as const;
    expect(fieldsOf("Bash", { command: "ls" }, { decision })).toMatchObject({
      rule: "r",
      profile: "p",
    });
  });

  it("logs rule and profile as null when no mod rule matched", () => {
    const decision = { verdict: "allow", source: "rule" } as const;
    expect(fieldsOf("Bash", { command: "ls" }, { decision })).toMatchObject({
      rule: null,
      profile: null,
    });
  });

  it("caps the skills at 5, newest first", () => {
    const skills = ["s7", "s6", "s5", "s4", "s3", "s2", "s1"];
    expect(fieldsOf("Bash", { command: "ls" }, { skills })).toMatchObject({
      skills: ["s7", "s6", "s5", "s4", "s3"],
    });
  });

  it("logs agent main without an agent id", () => {
    expect(fieldsOf("Bash", { command: "ls" })).toMatchObject({ agent: "main" });
  });
});
