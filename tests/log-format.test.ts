import { describe, expect, it } from "vitest";
import { bandText } from "../plugin/hooks/log-format";

type BandInput = Parameters<typeof bandText>[0];

const SUFFIX = " (version check failed)";

const bases: [string, Omit<BandInput, "versionOk">, string][] = [
  ["unset", { config: "unset", active: [] }, "mode-gate: config not loaded yet"],
  ["not set up", { config: "notSetUp", active: [] }, "mode-gate: not set up — run /gate-setup"],
  ["failed", { config: "failed", active: [] }, "mode-gate: baseline (config invalid)"],
  ["ok, no profile", { config: "ok", active: [] }, "mode-gate: baseline"],
  ["ok, one profile", { config: "ok", active: ["git-write"] }, "mode-gate: baseline + git-write"],
  ["ok, two profiles", { config: "ok", active: ["b", "a"] }, "mode-gate: baseline + b, a"],
];

describe("bandText", () => {
  it.each(bases)("draws %s with the version check passed", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: true })).toBe(text);
  });

  it.each(bases)("adds the suffix to %s when versionOk is false", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: false })).toBe(text + SUFFIX);
  });

  it.each(bases)("adds the suffix to %s when versionOk is undefined", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: undefined })).toBe(text + SUFFIX);
  });

  it("keeps the unset text neutral", () => {
    const text = bandText({ config: "unset", active: [], versionOk: true });
    expect(text).not.toContain("baseline");
    expect(text).not.toContain("(config invalid)");
    expect(text).not.toContain("not set up");
  });
});
