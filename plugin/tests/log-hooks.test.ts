import { expect, test } from "claude-code/testing";
import { begin, harness, run } from "./harness";

// The logging hooks decide nothing: each returns what the hooks beneath gave. The kit copies an
// answer across a plugin's boundary, so the rows compare by value, not by identity.

const PROVIDER = { plugin: "engine", tier: "core" } as const;
const CALL = { tool_name: "Read", tool_input: { file_path: "x" } } as const;

// No tool.list row: a test's $ has no tool.list, and the kit refuses a test hook's own
// $.tool.list() (only a hooks module that calls it may). plugin:validate still checks the event.

test("tool.describe passes through the answer beneath", async ($, on) => {
  const marked = { description: "marked" };
  on("tool.describe", () => marked);
  const e = { tool: "Read", description: "reads", provider: PROVIDER };
  expect(await $.tool.describe(e)).toEqual(marked);
});

test("tool.offer for a list passes through the answer beneath", async ($, on) => {
  const marked = { isOffered: false };
  on("tool.offer", () => marked);
  const e = { tool: "Read", provider: PROVIDER, for: "list" } as const;
  expect(await $.tool.offer(e)).toEqual(marked);
});

test("skill.prompt passes through the answer beneath", async ($, on) => {
  const marked = { text: "marked" };
  on("skill.prompt", () => marked);
  expect(await $.skill.prompt({ skill: "commit", text: "commit it" })).toEqual(marked);
});

test("tool.judge passes through the answer beneath", async ($, on) => {
  const marked = { decision: "ask", reason: "marked" } as const;
  on("tool.judge", () => marked);
  const e = { tool: "Read", input: { file_path: "x" }, tool_use_id: "t1" };
  expect(await $.tool.judge(e)).toEqual(marked);
});

test("classic.PermissionRequest passes through the answer beneath", async ($, on) => {
  const marked = { decision: { behavior: "deny", message: "marked" } } as const;
  on("classic.PermissionRequest", () => marked);
  expect(await $.classic.PermissionRequest(CALL)).toEqual(marked);
});

test("classic.PermissionDenied passes through the answer beneath", async ($, on) => {
  const marked = { retry: true } as const;
  on("classic.PermissionDenied", () => marked);
  const e = { ...CALL, tool_use_id: "t1", reason: "no" };
  expect(await $.classic.PermissionDenied(e)).toEqual(marked);
});

test("classic.PostToolUse passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.PostToolUse", () => marked);
  const e = { ...CALL, tool_use_id: "t1", tool_response: "ok" };
  expect(await $.classic.PostToolUse(e)).toEqual(marked);
});

test("classic.PostToolUseFailure passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.PostToolUseFailure", () => marked);
  const e = { ...CALL, tool_use_id: "t1", error: "failed" };
  expect(await $.classic.PostToolUseFailure(e)).toEqual(marked);
});

test("classic.ConfigChange passes through the answer beneath", async ($, on) => {
  const marked = { block: "marked" };
  on("classic.ConfigChange", () => marked);
  expect(await $.classic.ConfigChange({ source: "user_settings" })).toEqual(marked);
});

test("classic.UserPromptSubmit passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.UserPromptSubmit", () => marked);
  expect(await $.classic.UserPromptSubmit({ prompt: "hi" })).toEqual(marked);
});

test("classic.SubagentStart passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.SubagentStart", () => marked);
  const e = { agent_id: "a1", agent_type: "Explore" };
  expect(await $.classic.SubagentStart(e)).toEqual(marked);
});

test("the catch-all command.run passes an unknown command through", async ($, on) => {
  const marked = { text: "marked" };
  on("command.run", () => marked);
  expect(await $.command.run(run("other"))).toEqual(marked);
});

test("the catch-all command.run does not hide a gate-* answer", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const status = await $.command.run(run("gate-status"));
  expect(status.text).toMatch(/^Base(line)?: .*\nActive profiles: /);
});

// A .catch on the catch-all would answer in place of this one.
test("the catch-all command.run leaves a failing gate-* command its own text", async ($, on) => {
  harness(on, { root: null });
  const status = await $.command.run(run("gate-status"));
  expect(status).toEqual({ text: "mode-gate: /gate-status failed, nothing changed." });
});
