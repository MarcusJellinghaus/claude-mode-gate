import { describe, expect, it } from "vitest";
import { parseRule } from "../plugin/hooks/config";
import { gateDecision } from "../plugin/hooks/gate";
import type { GateDeps, GateInput } from "../plugin/hooks/gate";
import type { Call, GuardResult, Rule, RuleSet } from "../plugin/hooks/policy";

const VERSION_TEXT = "Claude Code version check did not pass; the mod's allow rules are off";
const SUBAGENT_TEXT = "mode-gate: a subagent may run only the Bash commands an allow rule holds";
const NO_PROFILE = "no available profile allows this call";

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

const bash = (command: string, agentId?: string): Call => ({
  toolName: "Bash",
  input: { command },
  ...(agentId === undefined ? {} : { agentId }),
});

const read: Call = { toolName: "Read", input: { file_path: "/a" } };

const commitSet = ruleSet("git-write", { allow: ["Bash(git commit *)"] });

const hint = (c: string | undefined): string | undefined => (c === undefined ? undefined : "H");
const alwaysHint = (): string => "H";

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
      redirectHint: hint,
      availableProfiles: () => [],
      ...deps,
    },
  };
}

describe("gateDecision redirect hint", () => {
  it("adds the hint to a rule Bash ask", () => {
    const sets = [ruleSet("baseline", { ask: ["Bash(git commit *)"] })];
    expect(gateDecision(input({ sets }))).toStrictEqual({
      verdict: "ask",
      source: "rule",
      rule: "Bash(git commit *)",
      profile: "baseline",
      message: "mode-gate: ask by rule Bash(git commit *) (baseline). H",
    });
  });

  it("adds the hint to a Bash downgrade", () => {
    expect(gateDecision(input()).message).toBe(
      "mode-gate: no active rule allows this Bash command. H",
    );
  });

  it("adds the hint to a version ask", () => {
    const d = gateDecision(input({ versionOk: false, sets: [commitSet] }));
    expect(d).toMatchObject({ verdict: "ask", source: "version" });
    expect(d.message).toBe(`mode-gate: ${VERSION_TEXT}. H`);
  });

  it("puts the hint before the headless note", () => {
    expect(gateDecision(input({ headless: true }))).toStrictEqual({
      verdict: "deny",
      source: "bash-downgrade",
      message: `mode-gate: no active rule allows this Bash command. H. ${NO_PROFILE}`,
    });
  });

  it("keeps the hint on a headless version deny", () => {
    const d = gateDecision(input({ headless: true, versionOk: false, sets: [commitSet] }));
    expect(d).toMatchObject({ verdict: "deny", source: "version" });
    expect(d.message).toBe(`mode-gate: ${VERSION_TEXT}. H`);
  });

  it("gives a subagent's Bash deny the hint alone, else its own text", () => {
    const call = bash("git push", "a1");
    expect(gateDecision(input({ call })).message).toBe("mode-gate: H");
    expect(gateDecision(input({ call, deps: { redirectHint: () => undefined } })).message).toBe(
      SUBAGENT_TEXT,
    );
  });

  it("leaves the text unchanged without a hint", () => {
    expect(gateDecision(input({ deps: { redirectHint: () => undefined } })).message).toBe(
      "mode-gate: no active rule allows this Bash command",
    );
  });

  it.each<[string, Overrides, string]>([
    [
      "a rule Bash deny",
      { sets: [ruleSet("baseline", { deny: ["Bash(git commit *)"] })] },
      "mode-gate: deny by rule Bash(git commit *) (baseline)",
    ],
    [
      "malformed input",
      { call: { toolName: "Bash", input: null } },
      "mode-gate: malformed tool input",
    ],
    ["a guard ask", { guards: [{ kind: "ask", message: "check" }] }, "mode-gate: check"],
    [
      "a ceiling deny",
      { ceiling: "deny" },
      "mode-gate: the organisation's ceiling denies this call",
    ],
    [
      "a non-Bash rule ask",
      { call: read, sets: [ruleSet("baseline", { ask: ["Read"] })] },
      "mode-gate: ask by rule Read (baseline)",
    ],
  ])("gives %s no hint", (_name, overrides, message) => {
    const d = gateDecision(input({ ...overrides, deps: { redirectHint: alwaysHint } }));
    expect(d.message).toBe(message);
  });

  it("passes a Claude Code Bash ask through unchanged", () => {
    const claude = { decision: "ask", setting: "managed" } as const;
    const d = gateDecision(
      input({ sets: [commitSet], claude, deps: { redirectHint: alwaysHint } }),
    );
    expect(d).toStrictEqual({ verdict: "ask", source: "claude-code" });
  });
});
