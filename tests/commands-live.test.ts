import { describe, expect, it } from "vitest";
import { availableProfiles, dropAllows, effectiveSet, withConfig } from "../plugin/hooks/commands";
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

describe("effectiveSet: main session", () => {
  it("gives the baseline plus the active profiles in active order", () => {
    expect(effectiveSet(gate(["git-write"]), undefined)).toStrictEqual([
      baseline(config),
      gitWrite,
    ]);
    expect(effectiveSet(gate(["review", "git-write"]), undefined)).toStrictEqual([
      baseline(config),
      review,
      gitWrite,
    ]);
  });

  it("skips an active name the config does not define", () => {
    expect(effectiveSet(gate(["gone", "git-write"]), undefined)).toStrictEqual([
      baseline(config),
      gitWrite,
    ]);
  });

  it("skips an active name that only resolves through the prototype chain", () => {
    expect(effectiveSet(gate(["constructor"]), undefined)).toStrictEqual([baseline(config)]);
  });

  it("gives only the empty baseline for a failed load", () => {
    expect(effectiveSet(gate(["git-write"], failed), undefined)).toStrictEqual([emptyBaseline]);
  });

  it("gives the empty baseline for a not-set-up load", () => {
    expect(effectiveSet(gate([], notSetUpResult()), undefined)).toStrictEqual([emptyBaseline]);
  });
});

describe("effectiveSet: subagent", () => {
  it("keeps the baseline in full, its allow list included", () => {
    const [first] = effectiveSet(gate(["git-write"]), "a1");
    expect(first).toStrictEqual(baseline(config));
    expect(first?.allow).not.toHaveLength(0);
  });

  it("drops each active profile's allow list and keeps ask and deny", () => {
    expect(effectiveSet(gate(["review", "git-write"]), "a1")).toStrictEqual([
      baseline(config),
      { ...review, allow: [] },
      { ...gitWrite, allow: [] },
    ]);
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
