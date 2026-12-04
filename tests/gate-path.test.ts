import { describe, expect, it, vi } from "vitest";
import { effectiveSet } from "../plugin/hooks/assignment";
import { parseRule } from "../plugin/hooks/config";
import {
  answerOf,
  callFromToolCall,
  callFromToolCheck,
  catchAction,
  effectiveCeiling,
  gateDecision,
} from "../plugin/hooks/gate";
import type { GateDeps, GateInput } from "../plugin/hooks/gate";
import type { Call, Decision, GuardResult, Profile, Rule, RuleSet } from "../plugin/hooks/policy";

const FAILED_DENY = "mode-gate: the gate failed, call denied";
const FAILED_ASK = "mode-gate: the gate failed, asking";
const CEILING_DENY = "mode-gate: the organisation's ceiling denies this call";
const SUBAGENT_TEXT = "mode-gate: a subagent may run only the Bash commands an allow rule holds";
const REPORT = "stop and report this step to your parent";

function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

function ruleSet(
  name: string,
  lists: { allow?: string[]; ask?: string[]; deny?: string[] } = {},
): RuleSet {
  const { allow = [], ask = [], deny = [] } = lists;
  return { name, allow: allow.map(rule), ask: ask.map(rule), deny: deny.map(rule) };
}

const profile = (
  name: string,
  lists: { allow?: string[]; ask?: string[]; deny?: string[] } = {},
): Profile => ({ ...ruleSet(name, lists), description: name, delegable: true });

const bash = (command: string, agentId?: string): Call => ({
  toolName: "Bash",
  input: { command },
  ...(agentId === undefined ? {} : { agentId }),
});

const read: Call = { toolName: "Read", input: { file_path: "/a" } };

const commitSet = ruleSet("git-write", { allow: ["Bash(git commit *)"] });

interface Overrides extends Partial<Omit<GateInput, "deps">> {
  sets?: RuleSet[];
  guards?: GuardResult[];
  deps?: Partial<GateDeps>;
}

function input(overrides: Overrides = {}): GateInput {
  const { sets = [], guards = [], deps = {}, ...rest } = overrides;
  return {
    call: bash("git commit -m x"),
    claude: { decision: "allow" },
    setUp: true,
    versionOk: true,
    headless: false,
    ...rest,
    deps: {
      effectiveSet: () => sets,
      dropAllows: (s) => s.map((set) => ({ ...set, allow: [] })),
      guards,
      redirectHint: () => undefined,
      availableProfiles: () => [],
      ...deps,
    },
  };
}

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

describe("gateDecision", () => {
  it("downgrades an unruled Bash allow and allows it by an injected rule", () => {
    expect(gateDecision(input())).toStrictEqual({
      verdict: "ask",
      source: "bash-downgrade",
      message: "mode-gate: no active rule allows this Bash command",
    });
    expect(gateDecision(input({ sets: [commitSet] }))).toStrictEqual({
      verdict: "allow",
      source: "rule",
      rule: "Bash(git commit *)",
      profile: "git-write",
      message: "mode-gate: allow by rule Bash(git commit *) (git-write)",
    });
  });
});

describe("gateDecision uses its injected parts", () => {
  it("asks effectiveSet for the call's sets", () => {
    const effectiveSet = vi.fn((): RuleSet[] => [commitSet]);
    const call = bash("git commit -m y");
    expect(gateDecision(input({ call, deps: { effectiveSet } })).verdict).toBe("allow");
    expect(effectiveSet).toHaveBeenCalledWith(call);
  });

  it("marks a Bash call with a non-object input malformed", () => {
    expect(gateDecision(input({ call: { toolName: "Bash", input: "ls" } }))).toStrictEqual({
      verdict: "ask",
      source: "malformed",
      message: "mode-gate: malformed tool input",
    });
  });

  it("keeps Claude Code's verdict on a non-Bash call with a non-object input", () => {
    expect(gateDecision(input({ call: { toolName: "Read", input: "x" } }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });
});

describe("gateDecision when the mod is not set up", () => {
  const notSetUp = (overrides: Overrides = {}): GateInput =>
    input({ setUp: false, sets: [commitSet], ...overrides });

  it.each([
    ["main session", {}],
    ["headless", { headless: true }],
    ["subagent", { call: bash("git commit -m x", "a1") }],
  ])("passes Claude Code's allow through (%s)", (_name, overrides: Overrides) => {
    expect(gateDecision(notSetUp(overrides))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("denies on a deny guard", () => {
    const guards: GuardResult[] = [
      { kind: "ask", message: "asked" },
      { kind: "deny", message: "blocked" },
    ];
    expect(gateDecision(notSetUp({ guards }))).toStrictEqual({
      verdict: "deny",
      source: "guard",
      message: "mode-gate: blocked",
    });
  });

  it("ignores an ask guard", () => {
    const guards: GuardResult[] = [{ kind: "ask", message: "asked" }];
    expect(gateDecision(notSetUp({ guards })).source).toBe("claude-code");
  });

  it("denies under a deny ceiling", () => {
    expect(gateDecision(notSetUp({ ceiling: "deny" }))).toStrictEqual({
      verdict: "deny",
      source: "ceiling",
      message: CEILING_DENY,
    });
  });

  it("passes through under an ask ceiling", () => {
    expect(gateDecision(notSetUp({ ceiling: "ask" }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("asks on an unknown Claude Code decision", () => {
    expect(gateDecision(notSetUp({ claude: { decision: "maybe" } }))).toStrictEqual({
      verdict: "ask",
      source: "claude-code",
    });
  });

  it("keeps Claude Code's deny with its reason", () => {
    expect(
      gateDecision(notSetUp({ claude: { decision: "deny", reason: "no", rule: "Bash" } })),
    ).toStrictEqual({ verdict: "deny", source: "claude-code", message: "no", rule: "Bash" });
  });

  it("never adds a chain", () => {
    expect(gateDecision(notSetUp({ withChain: true }))).not.toHaveProperty("chain");
    expect(gateDecision(notSetUp({ withChain: true, ceiling: "deny" }))).not.toHaveProperty(
      "chain",
    );
  });
});

describe("gateDecision ceiling, set up", () => {
  it("denies a rule allow under a deny ceiling", () => {
    expect(gateDecision(input({ sets: [commitSet], ceiling: "deny" }))).toStrictEqual({
      verdict: "deny",
      source: "ceiling",
      message: CEILING_DENY,
    });
  });

  it("denies a Claude Code allow pass-through under a deny ceiling", () => {
    expect(gateDecision(input({ call: read, ceiling: "deny" }))).toStrictEqual({
      verdict: "deny",
      source: "ceiling",
      message: CEILING_DENY,
    });
  });

  it("keeps a deny under a deny ceiling", () => {
    const sets = [ruleSet("p", { deny: ["Bash(git commit *)"] })];
    expect(gateDecision(input({ sets, ceiling: "deny" })).source).toBe("rule");
  });

  it.each([
    ["an unknown question ceiling", { ceiling: "weird" }],
    ["a null question ceiling", { ceiling: null }],
    ["an unknown Claude Code ceiling", { claude: { decision: "allow", ceiling: "weird" } }],
    ["a null Claude Code ceiling", { claude: { decision: "allow", ceiling: null } }],
  ])("treats %s as deny", (_name, overrides: Overrides) => {
    expect(gateDecision(input({ sets: [commitSet], ...overrides }))).toStrictEqual({
      verdict: "deny",
      source: "ceiling",
      message: CEILING_DENY,
    });
  });

  it("turns a rule allow under an ask ceiling into Claude Code's verdict", () => {
    const claude = { decision: "allow", reason: "settings allow", rule: "Bash(git *)" };
    expect(gateDecision(input({ sets: [commitSet], claude, ceiling: "ask" }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
      message: "settings allow",
      rule: "Bash(git *)",
    });
  });

  it("keeps a rule ask under an ask ceiling", () => {
    const sets = [ruleSet("p", { ask: ["Bash(git commit *)"] })];
    expect(gateDecision(input({ sets, ceiling: "ask" }))).toStrictEqual({
      verdict: "ask",
      source: "rule",
      rule: "Bash(git commit *)",
      profile: "p",
      message: "mode-gate: ask by rule Bash(git commit *) (p)",
    });
  });

  it("leaves the decision unchanged under an allow ceiling or none", () => {
    const plain = gateDecision(input({ sets: [commitSet] }));
    expect(gateDecision(input({ sets: [commitSet], ceiling: "allow" }))).toStrictEqual(plain);
    expect(plain.source).toBe("rule");
  });

  it("falls back to Claude Code's ceiling when the question has none", () => {
    const claude = { decision: "allow", ceiling: "ask" };
    expect(gateDecision(input({ sets: [commitSet], claude }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("keeps the run's chain when the ceiling changes the decision", () => {
    const chain = gateDecision(input({ sets: [commitSet], withChain: true })).chain;
    expect(chain).toHaveLength(1);
    expect(
      gateDecision(input({ sets: [commitSet], withChain: true, ceiling: "deny" })),
    ).toStrictEqual({ verdict: "deny", source: "ceiling", message: CEILING_DENY, chain });
    expect(
      gateDecision(input({ sets: [commitSet], withChain: true, ceiling: "ask" })),
    ).toStrictEqual({ verdict: "allow", source: "claude-code", chain });
  });
});

describe("gateDecision for a subagent", () => {
  it("denies unheld Bash with the hint's text", () => {
    const redirectHint = vi.fn(() => "run it from the main session");
    const call = bash("git push", "a1");
    expect(gateDecision(input({ call, sets: [commitSet], deps: { redirectHint } }))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: `mode-gate: run it from the main session. ${REPORT}`,
    });
    expect(redirectHint).toHaveBeenCalledWith("git push");
  });

  it("denies Bash without a command and calls the hint with undefined", () => {
    const redirectHint = vi.fn((): string | undefined => undefined);
    const call: Call = { toolName: "Bash", input: {}, agentId: "a1" };
    expect(gateDecision(input({ call, deps: { redirectHint } }))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: `${SUBAGENT_TEXT}. ${REPORT}`,
    });
    expect(redirectHint).toHaveBeenCalledWith(undefined);
  });

  it("allows Bash an allow rule holds", () => {
    expect(
      gateDecision(input({ call: bash("git commit -m x", "a1"), sets: [commitSet] })).verdict,
    ).toBe("allow");
  });

  it("treats the same call without agentId as a main-session call", () => {
    expect(gateDecision(input({ call: bash("git push"), sets: [commitSet] })).source).toBe(
      "bash-downgrade",
    );
  });
});

describe("gateDecision pass-through", () => {
  const rows: [string, Overrides][] = [
    ["a Claude Code ask", { call: read, claude: { decision: "ask" } }],
    ["a protected ask", { sets: [commitSet], claude: { decision: "ask", setting: "managed" } }],
    ["a protected hook ask", { sets: [commitSet], claude: { decision: "ask", hook: "h" } }],
    ["a protected plugin ask", { sets: [commitSet], claude: { decision: "ask", plugin: "x" } }],
    ["an unmatched non-Bash allow", { call: read, sets: [commitSet] }],
  ];

  for (const ceiling of [undefined, "allow", "ask"]) {
    it.each(rows)(`passes %s through (ceiling ${String(ceiling)})`, (_name, overrides) => {
      const d = gateDecision(input({ ...overrides, ceiling }));
      expect(d.source).toBe("claude-code");
      expect(d).not.toHaveProperty("message");
    });
  }
});

describe("gateDecision reasons", () => {
  it.each<[string, Overrides, string]>([
    [
      "a rule deny",
      { sets: [ruleSet("p", { deny: ["Bash(git commit *)"] })] },
      "mode-gate: deny by rule Bash(git commit *) (p)",
    ],
    [
      "a baseline rule",
      { sets: [ruleSet("baseline", { allow: ["Bash(git commit *)"] })] },
      "mode-gate: allow by rule Bash(git commit *) (baseline)",
    ],
    ["a deny guard", { guards: [{ kind: "deny", message: "blocked" }] }, "mode-gate: blocked"],
    ["an ask guard", { guards: [{ kind: "ask", message: "check" }] }, "mode-gate: check"],
    ["a Bash downgrade", {}, "mode-gate: no active rule allows this Bash command"],
    [
      "malformed input",
      { call: { toolName: "Bash", input: null } },
      "mode-gate: malformed tool input",
    ],
    ["a subagent's Bash", { call: bash("git push", "a1") }, `${SUBAGENT_TEXT}. ${REPORT}`],
    ["a ceiling deny", { ceiling: "deny" }, CEILING_DENY],
  ])("gives %s its text", (_name, overrides, message) => {
    expect(gateDecision(input(overrides)).message).toBe(message);
  });

  it("names the baseline for a rule from a set without a name", () => {
    // Injected sets are not trusted to match their type.
    const nameless = { ...commitSet, name: undefined } as unknown as RuleSet;
    expect(gateDecision(input({ sets: [nameless] })).message).toBe(
      "mode-gate: allow by rule Bash(git commit *) (baseline)",
    );
  });

  it("keeps the prefix for a guard without a message", () => {
    const guards = [{ kind: "deny" }] as unknown as GuardResult[];
    expect(gateDecision(input({ guards }))).toStrictEqual({
      verdict: "deny",
      source: "guard",
      message: "mode-gate: ",
    });
  });
});

describe("gateDecision withChain", () => {
  it.each<[string, Overrides]>([
    ["a rule allow", { sets: [commitSet] }],
    ["a Bash downgrade", {}],
    ["a Claude Code pass-through", { call: read }],
  ])("adds a chain and changes nothing else (%s)", (_name, overrides) => {
    const { chain, ...rest } = gateDecision(input({ ...overrides, withChain: true }));
    expect(chain).toBeDefined();
    expect(rest).toStrictEqual(gateDecision(input(overrides)));
  });
});

describe.each([false, undefined])("gateDecision with versionOk %s", (versionOk) => {
  const VERSION_TEXT = "Claude Code version check did not pass; the mod's allow rules are off";
  const off = (overrides: Overrides = {}): GateInput => input({ versionOk, ...overrides });
  const askSet = ruleSet("p", { allow: ["Bash(git commit *)"], ask: ["Bash(git commit *)"] });
  const denySet = ruleSet("p", { allow: ["Bash(git commit *)"], deny: ["Bash(git commit *)"] });
  const readSet = ruleSet("r", { allow: ["Read"] });
  const subagent = bash("git commit -m x", "a1");

  it("passes a non-Bash call Claude Code allows through", () => {
    expect(gateDecision(off({ call: read, sets: [readSet] }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("asks for a main-session Bash call an allow rule holds, keeping rule and profile", () => {
    expect(gateDecision(off({ sets: [commitSet] }))).toStrictEqual({
      verdict: "ask",
      source: "version",
      rule: "Bash(git commit *)",
      profile: "git-write",
      message: `mode-gate: ${VERSION_TEXT}`,
    });
  });

  it.each<[string, Overrides]>([
    ["a main-session Bash call", { sets: [commitSet] }],
    ["a non-Bash call", { call: read, sets: [readSet] }],
  ])("passes Claude Code's ask through for %s with an allow rule", (_name, overrides) => {
    expect(gateDecision(off({ ...overrides, claude: { decision: "ask" } }))).toStrictEqual({
      verdict: "ask",
      source: "claude-code",
    });
  });

  it.each<[string, RuleSet]>([
    ["an allow rule", commitSet],
    ["an allow rule and a matching ask rule", askSet],
  ])("denies a subagent's Bash held by %s, with the version text", (_name, set) => {
    expect(gateDecision(off({ call: subagent, sets: [set] }))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: `${SUBAGENT_TEXT}. ${VERSION_TEXT}`,
    });
  });

  it("keeps the full run's rule deny for a subagent's Bash", () => {
    expect(gateDecision(off({ call: subagent, sets: [denySet] }))).toStrictEqual({
      verdict: "deny",
      source: "rule",
      rule: "Bash(git commit *)",
      profile: "p",
      message: "mode-gate: deny by rule Bash(git commit *) (p)",
    });
  });

  it("denies a subagent's Bash no allow rule holds without the version text", () => {
    expect(gateDecision(off({ call: subagent }))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: SUBAGENT_TEXT,
    });
  });

  it("downgrades an unruled Bash call and keeps a deny rule", () => {
    expect(gateDecision(off()).source).toBe("bash-downgrade");
    const sets = [ruleSet("p", { deny: ["Bash(git commit *)"] })];
    expect(gateDecision(off({ sets })).verdict).toBe("deny");
  });

  it("gives tool.call's input shape the same subagent deny", () => {
    const shape: GateInput = {
      call: subagent,
      claude: { decision: "allow" },
      setUp: true,
      versionOk,
      headless: false,
      deps: input({ sets: [commitSet] }).deps,
    };
    expect(gateDecision(shape)).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: `${SUBAGENT_TEXT}. ${VERSION_TEXT}`,
    });
  });

  it("takes the chain from the reduced run for the version ask", () => {
    const d = gateDecision(off({ sets: [commitSet], withChain: true }));
    expect(d.source).toBe("version");
    expect(d.chain).toStrictEqual([]);
  });

  it("takes the chain from the full run for a subagent's rule deny", () => {
    const d = gateDecision(off({ call: subagent, sets: [denySet], withChain: true }));
    expect(d.chain).toStrictEqual([
      { step: 3, cls: "deny", text: "Bash(git commit *)", profile: "p" },
    ]);
  });

  it("still passes through when the mod is not set up", () => {
    expect(gateDecision(off({ setUp: false, sets: [commitSet] }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });
});

describe("gateDecision headless", () => {
  const VERSION_TEXT = "Claude Code version check did not pass; the mod's allow rules are off";
  const NO_PROFILE = "no available profile allows this call";
  const pushAsk = ruleSet("baseline", { ask: ["Bash(git push *)"] });
  const headless = (overrides: Overrides = {}): GateInput =>
    input({ headless: true, ...overrides });

  it.each<[string, Overrides, string]>([
    ["a rule ask", { call: bash("git push origin"), sets: [pushAsk] }, "rule"],
    ["a guard ask", { guards: [{ kind: "ask", message: "check" }] }, "guard"],
    ["a Bash downgrade", {}, "bash-downgrade"],
    ["malformed input", { call: { toolName: "Bash", input: null } }, "malformed"],
    ["a version ask", { versionOk: false, sets: [commitSet] }, "version"],
  ])("turns %s into a deny with the source unchanged", (_name, overrides, source) => {
    expect(gateDecision(input(overrides)).verdict).toBe("ask");
    const d = gateDecision(headless(overrides));
    expect(d.verdict).toBe("deny");
    expect(d.source).toBe(source);
  });

  it("keeps the ask rule's text for a converted rule ask", () => {
    const d = gateDecision(headless({ call: bash("git push origin"), sets: [pushAsk] }));
    expect(d).toMatchObject({ verdict: "deny", source: "rule", rule: "Bash(git push *)" });
    expect(d.message).toBe(`mode-gate: ask by rule Bash(git push *) (baseline). ${NO_PROFILE}`);
    expect(d.message).not.toContain("deny by rule");
  });

  it("keeps the chain of a converted ask", () => {
    const { chain } = gateDecision(input({ withChain: true }));
    expect(gateDecision(headless({ withChain: true })).chain).toStrictEqual(chain);
  });

  it("names the available profiles that would allow the call", () => {
    const availableProfiles = vi.fn(() => [
      profile("git-write", { allow: ["Bash(git commit *)"] }),
      profile("reader", { allow: ["Read"] }),
      profile("git-all", { allow: ["Bash(git *)"] }),
    ]);
    const call = bash("git commit -m x");
    expect(gateDecision(headless({ call, deps: { availableProfiles } }))).toStrictEqual({
      verdict: "deny",
      source: "bash-downgrade",
      message:
        "mode-gate: no active rule allows this Bash command. " +
        "profiles that would allow it: git-write, git-all",
    });
    expect(availableProfiles).toHaveBeenCalledWith(call);
  });

  it("probes each profile on top of the effective set", () => {
    const availableProfiles = (): Profile[] => [profile("pusher", { allow: ["Bash(git push *)"] })];
    const d = gateDecision(
      headless({ call: bash("git push origin"), sets: [pushAsk], deps: { availableProfiles } }),
    );
    expect(d.message).toBe(`mode-gate: ask by rule Bash(git push *) (baseline). ${NO_PROFILE}`);
  });

  it("says no available profile allows the call when none does", () => {
    const availableProfiles = (): Profile[] => [profile("reader", { allow: ["Read"] })];
    expect(gateDecision(headless({ deps: { availableProfiles } })).message).toBe(
      `mode-gate: no active rule allows this Bash command. ${NO_PROFILE}`,
    );
  });

  it("never tells the user to run /gate-on", () => {
    const availableProfiles = (): Profile[] => [
      profile("git-write", { allow: ["Bash(git commit *)"] }),
    ];
    expect(gateDecision(headless()).message).not.toContain("/gate-on");
    expect(gateDecision(headless({ deps: { availableProfiles } })).message).not.toContain(
      "/gate-on",
    );
  });

  it.each<[string, Overrides]>([
    ["a rule deny", { sets: [ruleSet("p", { deny: ["Bash(git commit *)"] })] }],
    ["a guard deny", { guards: [{ kind: "deny", message: "blocked" }] }],
    ["a ceiling deny", { ceiling: "deny" }],
    ["an allow", { sets: [commitSet] }],
  ])("adds no profile list to %s", (_name, overrides) => {
    const availableProfiles = vi.fn(() => [profile("all", { allow: ["Bash(git *)"] })]);
    const deps = { availableProfiles };
    expect(gateDecision(headless({ ...overrides, deps }))).toStrictEqual(
      gateDecision(input({ ...overrides, deps })),
    );
    expect(availableProfiles).not.toHaveBeenCalled();
  });

  it("converts a rule ask under an ask ceiling", () => {
    const d = gateDecision(
      headless({ call: bash("git push origin"), sets: [pushAsk], ceiling: "ask" }),
    );
    expect(d).toMatchObject({ verdict: "deny", source: "rule" });
  });

  it("passes Claude Code's ask through", () => {
    expect(gateDecision(headless({ call: read, claude: { decision: "ask" } }))).toStrictEqual({
      verdict: "ask",
      source: "claude-code",
    });
  });

  it("keeps the mod's ask when not headless", () => {
    expect(gateDecision(input()).verdict).toBe("ask");
  });

  it("passes Claude Code's ask through when the mod is not set up", () => {
    expect(
      gateDecision(headless({ setUp: false, call: read, claude: { decision: "ask" } })),
    ).toStrictEqual({ verdict: "ask", source: "claude-code" });
  });

  describe.each([false, undefined])("with versionOk %s", (versionOk) => {
    const availableProfiles = vi.fn(() => [
      profile("git-write", { allow: ["Bash(git commit *)"] }),
    ]);
    const off = (overrides: Overrides = {}): GateInput =>
      headless({ versionOk, deps: { availableProfiles }, ...overrides });

    it("denies the version ask with the version text once", () => {
      const d = gateDecision(off({ sets: [commitSet] }));
      expect(d).toMatchObject({ verdict: "deny", source: "version", rule: "Bash(git commit *)" });
      expect(d.message).toBe(`mode-gate: ${VERSION_TEXT}`);
    });

    it("denies a Bash downgrade with its own text and the version text", () => {
      expect(gateDecision(off())).toStrictEqual({
        verdict: "deny",
        source: "bash-downgrade",
        message: `mode-gate: no active rule allows this Bash command. ${VERSION_TEXT}`,
      });
    });

    it("names no profile, even one that would allow the call", () => {
      availableProfiles.mockClear();
      expect(gateDecision(off()).message).not.toContain("git-write");
      expect(availableProfiles).not.toHaveBeenCalled();
    });
  });
});

describe("gateDecision for a privileged agent's MCP call (unbound subagent)", () => {
  const COMMIT = "mcp__mcp-workspace__git_commit";
  const profiles = {
    "git-write": profile("git-write", { allow: [COMMIT] }),
    review: profile("review", { ask: [COMMIT] }),
  };
  const call: Call = { toolName: COMMIT, input: {}, agentId: "a1" };
  const hookAllow = { decision: "allow", hook: "PreToolUse" };

  it.each<[string, string[], Decision]>([
    [
      "keeps a frontmatter hook's allow when no ask or deny matches",
      ["git-write"],
      { verdict: "allow", source: "claude-code" },
    ],
    [
      "asks when an active profile's ask is inherited",
      ["git-write", "review"],
      {
        verdict: "ask",
        source: "rule",
        rule: COMMIT,
        profile: "review",
        message: `mode-gate: ask by rule ${COMMIT} (review)`,
      },
    ],
  ])("%s", (_name, active, expected) => {
    const sets = effectiveSet({ baseline: ruleSet("baseline"), profiles, active, assigned: [] });
    expect(gateDecision(input({ call, claude: hookAllow, sets }))).toStrictEqual(expected);
  });
});
