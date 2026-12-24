import type { On } from "claude-code";
import { expect, test } from "claude-code/testing";
import type { Engine } from "claude-code/testing";
import { LOG, begin, harness, hold, linesOf, run } from "./harness";

// The event lines: each logging hook queues its line after next(e) and returns next(e)'s answer.
// The kit copies an answer across a plugin's boundary, so answers compare by value, and a test's
// own hooks are registered before its first $ call.
// No tool.list row: a test's $ has no tool.list, and the kit refuses a test hook's own
// $.tool.list(), so neither the engine's raise nor another plugin's can be made here.

const PROVIDER = { plugin: "engine", tier: "core" } as const;
const CALL = { tool_name: "Read", tool_input: { file_path: "x" } } as const;
const TIME_0 = "1970-01-01T00:00:00.000Z";
const SECRETS = ["SKILL-TEXT", "RESPONSE-TEXT", "ERROR-TEXT", "PROMPT-TEXT"];
const CONTEXT = { additionalContext: ["marked"] };
const ASKED = { decision: { behavior: "deny", message: "marked" } } as const;

interface Row {
  kind: string;
  answer: unknown;
  // Hooks the answer beneath the plugins.
  bottom: (on: On) => void;
  raise: ($: Engine) => Promise<unknown>;
  fields: Record<string, unknown>;
}

const rows: [string, Row][] = [
  [
    "tool.describe",
    {
      kind: "described",
      answer: { description: "marked", isDeferred: true },
      bottom: (on) => on("tool.describe", () => ({ description: "marked", isDeferred: true })),
      raise: ($) => $.tool.describe({ tool: "Read", description: "reads", provider: PROVIDER }),
      fields: { tool: "Read", provider: "engine", tier: "core", isDeferred: true },
    },
  ],
  [
    "tool.offer for an agent's list",
    {
      kind: "offered",
      answer: { isOffered: false },
      bottom: (on) => on("tool.offer", () => ({ isOffered: false })),
      raise: ($) =>
        $.tool.offer({
          tool: "Read",
          provider: PROVIDER,
          for: "list",
          agentId: "a1",
          subagentType: "Explore",
        }),
      fields: { tool: "Read", agent: "a1", agentType: "Explore", isOffered: false },
    },
  ],
  [
    "skill.prompt",
    {
      kind: "skill",
      answer: { text: "marked" },
      bottom: (on) => on("skill.prompt", () => ({ text: "marked" })),
      raise: ($) => $.skill.prompt({ skill: "commit", text: "SKILL-TEXT" }),
      fields: { skill: "commit" },
    },
  ],
  [
    "tool.judge",
    {
      kind: "judge",
      answer: { decision: "ask", reason: "marked" },
      bottom: (on) => on("tool.judge", () => ({ decision: "ask", reason: "marked" })),
      raise: ($) => $.tool.judge({ tool: "Read", input: { file_path: "x" }, tool_use_id: "t1" }),
      fields: { tool: "Read", toolCallId: "t1", agent: "main", decision: "ask", reason: "marked" },
    },
  ],
  [
    "classic.PermissionRequest",
    {
      kind: "prompted",
      answer: ASKED,
      bottom: (on) => on("classic.PermissionRequest", () => ASKED),
      raise: ($) => $.classic.PermissionRequest(CALL),
      fields: { tool: "Read", path: "x", agent: "main" },
    },
  ],
  [
    "classic.PermissionDenied",
    {
      kind: "denied",
      answer: { retry: true },
      bottom: (on) => on("classic.PermissionDenied", () => ({ retry: true })),
      raise: ($) => $.classic.PermissionDenied({ ...CALL, tool_use_id: "t1", reason: "no" }),
      fields: { tool: "Read", toolCallId: "t1", reason: "no", agent: "main" },
    },
  ],
  [
    "classic.PostToolUse",
    {
      kind: "done",
      answer: CONTEXT,
      bottom: (on) => on("classic.PostToolUse", () => CONTEXT),
      raise: ($) =>
        $.classic.PostToolUse({ ...CALL, tool_use_id: "t1", tool_response: "RESPONSE-TEXT" }),
      fields: { tool: "Read", toolCallId: "t1", ok: true },
    },
  ],
  [
    "classic.PostToolUseFailure",
    {
      kind: "done",
      answer: CONTEXT,
      bottom: (on) => on("classic.PostToolUseFailure", () => CONTEXT),
      raise: ($) =>
        $.classic.PostToolUseFailure({ ...CALL, tool_use_id: "t1", error: "ERROR-TEXT" }),
      fields: { tool: "Read", toolCallId: "t1", ok: false, interrupted: false },
    },
  ],
  [
    "classic.UserPromptSubmit",
    {
      kind: "prompt",
      answer: CONTEXT,
      bottom: (on) => on("classic.UserPromptSubmit", () => CONTEXT),
      raise: ($) => $.classic.UserPromptSubmit({ prompt: "PROMPT-TEXT" }),
      fields: { agent: "main" },
    },
  ],
  [
    "classic.SubagentStart",
    {
      kind: "agent",
      answer: CONTEXT,
      bottom: (on) => on("classic.SubagentStart", () => CONTEXT),
      raise: ($) => $.classic.SubagentStart({ agent_id: "a1", agent_type: "Explore" }),
      fields: { agent: "a1", agentType: "Explore" },
    },
  ],
  [
    "the catch-all command.run",
    {
      kind: "command",
      answer: { text: "marked" },
      bottom: (on) => on("command.run", () => ({ text: "marked" })),
      raise: ($) => $.command.run(run("other", "x y")),
      fields: { command: "other", args: "x y" },
    },
  ],
];

for (const [name, { kind, answer, bottom, raise, fields }] of rows)
  test(`${name} writes one ${kind} line and returns the answer beneath`, async ($, on) => {
    const h = harness(on);
    bottom(on);
    await $.session.start(begin());
    expect(await raise($)).toEqual(answer);
    await h.drained();
    const expected = { kind, time: TIME_0, session: "s1", ...fields };
    expect(linesOf(h, kind)).toEqual([expect.objectContaining(expected)]);
    for (const text of SECRETS) expect(h.file(LOG) ?? "").not.toContain(text);
  });

test("a done line holds neither the tool response nor the error text", async ($, on) => {
  const h = harness(on);
  on("classic.PostToolUse", () => CONTEXT);
  on("classic.PostToolUseFailure", () => CONTEXT);
  await $.session.start(begin());
  await $.classic.PostToolUse({ ...CALL, tool_use_id: "t1", tool_response: "RESPONSE-TEXT" });
  await $.classic.PostToolUseFailure({ ...CALL, tool_use_id: "t2", error: "ERROR-TEXT" });
  await h.drained();
  const done = linesOf(h, "done");
  expect(done).toHaveLength(2);
  for (const line of done) {
    expect(line).not.toHaveProperty("tool_response");
    expect(line).not.toHaveProperty("error");
  }
  expect(h.file(LOG)).not.toMatch(/RESPONSE-TEXT|ERROR-TEXT/);
});

test("a tool.offer for a call writes no offered line", async ($, on) => {
  const h = harness(on);
  on("tool.offer", () => ({ isOffered: true }));
  await $.session.start(begin());
  await $.tool.offer({ tool: "Read", provider: PROVIDER, for: "call" });
  await h.drained();
  expect(linesOf(h, "offered")).toEqual([]);
});

// An MCP argument without a value makes the input builder throw.
test("a builder that throws still returns the answer beneath", async ($, on) => {
  const h = harness(on);
  on("classic.PermissionRequest", () => ASKED);
  await $.session.start(begin());
  const e = { tool_name: "mcp__s__t", tool_input: { a: undefined } };
  expect(await $.classic.PermissionRequest(e)).toEqual(ASKED);
  await h.drained();
  expect(linesOf(h, "prompted")).toEqual([]);
});

// Skill history and agent types: read and written in the drain, in queue order.

const READ = { tool: "Read", input: { file_path: "x" }, approver: "person" } as const;
const BASH = { tool: "Bash", input: { command: "ls" }, approver: "person" } as const;
const SKILL = { tool: "Skill", input: { skill: "review" }, approver: "person" } as const;

const RAN = { tool_name: "Skill", tool_input: { skill: "review" }, tool_use_id: "t1" } as const;

test("a Skill call that ran goes into its loop's history, and another loop's stays apart", async ($, on) => {
  const h = harness(on);
  on("classic.PostToolUse", () => CONTEXT);
  await $.session.start(begin());
  await $.tool.check(SKILL);
  await $.classic.PostToolUse({ ...RAN, tool_response: "" });
  await h.drained();
  await $.tool.check(BASH);
  await $.tool.check({ ...BASH, agentId: "a1" });
  await h.drained();
  const [skill, main, agent] = linesOf(h, "check");
  expect(skill).toMatchObject({ tool: "Skill", skill: "review", skills: [] });
  expect(main).toMatchObject({ tool: "Bash", agent: "main", skills: ["review"] });
  expect(agent).toMatchObject({ tool: "Bash", agent: "a1", skills: [] });
});

test("a Skill call answered ask and then refused stays out of the history", async ($, on) => {
  const h = harness(on, { check: () => ({ decision: "ask" }) });
  on("classic.PermissionDenied", () => ({ retry: false }));
  await $.session.start(begin());
  await $.tool.check(SKILL);
  await $.classic.PermissionDenied({ ...RAN, reason: "no" });
  await $.tool.check(BASH);
  await h.drained();
  expect(linesOf(h, "check")).toEqual([
    expect.objectContaining({ tool: "Skill", verdict: "ask" }),
    expect.objectContaining({ tool: "Bash", skills: [] }),
  ]);
  expect(h.gate()?.skills).toBeUndefined();
});

// A typed /review expands its skill while the command runs; /compact is a built-in and expands none.
test("a typed /name that runs a skill goes into the main loop's history; a built-in or gate-* command does not", async ($, on) => {
  const h = harness(on);
  on("skill.prompt", () => ({ text: "marked" }));
  on("command.run", { command: "review" }, async () => {
    await $.skill.prompt({ skill: "review", text: "SKILL-TEXT" });
    return { text: "ran" };
  });
  on("command.run", () => ({ text: "ran" }));
  await $.session.start(begin());
  await $.command.run(run("review"));
  await $.command.run(run("compact"));
  await $.command.run(run("gate-status"));
  await $.tool.check(BASH);
  await h.drained();
  const commands = linesOf(h, "command").map((l) => l["command"]);
  expect(commands).toEqual(["review", "compact", "gate-status"]);
  expect(linesOf(h, "check")[0]).toMatchObject({ skills: ["review"] });
  expect(h.gate()?.skills).toEqual({ main: ["review"] });
});

test("the catch-all command.run logs a gate-* command and keeps its answer", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const status = await $.command.run(run("gate-status"));
  expect(status.text).toMatch(/^Base(line)?: .*\nActive profiles: /);
  await h.drained();
  expect(linesOf(h, "command")).toEqual([
    expect.objectContaining({ command: "gate-status", args: "" }),
  ]);
});

// The full agent.spawn input, as the engine raises it for a built-in agent.
const spawnOf = (toolUseId: string) =>
  ({
    tool_use_id: toolUseId,
    prompt: "",
    description: "d",
    subagentType: "general-purpose",
    provider: PROVIDER,
    parentModel: "m",
    background: false,
    fork: false,
  }) as const;

test("a check line names the type of an agent whose start was logged", async ($, on) => {
  const h = harness(on);
  on("classic.SubagentStart", () => CONTEXT);
  await $.session.start(begin());
  await $.classic.SubagentStart({ agent_id: "a7", agent_type: "Explore" });
  await $.agent.spawn(spawnOf("t7"));
  await h.drained();
  await $.tool.check({ ...READ, agentId: "a7" });
  await $.tool.check({ ...READ, agentId: "agent-t7" });
  await $.tool.check({ ...READ, agentId: "a8" });
  await $.tool.check(READ);
  await h.drained();
  const types = linesOf(h, "check").map((l) => l["agentType"]);
  expect(types).toEqual(["Explore", "general-purpose", null, null]);
  expect(linesOf(h, "agent")[1]).toMatchObject({
    agent: "agent-t7",
    agentType: "general-purpose",
    model: "m",
    background: false,
    fork: false,
  });
});

test("a denied spawn logs an agent line without an id and adds no type", async ($, on) => {
  const h = harness(on, { spawn: () => ({ deny: "no" }) });
  await $.session.start(begin());
  expect(await $.agent.spawn(spawnOf("t9"))).toEqual({ deny: "no" });
  await h.drained();
  await $.tool.check({ ...READ, agentId: "agent-t9" });
  await h.drained();
  const [agent] = linesOf(h, "agent");
  expect(agent).toMatchObject({ agentType: "general-purpose" });
  expect(agent).not.toHaveProperty("agent");
  expect(linesOf(h, "check")[0]).toMatchObject({ agentType: null });
});

test("an agent line and that agent's check line in one round: the check has the type", async ($, on) => {
  const held = hold();
  const h = harness(on, { write: () => held.wait().then(() => false) });
  on("classic.SubagentStart", () => CONTEXT);
  await $.session.start(begin());
  await $.tool.check(READ);
  await held.reached;
  await $.classic.SubagentStart({ agent_id: "a5", agent_type: "Plan" });
  await $.tool.check({ ...READ, agentId: "a5" });
  held.release();
  await h.drained();
  expect(linesOf(h, "check").map((l) => l["agentType"])).toEqual([null, "Plan"]);
});
