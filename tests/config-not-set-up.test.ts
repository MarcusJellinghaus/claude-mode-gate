import { describe, expect, it } from "vitest";
import { loadConfig } from "../plugin/hooks/config";
import type { LoadDeps } from "../plugin/hooks/config";
import { DEFAULT_CONFIG, fakeDeps, USER_CONFIG } from "./config-fixtures";

const HOME = { HOME: "/home/u" };
const PROJECT = "/repo/.mode-gate.json";
const VALID_PROJECT = JSON.stringify({ profiles: { p: { description: "d" } } });
const MISSING = "MODE_GATE_CONFIG names a missing file: create the file or unset MODE_GATE_CONFIG.";
const EMPTY_BASELINE = { name: "baseline", allow: [], ask: [], deny: [] };

const repoSet = (path: string): unknown[] => [
  expect.objectContaining({ severity: "warning", source: "env", path }),
];

const notSetUpRows: [string, Record<string, string>, Partial<LoadDeps>, unknown[]][] = [
  ["a missing default file", {}, { env: HOME }, []],
  ["a start profile", {}, { env: { ...HOME, MODE_GATE_PROFILES: "git-write" } }, []],
  [
    "invalid and unknown start profiles",
    {},
    { env: { ...HOME, MODE_GATE_PROFILES: "nope,Bad!" } },
    [],
  ],
  ["a valid project file", { [PROJECT]: VALID_PROJECT }, { env: HOME }, []],
  ["a malformed project file", { [PROJECT]: "{" }, { env: HOME }, []],
  [
    "a repo-set MODE_GATE_PROFILES",
    {},
    {
      env: { ...HOME, MODE_GATE_PROFILES: "git-write" },
      untrustedEnv: ["MODE_GATE_PROFILES"],
    },
    repoSet("env.MODE_GATE_PROFILES"),
  ],
  [
    "a repo-set MODE_GATE_CONFIG",
    {},
    { env: { ...HOME, MODE_GATE_CONFIG: USER_CONFIG }, untrustedEnv: ["MODE_GATE_CONFIG"] },
    repoSet("env.MODE_GATE_CONFIG"),
  ],
  [
    "a repo-set XDG_CONFIG_HOME",
    {},
    { env: { ...HOME, XDG_CONFIG_HOME: "/x" }, untrustedEnv: ["XDG_CONFIG_HOME"] },
    repoSet("env.XDG_CONFIG_HOME"),
  ],
];

describe("loadConfig: not set up", () => {
  it.each(notSetUpRows)("is not set up with %s", async (_name, files, overrides, warnings) => {
    const result = await loadConfig(fakeDeps(files, overrides));
    expect(result).toStrictEqual({
      ok: true,
      setUp: false,
      base: "native",
      config: { baseline: EMPTY_BASELINE, profiles: {}, proposals: {}, redirectHints: {} },
      configPath: DEFAULT_CONFIG,
      logDir: "/repo/logs",
      startProfiles: [],
      warnings,
    });
  });

  it("survives a JSON round-trip", async () => {
    const result = await loadConfig(fakeDeps({}, { env: HOME }));
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
  });

  it("lets an earlier error win over not set up", async () => {
    const builtins = { p: { description: "d", allow: ["Edit(x)"] } };
    const result = await loadConfig(fakeDeps({}, { env: HOME, builtins }));
    if (result.ok) throw new Error("expected a failed load");
    expect(result.errors).toContainEqual(expect.objectContaining({ source: "builtin" }));
  });
});

describe("loadConfig: an explicit MODE_GATE_CONFIG", () => {
  it("fails closed when it names a missing file", async () => {
    const result = await loadConfig(fakeDeps({}));
    if (result.ok) throw new Error("expected a failed load");
    expect(result.configPath).toBe(USER_CONFIG);
    expect(result.baseline).toStrictEqual(EMPTY_BASELINE);
    expect(result.startProfiles).toStrictEqual([]);
    expect(result.errors).toStrictEqual([
      { severity: "error", source: "env", path: "env.MODE_GATE_CONFIG", message: MISSING },
    ]);
  });

  it("reports an unreadable file as a user error, not a missing one", async () => {
    const result = await loadConfig(fakeDeps({ [USER_CONFIG]: new Error("EACCES") }));
    if (result.ok) throw new Error("expected a failed load");
    expect(result.errors).toStrictEqual([expect.objectContaining({ source: "user" })]);
  });
});

const setUpRows: [string, string, string[]][] = [
  ["a user file without a baseline", "{}", []],
  ["a user file with a baseline", JSON.stringify({ baseline: { allow: ["Read"] } }), ["Read"]],
];

describe("loadConfig: set up", () => {
  it.each(setUpRows)("is set up with %s", async (_name, text, allowed) => {
    const result = await loadConfig(fakeDeps({ [DEFAULT_CONFIG]: text }, { env: HOME }));
    if (!result.ok || !result.setUp) throw new Error("expected a set-up load");
    expect(result.config.baseline.allow.map((r) => r.raw)).toStrictEqual(allowed);
    expect(result.config.baseline.ask).toStrictEqual([]);
    expect(result.config.baseline.deny).toStrictEqual([]);
  });
});
