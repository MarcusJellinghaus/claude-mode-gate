import { describe, expect, it } from "vitest";
import { builtinProfiles } from "../plugin/hooks/builtin-profiles";
import { loadConfig, validateConfig } from "../plugin/hooks/config";
import { DEFAULT_CONFIG, fakeDeps, USER_CONFIG } from "./config-fixtures";

const HOME = { HOME: "/home/u" };
const PROJECT = "/repo/.mode-gate.json";
const EMPTY_BASELINE = { name: "baseline", allow: [], ask: [], deny: [] };
const BASE_MESSAGE = 'expected "native" or "mod"';
const BASELINE_MESSAGE =
  "a native config has no baseline: always-on rules come from a profile started with MODE_GATE_PROFILES";

const load = (user: unknown, files: Record<string, string> = {}) =>
  loadConfig(fakeDeps({ [USER_CONFIG]: JSON.stringify(user), ...files }));

describe("loadConfig: the base key", () => {
  it("reads no user file as native and not set up", async () => {
    const result = await loadConfig(fakeDeps({}, { env: HOME }));
    expect(result).toMatchObject({ ok: true, setUp: false, base: "native" });
    expect(result.ok && result.configPath).toBe(DEFAULT_CONFIG);
  });

  it("starts a shipped profile from MODE_GATE_PROFILES without a user file", async () => {
    const env = { ...HOME, MODE_GATE_PROFILES: "git-write" };
    const result = await loadConfig(fakeDeps({}, { env, builtins: builtinProfiles }));
    if (!result.ok) throw new Error("expected a loaded config");
    expect(result).toMatchObject({ setUp: false, base: "native", warnings: [] });
    expect(result.startProfiles).toStrictEqual(["git-write"]);
    expect(Object.keys(result.config.profiles)).toStrictEqual(["git-write"]);
    expect(result.config.profiles["git-write"]?.allow.map((r) => r.raw)).toContain(
      "Bash(git add *)",
    );
  });

  it("does not start a repo profile named in MODE_GATE_PROFILES", async () => {
    const env = { ...HOME, MODE_GATE_PROFILES: "repo-push" };
    const project = JSON.stringify({ profiles: { "repo-push": { description: "d" } } });
    const result = await loadConfig(fakeDeps({ [PROJECT]: project }, { env }));
    expect(result).toMatchObject({ ok: true, base: "native", startProfiles: [] });
    expect(result.warnings).toStrictEqual([
      {
        severity: "warning",
        source: "env",
        path: "env.MODE_GATE_PROFILES",
        message: "unknown profile `repo-push`",
      },
    ]);
  });

  it.each([
    ["native", { base: "native" }],
    ["mod", { base: "mod" }],
    ["mod", {}],
  ] as const)("reads base %s from %j", async (base, user) => {
    expect(await load(user)).toMatchObject({ ok: true, setUp: true, base });
  });

  it.each(["Native", 1, null, ""])("fails closed on base %j", async (base) => {
    const result = await load({ base });
    if (result.ok) throw new Error("expected a failed load");
    expect(result.baseline).toStrictEqual(EMPTY_BASELINE);
    expect(result.errors).toStrictEqual([
      { severity: "error", source: "user", path: "base", message: BASE_MESSAGE },
    ]);
  });

  it("fails closed on a baseline in a native file", async () => {
    const user = { base: "native", baseline: { allow: ["Read"] } };
    const result = await load(user);
    if (result.ok) throw new Error("expected a failed load");
    expect(result.baseline).toStrictEqual(EMPTY_BASELINE);
    const error = {
      severity: "error",
      source: "user",
      path: "baseline",
      message: BASELINE_MESSAGE,
    };
    expect(result.errors).toStrictEqual([error]);
    expect(validateConfig(user, "user")).toStrictEqual([error]);
  });

  it("keeps a baseline in a mod file", async () => {
    const result = await load({ base: "mod", baseline: { allow: ["Read"] } });
    if (!result.ok) throw new Error("expected a loaded config");
    expect(result.config.baseline.allow.map((r) => r.raw)).toStrictEqual(["Read"]);
  });

  it("ignores base in a project file with a warning", async () => {
    const project = JSON.stringify({ base: "native", profiles: { p: { description: "d" } } });
    const result = await load({}, { [PROJECT]: project });
    if (!result.ok) throw new Error("expected a loaded config");
    expect(result.base).toBe("mod");
    expect(Object.keys(result.config.proposals)).toStrictEqual(["p"]);
    expect(result.warnings).toContainEqual({
      severity: "warning",
      source: "project",
      path: "base",
      message: "ignored in a project file",
    });
  });

  it("survives a JSON round-trip", async () => {
    const result = await load({ base: "native" });
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
  });
});

describe("loadConfig: repo profile name clashes", () => {
  const profile = { description: "d" };
  const project = JSON.stringify({
    profiles: { "git-write": profile, mine: profile, fresh: profile },
  });
  const clash = (name: string) => ({
    severity: "warning",
    source: "project",
    path: `profiles.${name}`,
    message: "ignored: a user or built-in profile has this name",
  });

  it("warns on a repo profile named like a built-in without a user file", async () => {
    const result = await loadConfig(fakeDeps({ [PROJECT]: project }, { env: HOME }));
    expect(result.warnings).toStrictEqual([clash("git-write")]);
  });

  it("warns on repo profiles named like a built-in or user profile in a native file", async () => {
    const result = await load(
      { base: "native", profiles: { mine: profile } },
      { [PROJECT]: project },
    );
    expect(result.warnings).toStrictEqual([clash("git-write"), clash("mine")]);
  });

  it("does not warn on a clash in a mod file", async () => {
    const result = await load({ profiles: { mine: profile } }, { [PROJECT]: project });
    expect(result.ok).toBe(true);
    expect(result.warnings).toStrictEqual([]);
  });
});
