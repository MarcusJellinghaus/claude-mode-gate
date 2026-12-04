import { describe, expect, it } from "vitest";
import { checkAssignment, parseAssignmentMarker } from "../plugin/hooks/assignment";
import type { Profile } from "../plugin/hooks/policy";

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
