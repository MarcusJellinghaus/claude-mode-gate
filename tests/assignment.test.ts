import { describe, expect, it } from "vitest";
import {
  checkAssignment,
  effectiveSet,
  parseAssignmentMarker,
  revoke,
} from "../plugin/hooks/assignment";
import { parseRule } from "../plugin/hooks/config";
import { decide } from "../plugin/hooks/policy";
import type { Decision, Profile, Rule, RuleSet } from "../plugin/hooks/policy";

const profile = (name: string, delegable: boolean): Profile => ({
  name,
  description: `${name} profile`,
  delegable,
  allow: [],
  ask: [],
  deny: [],
});

const profiles: Record<string, Profile> = {
  "git-write": profile("git-write", true),
  issues: profile("issues", true),
  admin: profile("admin", false),
};

describe("parseAssignmentMarker", () => {
  it.each<[string, unknown, string[]]>([
    [
      "names in the first line",
      "mode-gate-profiles: git-write, issues\nDo the thing",
      ["git-write", "issues"],
    ],
    ["odd spacing", "mode-gate-profiles:a ,  b", ["a", "b"]],
    ["a CRLF line end", "mode-gate-profiles: a\r\nrest", ["a"]],
    ["the marker on a later line", "Do the thing\nmode-gate-profiles: a", []],
    ["an empty marker", "mode-gate-profiles:", []],
    ["a marker of empty entries", "mode-gate-profiles: , ,", []],
    ["no marker", "Do the thing", []],
    ["an undefined prompt", undefined, []],
    ["a null prompt", null, []],
    ["a number prompt", 42, []],
    ["an object prompt", {}, []],
    ["empty entries and duplicates", "mode-gate-profiles: a,,a, b", ["a", "b"]],
  ])("reads %s", (_case, prompt, expected) => {
    expect(parseAssignmentMarker(prompt)).toEqual(expected);
  });
});

describe("checkAssignment", () => {
  const none = { notHeld: [], nonDelegable: [], unknown: [] };

  it.each<[string, string[], string[], object]>([
    ["a name not held", ["git-write"], [], { ...none, notHeld: ["git-write"] }],
    ["a held non-delegable name", ["admin"], ["admin"], { ...none, nonDelegable: ["admin"] }],
    ["an unknown name", ["nope"], ["nope"], { ...none, unknown: ["nope"] }],
    [
      "inherited object keys",
      ["__proto__", "constructor", "toString"],
      [],
      { ...none, unknown: ["__proto__", "constructor", "toString"] },
    ],
    ["an unknown name not held", ["nope"], [], { ...none, unknown: ["nope"] }],
    ["a non-delegable name not held", ["admin"], [], { ...none, nonDelegable: ["admin"] }],
    ["a valid request", ["git-write", "issues"], ["git-write", "issues"], none],
    ["an empty request", [], ["git-write"], none],
  ])("sorts %s", (_case, requested, held, expected) => {
    expect(checkAssignment(requested, held, profiles)).toEqual(expected);
  });
});

function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

const ruled = (
  name: string,
  lists: { allow?: string[]; ask?: string[]; deny?: string[] },
): Profile => ({
  name,
  description: `${name} profile`,
  delegable: true,
  allow: (lists.allow ?? []).map(rule),
  ask: (lists.ask ?? []).map(rule),
  deny: (lists.deny ?? []).map(rule),
});

const baseline: RuleSet = { name: "baseline", allow: [rule("Grep")], ask: [], deny: [] };
const lister = ruled("lister", { allow: ["Bash(ls:*)"] });
const writer = ruled("writer", { allow: ["Bash(git push:*)", "Bash(rm:*)"] });
const locked = ruled("locked", {
  allow: ["Read"],
  ask: ["Bash(git push:*)"],
  deny: ["Bash(rm:*)"],
});
const ruledProfiles: Record<string, Profile> = { lister, writer, locked };

function judge(sets: RuleSet[], toolName: string, input: unknown = {}): Decision {
  return decide({
    call: { toolName, input },
    sets,
    guards: [],
    claude: { decision: "ask" },
    mode: "mod",
  });
}

const bash = (sets: RuleSet[], command: string): Decision => judge(sets, "Bash", { command });

const allowRaws = (sets: RuleSet[]): string[] =>
  sets.flatMap((set) => set.allow.map((r) => `${set.name}:${r.raw}`));

describe("effectiveSet", () => {
  it("gives the main session the baseline plus the defined active profiles in order", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["locked", "nope", "constructor", "lister"],
    });
    expect(sets).toEqual([baseline, locked, lister]);
  });

  it("gives a bound agent its assigned profile in full", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["lister"],
      assigned: ["lister"],
    });
    expect(sets).toEqual([baseline, lister]);
    expect(bash(sets, "ls -la")).toMatchObject({ verdict: "allow", profile: "lister" });
  });

  it("gives an unbound agent the active profiles without their allow lists", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["lister", "locked"],
      assigned: [],
    });
    expect(sets).toEqual([
      baseline,
      { name: "lister", allow: [], ask: [], deny: [] },
      { name: "locked", allow: [], ask: locked.ask, deny: locked.deny },
    ]);
    expect(judge(sets, "Grep")).toMatchObject({ verdict: "allow", profile: "baseline" });
  });

  it("reports an inherited deny under its profile name", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["locked"],
      assigned: [],
    });
    expect(bash(sets, "rm -rf x")).toMatchObject({ verdict: "deny", profile: "locked" });
  });

  it("never applies the allow list of an active profile that is not assigned", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["lister", "locked"],
      assigned: ["locked"],
    });
    expect(bash(sets, "ls -la").verdict).not.toBe("allow");
    const unbound = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["locked"],
      assigned: [],
    });
    expect(judge(unbound, "Read").verdict).not.toBe("allow");
  });

  it.each<[string, string, string]>([
    ["an inherited deny", "rm x", "deny"],
    ["an inherited ask", "git push origin", "ask"],
  ])("does not let an assigned allow beat %s", (_case, command, verdict) => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["writer", "locked"],
      assigned: ["writer"],
    });
    expect(bash(sets, command)).toMatchObject({ verdict, source: "rule", profile: "locked" });
  });

  it("lists a profile both assigned and active once", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: ["lister", "locked"],
      assigned: ["lister"],
    });
    expect(sets.filter((set) => set.name === "lister")).toHaveLength(1);
  });

  it("does not apply an assigned name that is no longer active", () => {
    const sets = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active: [],
      assigned: ["lister"],
    });
    expect(sets).toEqual([baseline]);
    expect(bash(sets, "ls -la").verdict).not.toBe("allow");
  });

  it("only narrows for nested agents", () => {
    const active = ["lister", "writer", "locked"];
    const child = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active,
      assigned: ["lister", "writer"],
    });
    const grandchild = effectiveSet({
      baseline,
      profiles: ruledProfiles,
      active,
      assigned: ["lister"],
    });
    const wider = allowRaws(child);
    expect(allowRaws(grandchild).every((raw) => wider.includes(raw))).toBe(true);
    expect(allowRaws(grandchild).length).toBeLessThan(wider.length);
  });
});

interface Gate {
  active: string[];
  assignments?: Record<string, { parent: string; profiles: string[] }>;
  pending?: Record<string, { requested: string[]; caller: string }>;
}

describe("revoke", () => {
  const gate: Gate = {
    active: ["a", "b"],
    assignments: {
      child: { parent: "main", profiles: ["a", "b"] },
      grandchild: { parent: "child", profiles: ["a"] },
      other: { parent: "main", profiles: ["b"] },
    },
    pending: {
      emptied: { requested: ["a"], caller: "main" },
      shrunk: { requested: ["a", "b"], caller: "child" },
      untouched: { requested: ["b"], caller: "main" },
      alreadyEmpty: { requested: [], caller: "main" },
    },
  };

  it("removes the names from every assignment, child and grandchild alike", () => {
    expect(revoke(gate, ["a"]).assignments).toEqual({
      child: { parent: "main", profiles: ["b"] },
      grandchild: { parent: "child", profiles: [] },
      other: { parent: "main", profiles: ["b"] },
    });
  });

  it("removes the names from pending requests and drops a record the removal emptied", () => {
    expect(revoke(gate, ["a"]).pending).toEqual({
      shrunk: { requested: ["b"], caller: "child" },
      untouched: { requested: ["b"], caller: "main" },
      alreadyEmpty: { requested: [], caller: "main" },
    });
  });

  it("keeps the other gate fields and does not change its input", () => {
    const before = structuredClone(gate);
    const after = revoke(gate, ["a"]);
    expect(after.active).toBe(gate.active);
    expect(after.pending?.["untouched"]).toBe(gate.pending?.["untouched"]);
    expect(gate).toEqual(before);
  });

  it.each<[string, string[]]>([
    ["empty names", []],
    ["names no entry holds", ["zzz"]],
  ])("returns the identical gate for %s", (_case, names) => {
    expect(revoke(gate, names)).toBe(gate);
  });

  it.each<[string, Gate]>([
    ["no assignments or pending", { active: ["a"] }],
    [
      "only assignments",
      { active: ["a"], assignments: { x: { parent: "main", profiles: ["b"] } } },
    ],
    ["only pending", { active: ["a"], pending: { x: { requested: [], caller: "main" } } }],
  ])("returns the identical gate with %s", (_case, input) => {
    expect(revoke(input, ["a"])).toBe(input);
  });

  it("adds no map the gate did not have", () => {
    const input: Gate = {
      active: ["a"],
      assignments: { x: { parent: "main", profiles: ["a"] } },
    };
    expect(revoke(input, ["a"])).toEqual({
      active: ["a"],
      assignments: { x: { parent: "main", profiles: [] } },
    });
  });

  it("keeps an entry whose list is not an array as it is", () => {
    const odd = "a" as unknown as string[];
    const assignment = { parent: "main", profiles: odd };
    const request = { requested: odd, caller: "main" };
    const input: Gate = {
      active: ["a"],
      assignments: { odd: assignment, x: { parent: "main", profiles: ["a"] } },
      pending: { odd: request },
    };
    const after = revoke(input, ["a"]);
    expect(after.assignments?.["odd"]).toBe(assignment);
    expect(after.pending?.["odd"]).toBe(request);
  });
});
