import { describe, expect, it } from "vitest";
import { parseRule } from "../plugin/hooks/config";
import { gateDecision } from "../plugin/hooks/gate";
import type { GateDeps, GateInput } from "../plugin/hooks/gate";
import { redirectHint } from "../plugin/hooks/guards";
import type { Call, GuardResult, Rule, RuleSet } from "../plugin/hooks/policy";

const CEILING_DENY = "mode-gate: the organisation's ceiling denies this call";
const NO_PROFILE = "no available profile allows this call";
const PROJECT_ASK = "the repo's .mode-gate.json changes which profiles /gate-on offers";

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

const write: Call = { toolName: "Write", input: { file_path: "/repo/.mode-gate.json" } };

const pushAsk = ruleSet("git-review", { ask: ["Bash(git push *)"] });
const pushDeny = ruleSet("no-push", { deny: ["Bash(git push *)"] });
const pushAllow = ruleSet("git-write", { allow: ["Bash(git push *)"] });

interface Overrides extends Partial<Omit<GateInput, "deps">> {
  sets?: RuleSet[];
  guards?: GuardResult[];
  deps?: Partial<GateDeps>;
}

function input(overrides: Overrides = {}): GateInput {
  const { sets = [], guards = [], deps = {}, ...rest } = overrides;
  return {
    call: bash("git push origin"),
    claude: { decision: "allow" },
    mode: "native",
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

describe("gateDecision in native mode", () => {
  it("passes Claude Code's Bash allow through when no rule matches", () => {
    expect(gateDecision(input())).toStrictEqual({ verdict: "allow", source: "claude-code" });
  });

  it("passes a subagent's Bash allow through without an assigned profile", () => {
    expect(gateDecision(input({ call: bash("git push origin", "a1") }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("denies a subagent's Bash by a main-session profile deny in the effective set", () => {
    const d = gateDecision(input({ call: bash("git push origin", "a1"), sets: [pushDeny] }));
    expect(d).toMatchObject({ verdict: "deny", source: "rule", profile: "no-push" });
  });

  it("denies under a deny ceiling over Claude Code's allow", () => {
    expect(gateDecision(input({ ceiling: "deny" }))).toStrictEqual({
      verdict: "deny",
      source: "ceiling",
      message: CEILING_DENY,
    });
  });

  it("passes a profile allow under an ask ceiling to Claude Code's verdict", () => {
    expect(gateDecision(input({ sets: [pushAllow], ceiling: "ask" }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("keeps Claude Code's deny with its reason", () => {
    const claude = { decision: "deny", reason: "no", rule: "Bash" };
    expect(gateDecision(input({ sets: [pushAllow], claude }))).toStrictEqual({
      verdict: "deny",
      source: "claude-code",
      message: "no",
      rule: "Bash",
    });
  });

  it("adds a chain on request", () => {
    expect(gateDecision(input({ sets: [pushAllow], withChain: true })).chain).toStrictEqual([
      { step: 3, cls: "allow", text: "Bash(git push *)", profile: "git-write" },
    ]);
  });

  it("asks as malformed on an unknown Claude Code decision", () => {
    expect(gateDecision(input({ claude: { decision: "maybe" } }))).toStrictEqual({
      verdict: "ask",
      source: "malformed",
      message: "mode-gate: malformed tool input",
    });
  });

  it("keeps Claude Code's verdict where no guard result is given", () => {
    const call: Call = { toolName: "Edit", input: { file_path: "/repo/.env" } };
    expect(gateDecision(input({ call }))).toStrictEqual({
      verdict: "allow",
      source: "claude-code",
    });
  });

  it("asks on a field ask", () => {
    const guards: GuardResult[] = [{ kind: "ask", message: "check this field" }];
    expect(gateDecision(input({ call: write, guards }))).toStrictEqual({
      verdict: "ask",
      source: "guard",
      message: "mode-gate: check this field",
    });
  });

  it("asks on the .mode-gate.json guard over an active profile's allow", () => {
    const guards: GuardResult[] = [{ kind: "ask", message: PROJECT_ASK }];
    const sets = [ruleSet("writer", { allow: ["Write"] })];
    expect(gateDecision(input({ call: write, guards, sets }))).toStrictEqual({
      verdict: "ask",
      source: "guard",
      message: `mode-gate: ${PROJECT_ASK}`,
    });
  });

  it("denies a protected path over Claude Code's allow", () => {
    const call: Call = { toolName: "Edit", input: { file_path: "/repo/.claude/settings.json" } };
    const guards: GuardResult[] = [{ kind: "deny", message: "protected" }];
    expect(gateDecision(input({ call, guards }))).toStrictEqual({
      verdict: "deny",
      source: "guard",
      message: "mode-gate: protected",
    });
  });

  it("adds the native redirect hint to a profile's Bash ask", () => {
    const deps = { redirectHint: (c: string | undefined) => redirectHint(c, {}, "native") };
    expect(gateDecision(input({ sets: [pushAsk], deps }))).toStrictEqual({
      verdict: "ask",
      source: "rule",
      rule: "Bash(git push *)",
      profile: "git-review",
      message:
        "mode-gate: ask by rule Bash(git push *) (git-review). " +
        "an active profile's ask rule holds this Bash command. use a typed tool instead of Bash",
    });
  });
});

describe("gateDecision in native mode, headless", () => {
  const headless = (overrides: Overrides = {}): GateInput =>
    input({ headless: true, ...overrides });

  it("denies a profile's ask rule", () => {
    expect(gateDecision(headless({ sets: [pushAsk] }))).toStrictEqual({
      verdict: "deny",
      source: "rule",
      rule: "Bash(git push *)",
      profile: "git-review",
      message: `mode-gate: ask by rule Bash(git push *) (git-review). ${NO_PROFILE}`,
    });
  });

  it("passes Claude Code's ask through", () => {
    expect(gateDecision(headless({ claude: { decision: "ask" } }))).toStrictEqual({
      verdict: "ask",
      source: "claude-code",
    });
  });

  it("denies the .mode-gate.json guard ask", () => {
    const guards: GuardResult[] = [{ kind: "ask", message: PROJECT_ASK }];
    expect(gateDecision(headless({ call: write, guards }))).toMatchObject({
      verdict: "deny",
      source: "guard",
    });
  });

  it("denies an unknown Claude Code decision", () => {
    expect(gateDecision(headless({ claude: { decision: "maybe" } }))).toMatchObject({
      verdict: "deny",
      source: "malformed",
    });
  });
});

describe("gateDecision in native mode with the version check failed", () => {
  it("keeps Claude Code's ask over a profile allow", () => {
    const claude = { decision: "ask" };
    expect(gateDecision(input({ versionOk: false, sets: [pushAllow], claude }))).toStrictEqual({
      verdict: "ask",
      source: "claude-code",
    });
  });

  it("still denies by a profile deny", () => {
    const d = gateDecision(input({ versionOk: false, sets: [pushDeny] }));
    expect(d).toMatchObject({ verdict: "deny", source: "rule", profile: "no-push" });
  });
});
