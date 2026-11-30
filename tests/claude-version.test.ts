import { describe, expect, it } from "vitest";
import { atLeast, floorOf, launcherVerdict, parseVersion } from "../scripts/claude-version.mjs";

describe("parseVersion", () => {
  it.each([
    ["2.1.326", [2, 1, 326]],
    ["2.1.326-dev", [2, 1, 326]],
    ["2.1.326-dev.20260920.t101500.sha1a2b3c4", [2, 1, 326]],
    ["2.1", undefined],
    ["abc", undefined],
    ["2.1.326x", undefined],
    ["", undefined],
    [undefined, undefined],
  ])("parses %j as %j", (text, expected) => {
    expect(parseVersion(text)).toEqual(expected);
  });
});

describe("atLeast", () => {
  it.each([
    ["2.1.326", "2.1.326", true],
    ["2.1.327", "2.1.326", true],
    ["2.2.0", "2.1.326", true],
    ["3.0.0", "2.1.326", true],
    ["2.1.325", "2.1.326", false],
    ["2.0.999", "2.1.326", false],
    ["1.9.999", "2.1.326", false],
    ["2.1.1000", "2.1.326", true],
    ["2.1.99", "2.1.100", false],
    ["2.1.326-dev", "2.1.326", true],
    ["2.1.325-dev", "2.1.326", false],
    ["abc", "2.1.326", false],
    ["2.1.326", "abc", false],
  ])("%s >= %s is %s", (version, floor, expected) => {
    expect(atLeast(version, floor)).toBe(expected);
  });
});

describe("floorOf", () => {
  it("reads the floor from an exact >=X.Y.Z range", () => {
    expect(floorOf({ "claude-code": ">=2.1.326" })).toBe("2.1.326");
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["an empty object", {}],
    ["a number value", { "claude-code": 2 }],
    ["a space after >=", { "claude-code": ">= 2.1.326" }],
    ["a two-part version", { "claude-code": ">=2.1" }],
    ["an upper bound", { "claude-code": "<2.1.326" }],
    ["a bounded range", { "claude-code": ">=2.1.326 <3.0.0" }],
    ["an alternative", { "claude-code": ">=2.1.326 || >=3.0.0" }],
    ["an exact version", { "claude-code": "2.1.326" }],
  ])("returns undefined for %s", (_name, engines) => {
    expect(floorOf(engines)).toBeUndefined();
  });
});

describe("launcherVerdict", () => {
  const floor = "2.1.326";
  const pin = "2.1.332";
  const notFound = `WARNING: Claude Code not found. mode-gate needs ${floor} or newer. Fix: claude install ${pin}`;
  const unsupported = (have: string) =>
    `WARNING: Claude Code ${have} is not supported: mode-gate needs ${floor} or newer. Fix: claude install ${pin}`;
  const unreadable =
    "WARNING: cannot read the supported Claude Code versions from plugin.json and package.json.";

  it.each([
    ["absent", undefined, notFound, true],
    ["empty", "", notFound, true],
    ["below the floor", "2.1.300", unsupported("2.1.300"), true],
    ["unparsable", "abc", unsupported("abc"), true],
    ["the floor", "2.1.326", undefined, false],
    ["between floor and pin", "2.1.330", undefined, false],
    ["the pin", "2.1.332", undefined, false],
    [
      "above the pin",
      "2.1.333",
      `Note: Claude Code 2.1.333 is newer than ${pin}, the version mode-gate is tested on.`,
      false,
    ],
  ])("gives the verdict for a version %s", (_name, have, message, pause) => {
    expect(launcherVerdict(have, floor, pin)).toEqual({ message, pause });
  });

  it.each([
    ["no floor", undefined, pin],
    ["no pin", floor, undefined],
    ["an unparsable pin", floor, "abc"],
  ])("pauses with the unreadable warning for %s", (_name, f, p) => {
    expect(launcherVerdict("2.1.330", f, p)).toEqual({ message: unreadable, pause: true });
  });
});
