import { describe, expect, it } from "vitest";
import { effectiveSet } from "../plugin/hooks/assignment";
import {
  assignmentDenyText,
  availableProfiles,
  bindAssignment,
  dropAllows,
  effectiveInput,
  heldBy,
  isAgentCall,
  promptOf,
  recordPending,
  switchedOff,
  withConfig,
} from "../plugin/hooks/commands";
import type { GateState } from "../plugin/hooks/commands";
import { parseRule } from "../plugin/hooks/config";
import type { LoadResult } from "../plugin/hooks/config";
import type { Profile, Rule, RuleSet } from "../plugin/hooks/policy";
import { failedResult, gitWrite, notSetUpResult, okResult } from "./commands-fixtures";

function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

const review: Profile = {
  ...gitWrite,
  name: "review",
  allow: [rule("Bash(gh pr view *)")],
  ask: [rule("Bash(gh pr merge *)")],
  deny: [rule("Bash(gh repo delete *)")],
};

const config = okResult({ profiles: { "git-write": gitWrite, review } });
const baseline = (result: LoadResult): RuleSet => {
  if (!result.ok) return result.baseline;
  return result.config.baseline;
};
const emptyBaseline: RuleSet = { name: "baseline", allow: [], ask: [], deny: [] };
const failed = failedResult({
  errors: [{ severity: "error", source: "user", path: "", message: "bad" }],
});

const gate = (active: string[], result: LoadResult = config) =>
  withConfig({ active, started: true }, result);

const bound = (assignments: NonNullable<GateState["assignments"]>) =>
  withConfig({ active: ["git-write", "review"], started: true, assignments }, config);

describe("heldBy", () => {
  const g = bound({ "agent-1": { parent: "main", profiles: ["review"] } });

  it("gives the main session's active profiles when there is no agent id", () => {
    expect(heldBy(g, undefined)).toStrictEqual(["git-write", "review"]);
  });

  it("gives a bound agent its assigned profiles", () => {
    expect(heldBy(g, "agent-1")).toStrictEqual(["review"]);
  });

  it("gives nothing to an unbound agent id", () => {
    expect(heldBy(g, "agent-2")).toStrictEqual([]);
  });

  it("gives nothing to an empty agent id", () => {
    expect(heldBy(g, "")).toStrictEqual([]);
  });

  it("gives an agent whose id is main nothing, never the main session's profiles", () => {
    expect(heldBy(g, "main")).toStrictEqual([]);
  });

  it("gives nothing for a malformed entry", () => {
    const malformed = { parent: "main", profiles: "review" } as unknown as {
      parent: string;
      profiles: string[];
    };
    expect(heldBy(bound({ "agent-1": malformed }), "agent-1")).toStrictEqual([]);
  });

  it("gives nothing for an id that only resolves through the prototype chain", () => {
    expect(heldBy(g, "__proto__")).toStrictEqual([]);
    expect(heldBy(gate(["git-write"]), "constructor")).toStrictEqual([]);
  });
});

describe("effectiveInput", () => {
  it("gives the main session no assigned key", () => {
    const input = effectiveInput(gate(["git-write"]), undefined);
    expect(input).toStrictEqual({
      baseline: baseline(config),
      profiles: { "git-write": gitWrite, review },
      active: ["git-write"],
    });
    expect(input).not.toHaveProperty("assigned");
  });

  it("gives an unbound agent an empty assignment, never the main session's allow lists", () => {
    const input = effectiveInput(gate(["review", "git-write"]), "a1");
    expect(input.assigned).toStrictEqual([]);
    const inherited = ({ name, ask, deny }: Profile): RuleSet => ({ name, allow: [], ask, deny });
    expect(effectiveSet(input)).toStrictEqual([
      baseline(config),
      inherited(review),
      inherited(gitWrite),
    ]);
  });

  it("gives a bound agent its profiles as assigned", () => {
    const g = bound({ "agent-1": { parent: "main", profiles: ["review"] } });
    expect(effectiveInput(g, "agent-1").assigned).toStrictEqual(["review"]);
  });

  it("gives the empty baseline and no profiles for a failed load", () => {
    const input = effectiveInput(gate(["git-write"], failed), undefined);
    expect(input).toStrictEqual({ baseline: emptyBaseline, profiles: {}, active: ["git-write"] });
  });

  it("gives the empty baseline for a not-set-up load", () => {
    expect(effectiveInput(gate([], notSetUpResult()), undefined).baseline).toStrictEqual(
      emptyBaseline,
    );
  });
});

describe("dropAllows", () => {
  it("empties every allow list and keeps the rest equal", () => {
    expect(dropAllows([gitWrite, review])).toStrictEqual([
      { ...gitWrite, allow: [] },
      { ...review, allow: [] },
    ]);
  });

  it("does not mutate its input", () => {
    const input = [structuredClone(review)];
    const result = dropAllows(input);
    expect(input).toStrictEqual([review]);
    expect(result[0]).not.toBe(input[0]);
  });
});

describe("availableProfiles", () => {
  it("lists the defined profiles not switched on in the main session", () => {
    expect(availableProfiles(gate(["git-write"]), undefined)).toStrictEqual([review]);
    expect(availableProfiles(gate([]), undefined)).toStrictEqual([gitWrite, review]);
  });

  it("gives nothing for a failed load", () => {
    expect(availableProfiles(gate([], failed), undefined)).toStrictEqual([]);
  });
});

describe("availableProfiles for a subagent", () => {
  const solo: Profile = { ...gitWrite, name: "solo", delegable: false };
  const withSolo = okResult({ profiles: { "git-write": gitWrite, review, solo } });
  type Assignments = NonNullable<GateState["assignments"]>;
  const tree = (
    assignments: Assignments,
    active = ["git-write", "review"],
    result: LoadResult = withSolo,
  ) => withConfig({ active, started: true, assignments }, result);

  it("gives nothing to an unbound subagent", () => {
    expect(availableProfiles(gate(["git-write"]), "a1")).toStrictEqual([]);
    expect(availableProfiles(tree({ b1: { parent: "main", profiles: [] } }), "a1")).toStrictEqual(
      [],
    );
  });

  it("offers a child of the main session the active delegable profiles plus the others", () => {
    const g = tree({ a1: { parent: "main", profiles: [] } }, ["review"]);
    expect(availableProfiles(g, "a1")).toStrictEqual([review, solo]);
  });

  it("does not offer a profile the child already holds", () => {
    const g = tree({ a1: { parent: "main", profiles: ["review"] } });
    expect(availableProfiles(g, "a1")).toStrictEqual([gitWrite, solo]);
  });

  it("offers a child of a bound agent that agent's profiles minus its own", () => {
    const g = tree({
      p1: { parent: "main", profiles: ["git-write", "review"] },
      c1: { parent: "p1", profiles: ["git-write"] },
    });
    expect(availableProfiles(g, "c1")).toStrictEqual([review, solo]);
  });

  it("offers a child of a bound agent named main that agent's profiles, not the active ones", () => {
    const g = tree({
      main: { parent: "main", profiles: ["review"] },
      c1: { parent: "main", profiles: [] },
    });
    expect(availableProfiles(g, "c1")).toStrictEqual([review, solo]);
  });

  it("offers a child of an unbound agent only the non-delegable profiles", () => {
    const g = tree({ c1: { parent: "p9", profiles: [] } });
    expect(availableProfiles(g, "c1")).toStrictEqual([solo]);
  });

  it("gives nothing for a failed load", () => {
    const g = tree({ a1: { parent: "main", profiles: [] } }, ["review"], failed);
    expect(availableProfiles(g, "a1")).toStrictEqual([]);
  });
});

describe("isAgentCall", () => {
  it.each(["Agent", "Task"])("counts %s", (name) => {
    expect(isAgentCall(name)).toBe(true);
  });

  it.each(["TaskCreate", "TaskGet", "agent", undefined, 42])("does not count %s", (name) => {
    expect(isAgentCall(name)).toBe(false);
  });
});

describe("promptOf", () => {
  it("gives the value of an own prompt entry", () => {
    expect(promptOf({ prompt: "do it", description: "d" })).toBe("do it");
  });

  it.each([null, "prompt", 42, undefined])("gives undefined for %s", (input) => {
    expect(promptOf(input)).toBeUndefined();
  });

  it("gives undefined for an object without an own prompt", () => {
    expect(promptOf({ description: "d" })).toBeUndefined();
    expect(promptOf(Object.create({ prompt: "inherited" }))).toBeUndefined();
  });
});

describe("recordPending", () => {
  const record = { requested: ["review"], caller: "main" };

  it("adds a record under the tool_use_id", () => {
    const g: GateState = { active: ["review"], started: true };
    expect(recordPending(g, "t1", ["review"], "main")).toStrictEqual({
      ...g,
      pending: { t1: record },
    });
  });

  it("keeps the other records", () => {
    const g: GateState = { active: [], started: true, pending: { t0: record } };
    expect(recordPending(g, "t1", [], "a1").pending).toStrictEqual({
      t0: record,
      t1: { requested: [], caller: "a1" },
    });
  });

  it("keeps an existing record and returns the identical gate", () => {
    const g: GateState = { active: [], started: true, pending: { t1: record } };
    expect(recordPending(g, "t1", [], "a1")).toBe(g);
  });

  it("starts a fresh gate for an undefined one", () => {
    expect(recordPending(undefined, "t1", ["review"], "main")).toStrictEqual({
      active: [],
      started: false,
      pending: { t1: record },
    });
  });

  it("stores __proto__ as an own key", () => {
    const pending = recordPending(undefined, "__proto__", ["review"], "main").pending ?? {};
    expect(Object.hasOwn(pending, "__proto__")).toBe(true);
    expect(Object.entries(pending)).toStrictEqual([["__proto__", record]]);
  });
});

describe("assignmentDenyText", () => {
  const none = { notHeld: [], nonDelegable: [], unknown: [] };
  const NON_DELEGABLE =
    "not delegable: solo, lone; only the main session can do this; hand the step back (the user may need /gate-on solo lone there)";

  it("gives undefined when every requested name is fine", () => {
    expect(assignmentDenyText(none, false, false)).toBeUndefined();
    expect(assignmentDenyText(none, true, true)).toBeUndefined();
  });

  it("names unknown profiles", () => {
    expect(assignmentDenyText({ ...none, unknown: ["x", "y"] }, false, false)).toBe(
      "unknown profiles: x, y",
    );
  });

  it("names non-delegable profiles and points to the main session", () => {
    expect(assignmentDenyText({ ...none, nonDelegable: ["solo", "lone"] }, true, false)).toBe(
      NON_DELEGABLE,
    );
  });

  it("tells an interactive main session the user can switch them on", () => {
    expect(assignmentDenyText({ ...none, notHeld: ["review", "git-write"] }, false, false)).toBe(
      "not active in this session: review, git-write (the user can switch them on with /gate-on)",
    );
  });

  it("does not suggest /gate-on to a headless main session", () => {
    expect(assignmentDenyText({ ...none, notHeld: ["review"] }, false, true)).toBe(
      "not active in this session: review",
    );
  });

  it("tells a subagent to report to its parent", () => {
    expect(assignmentDenyText({ ...none, notHeld: ["review"] }, true, true)).toBe(
      "not assigned to you: review; stop and report to your parent",
    );
  });

  it("joins all three lists in the order unknown, non-delegable, not held", () => {
    const found = { notHeld: ["review"], nonDelegable: ["solo", "lone"], unknown: ["x"] };
    expect(assignmentDenyText(found, true, false)).toBe(
      `unknown profiles: x. ${NON_DELEGABLE}. not assigned to you: review; stop and report to your parent`,
    );
  });
});

describe("bindAssignment", () => {
  const spawn = (more: Partial<Parameters<typeof bindAssignment>[1]> = {}) => ({
    toolUseId: "t1",
    agentId: "agent-t1",
    parentAgentId: undefined,
    resume: false,
    ...more,
  });
  const waiting = (
    record: { requested: string[]; caller: string },
    more: Partial<GateState> = {},
  ): GateState => ({
    active: ["git-write"],
    started: true,
    pending: { t1: record, t0: { requested: [], caller: "main" } },
    ...more,
  });

  it("binds the request the caller still holds and deletes the pending record", () => {
    const g = waiting({ requested: ["git-write", "review"], caller: "main" });
    expect(bindAssignment(g, spawn())).toStrictEqual({
      ...g,
      assignments: { "agent-t1": { parent: "main", profiles: ["git-write"] } },
      pending: { t0: { requested: [], caller: "main" } },
    });
  });

  it("binds an empty list for an empty request", () => {
    const g = waiting({ requested: [], caller: "main" });
    expect(bindAssignment(g, spawn()).assignments).toStrictEqual({
      "agent-t1": { parent: "main", profiles: [] },
    });
  });

  it("intersects a nested caller's request with its own profiles, not the active ones", () => {
    const g = waiting(
      { requested: ["git-write", "review"], caller: "a1" },
      { assignments: { a1: { parent: "main", profiles: ["review"] } } },
    );
    expect(bindAssignment(g, spawn({ parentAgentId: "a1" })).assignments).toStrictEqual({
      a1: { parent: "main", profiles: ["review"] },
      "agent-t1": { parent: "a1", profiles: ["review"] },
    });
  });

  it("binds an empty list when the stored request is not an array", () => {
    const malformed = { requested: "git-write", caller: "main" } as unknown as {
      requested: string[];
      caller: string;
    };
    expect(bindAssignment(waiting(malformed), spawn()).assignments).toStrictEqual({
      "agent-t1": { parent: "main", profiles: [] },
    });
  });

  const g = waiting({ requested: ["git-write"], caller: "main" });
  const refused: [string, GateState, ReturnType<typeof spawn>][] = [
    ["no agent id", g, spawn({ agentId: undefined })],
    ["an empty agent id", g, spawn({ agentId: "" })],
    ["an empty tool_use_id", g, spawn({ toolUseId: "" })],
    ["a resume", g, spawn({ resume: true })],
    ["no pending record", g, spawn({ toolUseId: "t9" })],
    ["a main record spawned under another agent", g, spawn({ parentAgentId: "x" })],
    ["an agent's record spawned from main", waiting({ requested: [], caller: "a1" }), spawn()],
    [
      "an existing assignment",
      waiting(
        { requested: ["git-write"], caller: "main" },
        { assignments: { "agent-t1": { parent: "main", profiles: [] } } },
      ),
      spawn(),
    ],
  ];
  for (const [name, before, input] of refused)
    it(`returns the identical gate for ${name}`, () => {
      expect(bindAssignment(before, input)).toBe(before);
    });

  it("gives a fresh state with nothing bound for an undefined gate", () => {
    expect(bindAssignment(undefined, spawn())).toStrictEqual({ active: [], started: false });
  });
});

describe("switchedOff", () => {
  const state = (active: string[]): GateState => ({ active, started: true });

  it("gives the names that left active, in their old order", () => {
    expect(switchedOff(state(["c", "a", "b"]), state(["a"]))).toStrictEqual(["c", "b"]);
  });

  it("gives nothing when active is unchanged", () => {
    expect(switchedOff(state(["a", "b"]), state(["a", "b"]))).toStrictEqual([]);
  });

  it("gives every name for an all-off", () => {
    expect(switchedOff(state(["a", "b"]), state([]))).toStrictEqual(["a", "b"]);
  });
});
