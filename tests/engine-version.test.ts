import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOR, versionPasses, versionWarning } from "../plugin/hooks/engine-version";

describe("versionPasses", () => {
  it.each([
    ["undefined", undefined, false],
    ["the pin", { version: "2.1.332", base: "2.1.332" }, true],
    ["the floor", { version: FLOOR, base: FLOOR }, true],
    ["one patch below the floor", { version: "2.1.325", base: "2.1.325" }, false],
    ["a newer minor", { version: "2.2.0" }, true],
    ["a newer major", { version: "3.0.0" }, true],
    ["a four-digit patch", { version: "2.1.1000" }, true],
    ["an older minor", { version: "2.0.999" }, false],
    ["an older major", { version: "1.9.999" }, false],
    [
      "a -dev build at the floor",
      { version: "2.1.326-dev.20260920.t101500.sha1a2b3c4", base: "2.1.326-dev" },
      true,
    ],
    [
      "a -dev build below the floor",
      { version: "2.1.325-dev.20260920.t101500.sha1a2b3c4", base: "2.1.325-dev" },
      false,
    ],
    ["no base, above the floor", { version: "2.1.330" }, true],
    ["no base, below the floor", { version: "2.1.300" }, false],
    ["a base that wins over the version", { version: "9.9.9", base: "2.1.0" }, false],
    ["letters", { version: "abc" }, false],
    ["two parts", { version: "2.1" }, false],
    ["a trailing letter", { version: "2.1.326x" }, false],
  ])("is %s for %s", (_name, found, expected) => {
    expect(versionPasses(found)).toBe(expected);
  });
});

describe("versionWarning", () => {
  it("names the running version and the floor", () => {
    const warning = versionWarning({ version: "2.1.300" });
    expect(warning).toContain("2.1.300");
    expect(warning).toContain(FLOOR);
  });

  it("names `unknown` when there is no version", () => {
    expect(versionWarning(undefined)).toContain("unknown");
  });

  it("starts with the plugin name", () => {
    expect(versionWarning(undefined)).toMatch(/^mode-gate: /);
  });
});

describe("FLOOR", () => {
  it("equals the floor plugin.json declares", () => {
    const plugin = JSON.parse(readFileSync("plugin/.claude-plugin/plugin.json", "utf8")) as {
      engines: Record<string, string>;
    };
    expect(plugin.engines["claude-code"]).toBe(`>=${FLOOR}`);
  });
});
