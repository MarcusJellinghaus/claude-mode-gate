import { describe, expect, it } from "vitest";
import { builtinProfiles } from "../plugin/hooks/builtin-profiles";
import { parseRule } from "../plugin/hooks/config";

const builtinRules = Object.values(builtinProfiles).flatMap((p) => [
  ...p.allow,
  ...p.ask,
  ...p.deny,
]);

describe("built-in profiles", () => {
  it("are exactly git-write", () => {
    expect(Object.keys(builtinProfiles)).toStrictEqual(["git-write"]);
  });

  it.each(Object.entries(builtinProfiles))("%s has the profile keys and empty lists", (_, p) => {
    expect(Object.keys(p).sort()).toStrictEqual(
      ["allow", "ask", "delegable", "deny", "description"].sort(),
    );
    expect(p).not.toHaveProperty("name");
    expect(p.description).not.toBe("");
    expect([p.allow, p.ask, p.deny]).toStrictEqual([[], [], []]);
  });

  it("have only rules that parse", () => {
    for (const raw of builtinRules) expect(parseRule(raw).ok).toBe(true);
  });
});
