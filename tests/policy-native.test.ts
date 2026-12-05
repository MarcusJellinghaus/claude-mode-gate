import { describe, expect, it } from "vitest";
import { decide } from "../plugin/hooks/policy";
import { MALFORMED_INPUTS, call, whole } from "./fixtures/policy/builders";
import {
  NATIVE_CHAIN_ROWS,
  NATIVE_TABLE,
  RULE_ASK_IN_MOD,
  nativeInput,
} from "./fixtures/policy/native";

describe("decide in native mode", () => {
  it.each(NATIVE_TABLE)("$name", ({ input: row, expected }) => {
    expect(decide(row)).toStrictEqual(expected);
  });

  it.each(NATIVE_TABLE)("$name: decides the same with withChain", ({ input: row, expected }) => {
    const { chain, ...decision } = decide({ ...row, withChain: true });
    expect(chain).toBeInstanceOf(Array);
    expect(decision).toStrictEqual(expected);
  });

  it.each(NATIVE_CHAIN_ROWS)("chain: $name", ({ input: row, chain }) => {
    expect(decide({ ...row, withChain: true }).chain).toStrictEqual(chain);
  });
});

describe("decide in mod mode", () => {
  it(RULE_ASK_IN_MOD.name, () => {
    expect(decide(RULE_ASK_IN_MOD.input)).toStrictEqual(RULE_ASK_IN_MOD.expected);
  });
});

describe("decide in native mode never allows malformed input", () => {
  const CLAUDE = [{ decision: "allow" }, { decision: "ask" }, { decision: "maybe" }, {}];
  const ALLOW_ALL = { allow: [whole("Bash"), whole("Read")] };

  it.each(MALFORMED_INPUTS)("Bash input %s", (_label, toolInput) => {
    for (const claude of CLAUDE) {
      const row = nativeInput(call("Bash", toolInput), ALLOW_ALL, claude);
      expect(decide(row).verdict).not.toBe("allow");
    }
  });

  it.each([42, ""])("tool name %o", (toolName) => {
    expect(decide(nativeInput(call(toolName), ALLOW_ALL)).verdict).not.toBe("allow");
  });

  it.each(CLAUDE.slice(2))("unknown Claude Code decision %o", (claude) => {
    expect(decide(nativeInput(call("Read"), ALLOW_ALL, claude)).verdict).not.toBe("allow");
  });
});
