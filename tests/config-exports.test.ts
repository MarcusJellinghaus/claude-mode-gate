import { describe, expect, it } from "vitest";
import {
  BUILTIN_PROFILE_NAMES,
  OVER_BROAD_ERROR,
  OVER_BROAD_WARNING,
  isBareMcpServer,
  isValidProfileName,
  parseRule,
  profileNameMessage,
  samePattern,
  validateConfig,
} from "../plugin/hooks/config";
import type { Rule } from "../plugin/hooks/policy";

function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

const messages = (input: unknown): string[] => validateConfig(input, "user").map((i) => i.message);

describe("samePattern", () => {
  const CASES: [string, string, boolean][] = [
    ["Bash(git push:*)", "Bash(git push *)", true],
    ["Bash(git push)", "Bash(git push *)", false],
    ["Read", "Read", true],
    ["Read", "Edit", false],
  ];
  it.each(CASES)("%s and %s -> %s", (a, b, expected) => {
    expect(samePattern(rule(a), rule(b))).toBe(expected);
  });
});

describe("isValidProfileName", () => {
  it("accepts git-write", () => {
    expect(isValidProfileName("git-write")).toBe(true);
  });
  it.each(["Git", "1x", "all", "baseline", "constructor"])("rejects %s", (name) => {
    expect(isValidProfileName(name)).toBe(false);
  });
});

describe("profileNameMessage", () => {
  it("equals the message validateConfig reports for the profile", () => {
    expect(messages({ profiles: { X: { description: "d" } } })).toEqual([profileNameMessage("X")]);
  });
});

describe("BUILTIN_PROFILE_NAMES", () => {
  it("lists the shipped profiles", () => {
    expect(BUILTIN_PROFILE_NAMES).toEqual(["git-write"]);
  });
});

describe("isBareMcpServer", () => {
  const CASES: [string, boolean][] = [
    ["mcp__s", true],
    ["mcp__s-x", true],
    ["mcp__s__t", false],
    ["Read", false],
  ];
  it.each(CASES)("%s -> %s", (tool, expected) => {
    expect(isBareMcpServer(tool)).toBe(expected);
  });
});

describe("over-broad messages", () => {
  it("OVER_BROAD_ERROR is the message for a whole-tool Bash allow", () => {
    expect(messages({ baseline: { allow: ["Bash"] } })).toEqual([OVER_BROAD_ERROR]);
  });
  it("OVER_BROAD_WARNING is the message for a bare MCP server allow", () => {
    expect(messages({ baseline: { allow: ["mcp__s"] } })).toEqual([OVER_BROAD_WARNING]);
  });
});
