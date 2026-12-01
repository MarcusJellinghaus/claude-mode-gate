import { describe, expect, it } from "vitest";
import {
  answerOf,
  callFromToolCall,
  callFromToolCheck,
  catchAction,
  effectiveCeiling,
} from "../plugin/hooks/gate";

const FAILED_DENY = "mode-gate: the gate failed, call denied";
const FAILED_ASK = "mode-gate: the gate failed, asking";

describe("normalisers", () => {
  it("give the same Call from tool.call and tool.check", () => {
    expect(callFromToolCall({ tool: "Bash", tool_use_id: "t1", command: "ls" })).toStrictEqual(
      callFromToolCheck({ tool: "Bash", input: { command: "ls" }, tool_use_id: "t1" }),
    );
    expect(callFromToolCall({ tool: "Bash", tool_use_id: "t1", command: "ls" })).toStrictEqual({
      toolName: "Bash",
      input: { command: "ls" },
      toolCallId: "t1",
    });
  });

  it("copy agentId only when present", () => {
    expect(callFromToolCall({ tool: "Bash", agentId: "a1", command: "ls" })).toStrictEqual({
      toolName: "Bash",
      input: { command: "ls" },
      agentId: "a1",
    });
    expect(callFromToolCheck({ tool: "Read", input: {}, agentId: "a1" })).toStrictEqual({
      toolName: "Read",
      input: {},
      agentId: "a1",
    });
    expect(callFromToolCheck({ tool: "Read", input: {} })).not.toHaveProperty("agentId");
    expect(callFromToolCall({ tool: "Read" })).not.toHaveProperty("agentId");
    expect(callFromToolCall({ tool: "Read" })).not.toHaveProperty("toolCallId");
  });

  it("strip the envelope keys from tool.call's input", () => {
    const call = callFromToolCall({
      tool: "Bash",
      tool_use_id: "t1",
      agentId: "a1",
      consent: { granted: true },
      requestMeta: { id: 1 },
      command: "ls",
      timeout: 5,
    });
    expect(call.input).toStrictEqual({ command: "ls", timeout: 5 });
  });

  it("pass tool.check's input through unchanged", () => {
    const input = { command: "ls", consent: "kept" };
    expect(callFromToolCheck({ tool: "Bash", input }).input).toBe(input);
    expect(callFromToolCheck({ tool: "Bash", input: null }).input).toBeNull();
  });
});

describe("effectiveCeiling", () => {
  it("prefers the question's ceiling when it is not undefined", () => {
    expect(effectiveCeiling("ask", "allow")).toBe("ask");
    expect(effectiveCeiling("allow", "deny")).toBe("allow");
    expect(effectiveCeiling("deny", undefined)).toBe("deny");
  });

  it("falls back to Claude Code's ceiling", () => {
    expect(effectiveCeiling(undefined, "ask")).toBe("ask");
    expect(effectiveCeiling(undefined, "allow")).toBe("allow");
    expect(effectiveCeiling(undefined, "deny")).toBe("deny");
  });

  it("gives undefined when neither side has one", () => {
    expect(effectiveCeiling(undefined, undefined)).toBeUndefined();
  });

  it.each([
    [null, "allow"],
    ["weird", "allow"],
    [undefined, null],
    [undefined, "weird"],
    [1, undefined],
  ])("turns a malformed ceiling (%j, %j) into deny", (question, claude) => {
    expect(effectiveCeiling(question, claude)).toBe("deny");
  });
});

describe("answerOf", () => {
  it("maps verdict and message, never a rule", () => {
    const answer = answerOf({
      verdict: "deny",
      source: "rule",
      rule: "Bash(rm *)",
      profile: "p",
      message: "mode-gate: denied",
    });
    expect(answer).toStrictEqual({ decision: "deny", reason: "mode-gate: denied" });
    expect(answer).not.toHaveProperty("rule");
  });

  it("gives the fallback reason when there is no message", () => {
    expect(answerOf({ verdict: "ask", source: "bash-downgrade" })).toStrictEqual({
      decision: "ask",
      reason: "mode-gate: the gate decided this call",
    });
  });
});

describe("catchAction", () => {
  it("lets a tool.call through that already called next", () => {
    expect(catchAction("call", true, false)).toBe("next");
    expect(catchAction("call", true, true)).toBe("next");
  });

  it("denies a tool.call that has not called next", () => {
    expect(catchAction("call", false, true)).toStrictEqual({ deny: FAILED_DENY });
    expect(catchAction("call", false, false)).toStrictEqual({ deny: FAILED_DENY });
  });

  it("denies a tool.check without an approver", () => {
    expect(catchAction("check", false, false)).toStrictEqual({
      decision: "deny",
      reason: FAILED_DENY,
    });
    expect(catchAction("check", true, false)).toStrictEqual({
      decision: "deny",
      reason: FAILED_DENY,
    });
  });

  it("asks on a tool.check with an approver", () => {
    expect(catchAction("check", false, true)).toStrictEqual({
      decision: "ask",
      reason: FAILED_ASK,
    });
  });
});
