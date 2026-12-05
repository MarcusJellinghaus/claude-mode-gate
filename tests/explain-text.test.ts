import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectiveSet } from "../plugin/hooks/assignment";
import {
  availableProfiles,
  dropAllows,
  effectiveInput,
  withConfig,
} from "../plugin/hooks/commands";
import type { LoadedGate } from "../plugin/hooks/commands";
import { parseRule } from "../plugin/hooks/config";
import { explainText, parseExplainArgs } from "../plugin/hooks/explain";
import { gateDecision } from "../plugin/hooks/gate";
import type { GateDeps } from "../plugin/hooks/gate";
import { redirectHint } from "../plugin/hooks/guards";
import type {
  BaseMode,
  Call,
  Decision,
  GuardResult,
  Rule,
  RuleSet,
  Source,
  Verdict,
} from "../plugin/hooks/policy";
import { okResult } from "./commands-fixtures";
import { hitOf, ws } from "./guards-fixtures";

const ALLOW_NOTE = "unless Claude Code denies, or asks from a setting, hook or plugin";
const UNLESS_DENIES = "unless Claude Code denies";
const CC_NOTES = [
  "unless Claude Code denies or asks",
  "Claude Code's own verdict was assumed to be allow",
];
const CEILING_NOTE = "the organisation's ceiling decided this call; explain passes no ceiling";
const ALLOW_NOTE_NATIVE = "unless Claude Code denies, or asks from a rule, setting, hook or plugin";
const NATIVE =
  "native: Claude Code's own permissions are the base; the mod adds the path guards and the active profiles";
const MANAGED = "an organisation's managed settings may still ask or deny";
const CONFIG_INVALID = "config invalid: /gate-check shows the errors";
const VERSION_NOTE = "the Claude Code version check did not pass: the mod's allow rules are off";
const APPROX_AGENT =
  "approximation: explained as an unbound subagent; a real assignment could allow this call";
const APPROX_HEADLESS = "approximation: a headless run turned the mod's ask into this deny";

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

interface Scenario {
  call: Call;
  sets?: RuleSet[];
  guards?: GuardResult[];
  mode?: BaseMode;
  headless?: boolean;
  // Absent means the check passed; present (even undefined) is taken as given.
  versionOk?: boolean | undefined;
  ceiling?: Verdict;
  configOk?: boolean;
  agent?: boolean;
}

function explain(s: Scenario): { d: Decision; text: string } {
  const mode = s.mode ?? "mod";
  const headless = s.headless ?? false;
  const versionOk = "versionOk" in s ? s.versionOk : true;
  const sets = s.sets ?? [];
  const d = gateDecision({
    call: s.call,
    claude: { decision: "allow" },
    ceiling: s.ceiling,
    mode,
    versionOk,
    headless,
    withChain: true,
    deps: {
      effectiveSet: () => sets,
      dropAllows,
      guards: s.guards ?? [],
      redirectHint: () => undefined,
      availableProfiles: () => [],
    },
  });
  const flags = {
    mode,
    configOk: s.configOk ?? true,
    headless,
    versionOk,
    agent: s.agent ?? false,
  };
  return { d, text: explainText(d, flags) };
}

function notesIn(text: string): string[] {
  const lines = text.split("\n");
  if (lines.includes("notes: -")) return [];
  const start = lines.indexOf("notes:");
  expect(start).toBeGreaterThan(-1);
  return lines.slice(start + 1).map((line) => line.replace(/^ {2}- /, ""));
}

function chainIn(text: string): string[] {
  const lines = text.split("\n");
  if (lines.includes("chain: -")) return [];
  const start = lines.indexOf("chain:");
  const end = lines.findIndex((line) => line.startsWith("notes:"));
  return lines.slice(start + 1, end);
}

const READ = ws("read_file", { file_path: "README.md" });
const EDIT: Call = { toolName: "Edit", input: { file_path: "src/x.ts" } };
const MALFORMED: Call = { toolName: "Bash", input: {} };
const readAllow = ruleSet("baseline", { allow: ["mcp__mcp-workspace__read_file"] });
const statusAllow = ruleSet("baseline", { allow: ["Bash(git status)"] });
const pushAsk = ruleSet("baseline", { ask: ["Bash(git push *)"] });
const pushDeny = ruleSet("baseline", { deny: ["Bash(git push *)"] });
const askGuard: GuardResult = { kind: "ask", message: "check this path" };
const denyGuard: GuardResult = { kind: "deny", message: "this path is protected" };

describe("explainText per source", () => {
  it.each<[string, Scenario, Verdict, Source, string[]]>([
    ["a rule allow", { call: READ, sets: [readAllow] }, "allow", "rule", [ALLOW_NOTE, MANAGED]],
    ["a Claude Code allow", { call: EDIT }, "allow", "claude-code", [...CC_NOTES, MANAGED]],
    [
      "a Bash downgrade",
      { call: bash("npm install") },
      "ask",
      "bash-downgrade",
      [UNLESS_DENIES, MANAGED],
    ],
    [
      "a rule ask",
      { call: bash("git push origin"), sets: [pushAsk] },
      "ask",
      "rule",
      [UNLESS_DENIES, MANAGED],
    ],
    ["a guard ask", { call: EDIT, guards: [askGuard] }, "ask", "guard", [UNLESS_DENIES, MANAGED]],
    ["malformed input", { call: MALFORMED }, "ask", "malformed", [UNLESS_DENIES, MANAGED]],
    [
      "malformed input under a Bash deny",
      { call: MALFORMED, sets: [ruleSet("baseline", { deny: ["Bash"] })] },
      "deny",
      "rule",
      [],
    ],
    [
      "a version ask",
      { call: bash("git status"), sets: [statusAllow], versionOk: false },
      "ask",
      "version",
      [UNLESS_DENIES, VERSION_NOTE, MANAGED],
    ],
    [
      "an unknown version with a mod allow on a non-Bash call",
      { call: READ, sets: [readAllow], versionOk: undefined },
      "allow",
      "claude-code",
      [...CC_NOTES, VERSION_NOTE, MANAGED],
    ],
    [
      "a ceiling deny",
      { call: bash("npm install"), ceiling: "deny" },
      "deny",
      "ceiling",
      [CEILING_NOTE],
    ],
    [
      "a subagent's Bash",
      { call: bash("git push", "a1"), agent: true },
      "deny",
      "subagent-bash",
      [APPROX_AGENT],
    ],
    [
      "an invalid config",
      { call: bash("npm install"), configOk: false },
      "ask",
      "bash-downgrade",
      [UNLESS_DENIES, MANAGED, CONFIG_INVALID],
    ],
    [
      "every note at once",
      { call: { ...EDIT, agentId: "a1" }, agent: true, versionOk: false, configOk: false },
      "allow",
      "claude-code",
      [APPROX_AGENT, ...CC_NOTES, VERSION_NOTE, MANAGED, CONFIG_INVALID],
    ],
  ])("explains %s", (_name, scenario, verdict, source, notes) => {
    const { d, text } = explain(scenario);
    expect(d.verdict).toBe(verdict);
    expect(d.source).toBe(source);
    expect(notesIn(text)).toStrictEqual(notes);
  });

  it("prints a skipped allow rule with its profile and reason", () => {
    const sets = [ruleSet("baseline", { allow: ["Bash(gh issue edit *)"] })];
    const { d, text } = explain({ call: bash("gh issue edit 1 && rm -rf ."), sets });
    expect(d.source).toBe("bash-downgrade");
    expect(chainIn(text)).toStrictEqual([
      "  3 allow Bash(gh issue edit *) [baseline] skipped: command contains a Bash metacharacter",
    ]);
  });

  it("prints only the first of two matching denies", () => {
    const sets = [pushDeny, ruleSet("p", { deny: ["Bash(git push *)"] })];
    const { text } = explain({ call: bash("git push origin"), sets });
    expect(chainIn(text)).toStrictEqual(["  3 deny Bash(git push *) [baseline]"]);
  });

  it("prints a guard deny exactly, with a one-entry chain", () => {
    const { d, text } = explain({ call: EDIT, guards: [denyGuard] });
    expect(d).toMatchObject({ verdict: "deny", source: "guard" });
    expect(chainIn(text)).toStrictEqual(["  2 deny this path is protected"]);
    expect(notesIn(text)).toStrictEqual([]);
  });

  it("prints every field of the decision", () => {
    const { text } = explain({ call: bash("git push origin"), sets: [pushAsk] });
    expect(text).toBe(
      [
        "verdict: ask",
        "source: rule",
        "rule: Bash(git push *)",
        "profile: baseline",
        "message: mode-gate: ask by rule Bash(git push *) (baseline)",
        "chain:",
        "  3 ask Bash(git push *) [baseline]",
        "notes:",
        `  - ${UNLESS_DENIES}`,
        `  - ${MANAGED}`,
      ].join("\n"),
    );
  });

  it("prints a dash for an absent message", () => {
    expect(
      explainText(
        { verdict: "allow", source: "claude-code" },
        {
          mode: "mod",
          configOk: true,
          headless: false,
          versionOk: true,
          agent: false,
        },
      ),
    ).toContain("\nmessage: -\n");
  });
});

describe("explainText headless", () => {
  const headless = (s: Scenario): Scenario => ({ headless: true, ...s });

  it.each<[string, Scenario, Source, string[]]>([
    ["a rule ask", { call: bash("git push origin"), sets: [pushAsk] }, "rule", [APPROX_HEADLESS]],
    ["a deny rule", { call: bash("git push origin"), sets: [pushDeny] }, "rule", []],
    ["a guard deny", { call: EDIT, guards: [denyGuard] }, "guard", []],
    ["a guard ask", { call: EDIT, guards: [askGuard] }, "guard", [APPROX_HEADLESS]],
    ["a Bash downgrade", { call: bash("npm install") }, "bash-downgrade", [APPROX_HEADLESS]],
    ["malformed input", { call: MALFORMED }, "malformed", [APPROX_HEADLESS]],
    [
      "a version ask",
      { call: bash("git status"), sets: [statusAllow], versionOk: false },
      "version",
      [APPROX_HEADLESS, VERSION_NOTE],
    ],
    ["a subagent's Bash", { call: bash("git push", "a1") }, "subagent-bash", []],
    [
      "a subagent's Bash with --agent",
      { call: bash("git push", "a1"), agent: true },
      "subagent-bash",
      [APPROX_AGENT],
    ],
    ["a ceiling deny", { call: bash("npm install"), ceiling: "deny" }, "ceiling", [CEILING_NOTE]],
  ])("explains %s as a deny", (_name, scenario, source, notes) => {
    const { d, text } = explain(headless(scenario));
    expect(d.verdict).toBe("deny");
    expect(d.source).toBe(source);
    expect(notesIn(text)).toStrictEqual(notes);
  });

  it("flags a converted guard ask by its last chain entry", () => {
    const { d } = explain(headless({ call: EDIT, guards: [askGuard] }));
    expect(d.chain?.at(-1)?.cls).toBe("ask");
  });

  it("gives the version ask's empty chain a dash", () => {
    const { d, text } = explain(
      headless({ call: bash("git status"), sets: [statusAllow], versionOk: false }),
    );
    expect(d.chain).toStrictEqual([]);
    expect(text).toContain("\nchain: -\n");
  });

  it("flags a converted ask in native mode", () => {
    const { d, text } = explain(headless({ call: EDIT, guards: [askGuard], mode: "native" }));
    expect(d).toMatchObject({ verdict: "deny", source: "guard" });
    expect(notesIn(text)).toStrictEqual([APPROX_HEADLESS, NATIVE]);
  });

  it("flags no conversion for a guard deny in native mode", () => {
    const { text } = explain(headless({ call: EDIT, guards: [denyGuard], mode: "native" }));
    expect(notesIn(text)).toStrictEqual([NATIVE]);
  });
});

describe("explainText native", () => {
  it("keeps Claude Code's Bash allow and notes the native base last", () => {
    const { d, text } = explain({ call: bash("npm install"), mode: "native" });
    expect(d).toMatchObject({ verdict: "allow", source: "claude-code" });
    expect(notesIn(text)).toStrictEqual([...CC_NOTES, MANAGED, NATIVE]);
    expect(text).toContain("\nchain: -\n");
  });

  it("names Claude Code's ask rules among the asks a profile allow cannot lift", () => {
    const { d, text } = explain({ call: READ, sets: [readAllow], mode: "native" });
    expect(d).toMatchObject({ verdict: "allow", source: "rule" });
    expect(notesIn(text)).toStrictEqual([ALLOW_NOTE_NATIVE, MANAGED, NATIVE]);
  });

  it("keeps the plain deny note on a profile ask", () => {
    const { text } = explain({ call: bash("git push origin"), sets: [pushAsk], mode: "native" });
    expect(notesIn(text)).toStrictEqual([UNLESS_DENIES, MANAGED, NATIVE]);
  });
});

describe("explainText fixtures", () => {
  const empty: RuleSet = { name: "baseline", allow: [], ask: [], deny: [] };
  const gate = withConfig(undefined, okResult({ baseline: empty, profiles: {} }));

  // The deps the live hooks build, from the same helpers.
  function depsFor(g: LoadedGate, guards: GuardResult[]): GateDeps {
    return {
      effectiveSet: (call) => effectiveSet(effectiveInput(g, call.agentId)),
      dropAllows,
      guards,
      redirectHint: (command) => redirectHint(command, {}),
      availableProfiles: (call) => availableProfiles(g, call.agentId),
    };
  }

  function run(call: Call, g: LoadedGate, guards: GuardResult[], agent: boolean): string {
    const d = gateDecision({
      call,
      claude: { decision: "allow" },
      mode: "mod",
      versionOk: true,
      headless: false,
      withChain: true,
      deps: depsFor(g, guards),
    });
    return explainText(d, { mode: "mod", configOk: true, headless: false, versionOk: true, agent });
  }

  it("prints the pinned Bash explain output", () => {
    const pinned = readFileSync("tests/fixtures/readme-gate-explain-bash.txt", "utf8");
    expect(run(bash("npm install"), gate, [], false)).toBe(pinned);
  });

  it("prints the pinned settings.json explain output", () => {
    const call = ws("edit_file", { file_path: ".claude/settings.json" });
    const hit = hitOf(call);
    expect(hit).toBeDefined();
    const guards = hit === undefined ? [] : [hit.result];
    const pinned = readFileSync("tests/fixtures/readme-gate-explain-json.txt", "utf8");
    expect(run(call, gate, guards, false)).toBe(pinned);
  });

  it("prints the pinned --agent explain output", () => {
    const parsed = parseExplainArgs("--agent a1 Bash git status");
    if (!("call" in parsed)) throw new Error(parsed.usage);
    const stripped = { ...gate, assignments: {}, pending: {} };
    const pinned = readFileSync("tests/fixtures/readme-gate-explain-agent.txt", "utf8");
    expect(run(parsed.call, stripped, [], true)).toBe(pinned);
  });
});
