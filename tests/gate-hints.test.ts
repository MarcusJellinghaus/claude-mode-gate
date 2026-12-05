import { describe, expect, it, vi } from "vitest";
import { availableProfiles, withConfig } from "../plugin/hooks/commands";
import { parseRule } from "../plugin/hooks/config";
import { gateDecision } from "../plugin/hooks/gate";
import type { GateDeps, GateInput } from "../plugin/hooks/gate";
import type { Call, GuardResult, Profile, Rule, RuleSet } from "../plugin/hooks/policy";
import { nativeGate, nativeResult } from "./commands-fixtures";

const VERSION_TEXT = "Claude Code version check did not pass; the mod's allow rules are off";
const SUBAGENT_TEXT = "mode-gate: a subagent may run only the Bash commands an allow rule holds";
const NO_PROFILE = "no available profile allows this call";
const REPORT = "stop and report this step to your parent";
const PARENT = "stop and report to your parent";
const MAIN_ONLY = "only the main session can do this; hand the step back";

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
    mode: "mod",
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
    expect(gateDecision(input({ call })).message).toBe(`mode-gate: H. ${REPORT}`);
    expect(gateDecision(input({ call, deps: { redirectHint: () => undefined } })).message).toBe(
      `${SUBAGENT_TEXT}. ${REPORT}`,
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

describe("subagent profile hint", () => {
  const push = bash("git push origin", "a1");
  const subRead: Call = { ...read, agentId: "a1" };
  const profile = (name: string, allow: string[], delegable = true): Profile => ({
    ...ruleSet(name, { allow }),
    description: name,
    delegable,
  });
  const offered = (...found: Profile[]): Overrides => ({
    call: push,
    sets: [commitSet],
    deps: { availableProfiles: () => found },
  });

  it.each<[string, Overrides, string]>([
    ["no candidate, also an unbound id", offered(), REPORT],
    [
      "a delegable candidate that allows the call",
      offered(profile("pusher", ["Bash(git push *)"])),
      `profiles your parent could assign: pusher; ${PARENT}`,
    ],
    [
      "a non-delegable candidate that allows the call",
      offered(profile("solo", ["Bash(git push *)"], false)),
      `${MAIN_ONLY} (the user may need /gate-on solo there)`,
    ],
    [
      "both kinds of candidate",
      offered(
        profile("a", ["Bash(git push *)"]),
        profile("c", ["Bash(git *)"], false),
        profile("b", ["Bash(git push origin)"]),
        profile("d", ["Bash"], false),
      ),
      `profiles your parent could assign: a, b; ${PARENT}; ` +
        `otherwise ${MAIN_ONLY} (the user may need /gate-on c d there)`,
    ],
    ["a candidate that does not allow the call", offered(profile("reader", ["Read"])), REPORT],
  ])("ends a subagent's Bash deny with the hint for %s", (_name, overrides, text) => {
    expect(gateDecision(input(overrides))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
      message: `mode-gate: H. ${text}`,
    });
  });

  it("gives a headless-converted subagent ask the hint instead of the profile list", () => {
    const sets = [ruleSet("baseline", { ask: ["Read"] })];
    const deps = { availableProfiles: () => [profile("reader", ["Read"])] };
    const d = gateDecision(input({ call: subRead, sets, headless: true, deps }));
    expect(d).toMatchObject({ verdict: "deny", source: "rule" });
    expect(d.message).toBe(`mode-gate: ask by rule Read (baseline). ${REPORT}`);
  });

  it("gives a headless-converted subagent guard ask the generic hint", () => {
    const guards: GuardResult[] = [{ kind: "ask", message: "check" }];
    const deps = { availableProfiles: () => [profile("reader", ["Read"])] };
    const d = gateDecision(input({ call: subRead, guards, headless: true, deps }));
    expect(d).toStrictEqual({
      verdict: "deny",
      source: "guard",
      message: `mode-gate: check. ${REPORT}`,
    });
  });

  // An allow rule holds the call, so the subagent Bash step lets the deny further on speak.
  const pushSet = ruleSet("p", { allow: ["Bash(git push *)"] });
  it.each<[string, Overrides, string]>([
    [
      "a rule deny",
      { sets: [ruleSet("p", { allow: ["Bash(git push *)"], deny: ["Bash(git push *)"] })] },
      "mode-gate: deny by rule Bash(git push *) (p)",
    ],
    [
      "a guard deny",
      { sets: [pushSet], guards: [{ kind: "deny", message: "blocked" }] },
      "mode-gate: blocked",
    ],
    ["a deny with versionOk false", { sets: [commitSet], versionOk: false }, "mode-gate: H"],
  ])("gives a subagent's %s no hint", (_name, overrides, message) => {
    const availableProfiles = vi.fn(() => [profile("pusher", ["Bash(git push *)"])]);
    const d = gateDecision(input({ call: push, ...overrides, deps: { availableProfiles } }));
    expect(d.message).toBe(message);
    expect(availableProfiles).not.toHaveBeenCalled();
  });

  it("names a repo-profile snapshot the parent holds", () => {
    const g = nativeGate({ assignments: { a1: { parent: "main", profiles: [] } } });
    const deps = { availableProfiles: (c: Call) => availableProfiles(g, c.agentId) };
    expect(gateDecision(input({ call: push, sets: [commitSet], deps })).message).toBe(
      `mode-gate: H. profiles your parent could assign: repo-push; ${PARENT}`,
    );
  });

  it("never names a repo profile in the main session's headless text", () => {
    const main = { call: bash("git push origin"), headless: true };
    const proposed = withConfig({ active: [], started: true }, nativeResult());
    for (const g of [nativeGate(), proposed]) {
      const deps = { availableProfiles: (c: Call) => availableProfiles(g, c.agentId) };
      expect(gateDecision(input({ ...main, deps })).message).toBe(
        `mode-gate: no active rule allows this Bash command. H. ${NO_PROFILE}`,
      );
    }
  });

  it("keeps the main session's headless text", () => {
    const main = { call: bash("git push origin"), headless: true };
    const deps = { availableProfiles: () => [profile("pusher", ["Bash(git push *)"], false)] };
    expect(gateDecision(input({ ...main, deps })).message).toBe(
      "mode-gate: no active rule allows this Bash command. H. profiles that would allow it: pusher",
    );
    expect(gateDecision(input(main)).message).toBe(
      `mode-gate: no active rule allows this Bash command. H. ${NO_PROFILE}`,
    );
  });
});
