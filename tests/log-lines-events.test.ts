import { describe, expect, it } from "vitest";
import {
  agentFields,
  checkFields,
  commandFields,
  deniedFields,
  describedFields,
  doneFields,
  judgeFields,
  MASK,
  maskDeep,
  offeredFields,
  promptedFields,
  promptFields,
  skillFields,
  toolsFields,
} from "../plugin/hooks/log-lines";

const ENGINE = { plugin: "engine", tier: "core" };
const MCP_PROVIDER = { plugin: "mcp:github", tier: "user" };

const logged = (fields: Record<string, unknown>): string => JSON.stringify(fields);

describe("toolsFields", () => {
  it.each([
    [[], { tools: [] }],
    [[{ name: "Bash", mcp: false }], { tools: [{ name: "Bash", mcp: false }] }],
    [
      [{ name: "mcp__github__get_issue", mcp: true }],
      { tools: [{ name: "mcp__github__get_issue", mcp: true, server: "github" }] },
    ],
    [[{ name: "odd", mcp: true }], { tools: [{ name: "odd", mcp: true }] }],
  ])("%j gives %j", (tools, expected) => {
    expect(toolsFields(tools)).toEqual(expected);
  });
});

describe("describedFields", () => {
  it.each([
    [
      "a built-in tool",
      { tool: "Bash", provider: ENGINE },
      false,
      { tool: "Bash", provider: "engine", tier: "core", isDeferred: false },
    ],
    [
      "the server from the provider",
      {
        tool: "mcp__x__get",
        provider: MCP_PROVIDER,
        mcpServer: { type: "http", origin: "https://api.example" },
      },
      true,
      {
        tool: "mcp__x__get",
        provider: "mcp:github",
        tier: "user",
        isDeferred: true,
        server: "github",
        transport: "http",
        origin: "https://api.example",
      },
    ],
    [
      "the server from the name when no provider names it",
      { tool: "mcp__github__get", mcpServer: { type: "stdio" } },
      true,
      { tool: "mcp__github__get", isDeferred: true, server: "github", transport: "stdio" },
    ],
  ])("%s", (_name, e, isDeferred, expected) => {
    expect(describedFields(e, isDeferred)).toEqual(expected);
  });

  it("never logs the description", () => {
    const e = { tool: "Bash", provider: ENGINE, description: "SECRET-DESCRIPTION" };
    expect(logged(describedFields(e, false))).not.toContain("SECRET-DESCRIPTION");
  });
});

describe("offeredFields", () => {
  it.each([
    [
      "the main loop",
      { tool: "Bash", provider: ENGINE },
      true,
      { tool: "Bash", provider: "engine", tier: "core", agent: "main", isOffered: true },
    ],
    [
      "a subagent's loop, server from the provider",
      { tool: "mcp__x__get", provider: MCP_PROVIDER, agentId: "a1", subagentType: "Explore" },
      false,
      {
        tool: "mcp__x__get",
        provider: "mcp:github",
        tier: "user",
        server: "github",
        agent: "a1",
        agentType: "Explore",
        isOffered: false,
      },
    ],
  ])("%s", (_name, e, isOffered, expected) => {
    expect(offeredFields(e, isOffered)).toEqual(expected);
  });
});

describe("promptFields", () => {
  it.each([
    [
      "all facts",
      { prompt_id: "p1", source: "user", permission_mode: "default", prompt: "hi" },
      { promptId: "p1", source: "user", permissionMode: "default", agent: "main" },
    ],
    ["absent facts left out", { prompt: "hi" }, { agent: "main" }],
    ["a subagent's prompt", { prompt: "hi", agent_id: "a1" }, { agent: "a1" }],
  ])("%s", (_name, e, expected) => {
    expect(promptFields(e)).toEqual(expected);
  });

  it("never logs the prompt text", () => {
    expect(logged(promptFields({ prompt: "PROMPT-TEXT", prompt_id: "p1" }))).not.toContain(
      "PROMPT-TEXT",
    );
  });
});

describe("skillFields", () => {
  it.each([
    [
      "all facts",
      {
        skill: "commit",
        text: "t",
        source: "plugin",
        pluginName: "tools",
        path: "/p/SKILL.md",
        frontmatter: { "allowed-tools": ["Bash(git:*)"] },
      },
      {
        skill: "commit",
        source: "plugin",
        plugin: "tools",
        path: "/p/SKILL.md",
        allowedTools: ["Bash(git:*)"],
      },
    ],
    [
      "absent facts left out",
      { skill: "s", text: "t", source: "built-in", frontmatter: {} },
      { skill: "s", source: "built-in" },
    ],
  ])("%s", (_name, e, expected) => {
    expect(skillFields(e)).toEqual(expected);
  });

  it("never logs the skill text or other frontmatter", () => {
    const e = {
      skill: "s",
      text: "SKILL-TEXT",
      source: "user",
      frontmatter: { description: "FRONT-TEXT" },
    };
    const line = logged(skillFields(e));
    expect(line).not.toContain("SKILL-TEXT");
    expect(line).not.toContain("FRONT-TEXT");
  });
});

describe("commandFields", () => {
  it("logs the command and its arguments", () => {
    expect(commandFields({ command: "gate-on", args: "strict" })).toEqual({
      command: "gate-on",
      args: "strict",
    });
  });
});

describe("agentFields", () => {
  it.each([
    [
      "all facts",
      {
        agentId: "a1",
        agentType: "Explore",
        permissionMode: "default",
        model: "haiku",
        background: false,
        fork: false,
        parentAgentId: "a0",
        profiles: ["read"],
      },
      {
        agent: "a1",
        agentType: "Explore",
        permissionMode: "default",
        model: "haiku",
        background: false,
        fork: false,
        parentAgentId: "a0",
        profiles: ["read"],
      },
    ],
    ["only the agent", { agentId: "a1" }, { agent: "a1" }],
    ["a denied spawn: no agent, never main", { agentType: "Explore" }, { agentType: "Explore" }],
  ])("%s", (_name, f, expected) => {
    expect(agentFields(f)).toEqual(expected);
  });
});

describe("judgeFields", () => {
  it.each([
    [
      "a classifier verdict in the main loop",
      ["Bash", "t1", undefined, { decision: "allow", reason: "safe" }] as const,
      { tool: "Bash", toolCallId: "t1", agent: "main", decision: "allow", reason: "safe" },
    ],
    [
      "a hook's verdict in a subagent",
      ["Bash", "t1", "a1", { decision: "deny", plugin: "p" }] as const,
      { tool: "Bash", toolCallId: "t1", agent: "a1", decision: "deny", plugin: "p" },
    ],
    [
      "no call id, an odd verdict",
      ["Bash", undefined, undefined, "odd"] as const,
      { tool: "Bash", agent: "main", decision: null },
    ],
  ])("%s", (_name, [tool, id, agent, verdict], expected) => {
    expect(judgeFields(tool, id, agent, verdict)).toEqual(expected);
  });
});

const SECRET_COMMAND = "curl -H 'Authorization: Bearer abc123' https://x";

describe("promptedFields", () => {
  it("logs the input facts, the context and the suggestions", () => {
    const suggestions = [{ type: "addRules", rules: [{ toolName: "Bash" }] }];
    expect(
      promptedFields({
        tool_name: "Bash",
        tool_input: { command: "ls" },
        permission_suggestions: suggestions,
        permission_mode: "default",
        prompt_id: "p1",
        agent_id: "a1",
        agent_type: "Explore",
      }),
    ).toEqual({
      command: "ls",
      metachars: false,
      tool: "Bash",
      agent: "a1",
      permissionMode: "default",
      promptId: "p1",
      agentType: "Explore",
      permissionSuggestions: suggestions,
    });
  });

  it("logs the classic MCP server as mcpServer, beside the input's server", () => {
    const fields = promptedFields({
      tool_name: "mcp__github__get",
      tool_input: { id: 1 },
      mcp_server: { name: "github", source: "user" },
    });
    expect(fields).toMatchObject({
      server: "github",
      args: { id: "1" },
      tool: "mcp__github__get",
      agent: "main",
      mcpServer: { name: "github", source: "user" },
    });
  });

  it("logs a Bash command as the check line does, a secret masked", () => {
    const input = { command: SECRET_COMMAND };
    const prompted = promptedFields({ tool_name: "Bash", tool_input: input });
    const check = checkFields({
      call: { toolName: "Bash", input },
      decision: { verdict: "ask", source: "claude-code" },
      active: [],
      skills: [],
      root: undefined,
    });
    expect(prompted["command"]).toEqual(check["command"]);
    expect(logged(maskDeep(prompted) as Record<string, unknown>)).not.toContain("abc123");
    expect(prompted["command"]).toContain(MASK);
  });

  it("logs an Agent call's tool name and never its prompt", () => {
    const fields = promptedFields({
      tool_name: "Agent",
      tool_input: { prompt: "AGENT-PROMPT", description: "d" },
    });
    expect(fields["tool"]).toBe("Agent");
    expect(logged(fields)).not.toContain("AGENT-PROMPT");
  });

  it("lets no input field overwrite the tool", () => {
    const fields = promptedFields({
      tool_name: "mcp__s__t",
      tool_input: { tool: "Bash", agent: "x" },
    });
    expect(fields["tool"]).toBe("mcp__s__t");
    expect(fields["agent"]).toBe("main");
  });
});

describe("deniedFields", () => {
  it.each([
    [
      "all facts",
      {
        tool_name: "Bash",
        tool_input: { command: "rm -rf /" },
        tool_use_id: "t1",
        reason: "auto mode said no",
        permission_mode: "auto",
        mcp_server: { name: "s", source: "user" },
      },
      {
        tool: "Bash",
        toolCallId: "t1",
        agent: "main",
        reason: "auto mode said no",
        permissionMode: "auto",
        mcpServer: { name: "s", source: "user" },
      },
    ],
    [
      "absent facts left out",
      { tool_name: "Read", tool_input: {}, tool_use_id: "t2", reason: "r", agent_id: "a1" },
      { tool: "Read", toolCallId: "t2", agent: "a1", reason: "r" },
    ],
  ])("%s", (_name, e, expected) => {
    expect(deniedFields(e)).toEqual(expected);
  });

  it("never logs the input", () => {
    const e = {
      tool_name: "Bash",
      tool_input: { command: "INPUT" },
      tool_use_id: "t",
      reason: "r",
    };
    expect(logged(deniedFields(e))).not.toContain("INPUT");
  });
});

describe("doneFields", () => {
  it.each([
    [
      "a success with all facts",
      {
        tool_name: "Bash",
        tool_input: {},
        tool_use_id: "t1",
        duration_ms: 12,
        permission_mode: "default",
        prompt_id: "p1",
        agent_type: "Explore",
        agent_id: "a1",
        mcp_server: { name: "s", source: "plugin" },
      },
      false,
      {
        tool: "Bash",
        toolCallId: "t1",
        agent: "a1",
        ok: true,
        durationMs: 12,
        permissionMode: "default",
        promptId: "p1",
        agentType: "Explore",
        mcpServer: { name: "s", source: "plugin" },
      },
    ],
    [
      "a failure, not interrupted",
      { tool_name: "Bash", tool_input: {}, tool_use_id: "t1" },
      true,
      { tool: "Bash", toolCallId: "t1", agent: "main", ok: false, interrupted: false },
    ],
    [
      "an interrupted failure",
      { tool_name: "Bash", tool_input: {}, tool_use_id: "t1", is_interrupt: true },
      true,
      { tool: "Bash", toolCallId: "t1", agent: "main", ok: false, interrupted: true },
    ],
  ])("%s", (_name, e, failed, expected) => {
    expect(doneFields(e, failed)).toEqual(expected);
  });

  it("never logs the tool response or the error text", () => {
    const success = {
      tool_name: "Bash",
      tool_input: { command: "INPUT" },
      tool_use_id: "t1",
      tool_response: { stdout: "TOOL-OUTPUT" },
    };
    const failure = {
      tool_name: "Bash",
      tool_input: {},
      tool_use_id: "t1",
      error: "ERROR-TEXT",
    };
    const lines = logged(doneFields(success, false)) + logged(doneFields(failure, true));
    expect(lines).not.toContain("TOOL-OUTPUT");
    expect(lines).not.toContain("ERROR-TEXT");
    expect(lines).not.toContain("INPUT");
  });
});
