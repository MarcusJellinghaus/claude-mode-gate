import { describe, expect, it } from "vitest";
import { effectiveSet } from "../plugin/hooks/assignment";
import {
  availableProfiles,
  dropAllows,
  effectiveInput,
  heldBy,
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

  it("gives nothing for a subagent", () => {
    expect(availableProfiles(gate([]), "a1")).toStrictEqual([]);
  });

  it("gives nothing for a failed load", () => {
    expect(availableProfiles(gate([], failed), undefined)).toStrictEqual([]);
  });
});
