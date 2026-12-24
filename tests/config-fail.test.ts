import { describe, expect, it } from "vitest";
import { loadConfig } from "../plugin/hooks/config";
import type { LoadDeps } from "../plugin/hooks/config";
import { DEFAULT_LOG_DIR, fakeDeps, USER_CONFIG } from "./config-fixtures";

const VALID_USER = JSON.stringify({ baseline: { allow: ["Read"] } });
const INVALID_USER = JSON.stringify({ profiles: { p: { description: "d", allow: "x" } } });
const INVALID_WITH_BASELINE = JSON.stringify({
  baseline: { allow: ["Read"] },
  profiles: { p: { description: "d", allow: "x" } },
});
const UNC_CONFIG = "\\\\srv\\share\\mg.json";

const withEnv = (env: LoadDeps["env"], files: Record<string, string | Error> = {}) =>
  fakeDeps(files, { env });

async function loadFail(deps: LoadDeps) {
  const result = await loadConfig(deps);
  if (result.ok) throw new Error("expected a failed load");
  return result;
}

async function loadOk(deps: LoadDeps) {
  const result = await loadConfig(deps);
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.errors)}`);
  return result;
}

const failRows: [string, LoadDeps, Record<string, unknown>?][] = [
  ["no home folder", withEnv({})],
  ["an untrusted HOME", fakeDeps({}, { env: { HOME: "/home/u" }, untrustedEnv: ["HOME"] })],
  ["a relative MODE_GATE_CONFIG", withEnv({ MODE_GATE_CONFIG: "mg.json" })],
  ["an unreadable file", fakeDeps({ [USER_CONFIG]: new Error("EACCES") })],
  [
    "a UNC config whose read rejects",
    withEnv({ MODE_GATE_CONFIG: UNC_CONFIG }, { [UNC_CONFIG]: new Error("ENOENT") }),
  ],
  [
    "a malformed user file",
    fakeDeps({ [USER_CONFIG]: '{ "profiles": ' }),
    { source: "user", path: "" },
  ],
  [
    "a user file that fails validation",
    fakeDeps({ [USER_CONFIG]: INVALID_USER }),
    { source: "user", path: "profiles.p.allow" },
  ],
  [
    "a user file with a valid baseline that fails validation elsewhere",
    fakeDeps({ [USER_CONFIG]: INVALID_WITH_BASELINE }),
    { source: "user", path: "profiles.p.allow" },
  ],
  [
    "a built-in with an argument on Edit",
    fakeDeps(
      { [USER_CONFIG]: VALID_USER },
      { builtins: { p: { description: "d", allow: ["Edit(x)"] } } },
    ),
    { source: "builtin" },
  ],
];

describe("loadConfig: fail closed", () => {
  it.each(failRows)("fails closed on %s", async (_name, deps, expected) => {
    const result = await loadFail(deps);
    expect(result.baseline).toStrictEqual({ name: "baseline", allow: [], ask: [], deny: [] });
    expect(result.startProfiles).toStrictEqual([]);
    expect(result.errors.length).toBeGreaterThan(0);
    if (expected) expect(result.errors).toContainEqual(expect.objectContaining(expected));
  });

  it("has no configPath key for a relative MODE_GATE_CONFIG", async () => {
    const result = await loadFail(withEnv({ MODE_GATE_CONFIG: "mg.json" }));
    expect(Object.hasOwn(result, "configPath")).toBe(false);
  });

  it("carries errors, warnings, configPath and logDir", async () => {
    const user = JSON.stringify({
      profiles: { p: { description: "d", allow: "x" }, q: { description: "d", allow: ["Bassh"] } },
    });
    const result = await loadFail(fakeDeps({ [USER_CONFIG]: user }));
    expect(result.errors).toContainEqual(
      expect.objectContaining({ path: "profiles.p.allow", severity: "error" }),
    );
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ path: "profiles.q.allow[0]", severity: "warning" }),
    );
    expect(result.configPath).toBe(USER_CONFIG);
    expect(result.logDir).toBe(DEFAULT_LOG_DIR);
  });

  it("gives no start profiles on failure", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG, MODE_GATE_PROFILES: "git-write" };
    const result = await loadFail(withEnv(env, { [USER_CONFIG]: INVALID_USER }));
    expect(result.startProfiles).toStrictEqual([]);
  });

  it("survives a JSON round-trip", async () => {
    const result = await loadFail(fakeDeps({ [USER_CONFIG]: INVALID_USER }));
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
  });
});

describe("loadConfig: logDir", () => {
  const withLogDir = (logDir: string) => fakeDeps({ [USER_CONFIG]: JSON.stringify({ logDir }) });

  it("resolves a relative logDir against the working folder", async () => {
    expect((await loadOk(withLogDir("x"))).logDir).toBe("/repo/x");
  });

  it("keeps an absolute logDir", async () => {
    expect((await loadOk(withLogDir("/var/log/mg"))).logDir).toBe("/var/log/mg");
  });

  it("defaults to .claude/mode-gate/logs under the home folder", async () => {
    expect((await loadOk(fakeDeps({ [USER_CONFIG]: "{}" }))).logDir).toBe(DEFAULT_LOG_DIR);
  });

  it("defaults to the folder under a Windows home folder", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG, USERPROFILE: "C:\\Users\\u" };
    const result = await loadOk(fakeDeps({ [USER_CONFIG]: "{}" }, { env, cwd: "C:\\repo" }));
    expect(result.logDir).toBe("C:\\Users\\u\\.claude\\mode-gate\\logs");
  });

  it("is empty without a home folder", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG };
    expect((await loadOk(fakeDeps({ [USER_CONFIG]: "{}" }, { env }))).logDir).toBe("");
  });

  it("does not follow a repo-set HOME", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG, HOME: "/repo" };
    const deps = fakeDeps({ [USER_CONFIG]: "{}" }, { env, untrustedEnv: ["HOME"] });
    expect((await loadOk(deps)).logDir).toBe("");
  });

  it("ignores a valid logDir when the load fails", async () => {
    const user = JSON.stringify({ logDir: "x", profiles: { p: { description: "d", allow: "x" } } });
    const result = await loadConfig(fakeDeps({ [USER_CONFIG]: user }));
    expect(result.ok).toBe(false);
    expect(result.logDir).toBe(DEFAULT_LOG_DIR);
  });

  it("keeps a valid user file's logDir when the load fails on a broken built-in", async () => {
    const user = JSON.stringify({ logDir: "/var/log/mg" });
    const builtins = { p: { description: "d", allow: ["Edit(x)"] } };
    const result = await loadFail(fakeDeps({ [USER_CONFIG]: user }, { builtins }));
    expect(result.logDir).toBe("/var/log/mg");
  });
});

describe("loadConfig: a too broad logDir", () => {
  const BODY = { baseline: { allow: ["Read"] }, profiles: { mine: { description: "m" } } };
  const BROAD = {
    severity: "warning",
    source: "user",
    path: "logDir",
    message:
      "ignored: the folder contains the project or the home folder; the default folder is used",
  };
  const WINDOWS: Partial<LoadDeps> = {
    env: { MODE_GATE_CONFIG: USER_CONFIG, USERPROFILE: "C:\\Users\\u" },
    cwd: "C:\\repo",
  };
  const load = (user: object, overrides: Partial<LoadDeps>) =>
    loadOk(fakeDeps({ [USER_CONFIG]: JSON.stringify(user) }, overrides));

  it.each([
    ["the working folder", ".", {}],
    ["the folder above it", "..", {}],
    ["an absolute parent of the project", "/", {}],
    ["the project root", "/repo", {}],
    ["the home folder", "/home/u", {}],
    ["a parent of the home folder", "/home", {}],
    ["the project root in another case", "c:\\REPO", WINDOWS],
    ["a Windows drive root", "C:\\", WINDOWS],
  ])("ignores %s and keeps the rest", async (_name, logDir, overrides) => {
    const plain = await load(BODY, overrides);
    const broad = await load({ ...BODY, logDir }, overrides);
    expect(broad.warnings).toStrictEqual([BROAD]);
    expect({ ...broad, warnings: [] }).toStrictEqual(plain);
  });

  it.each([
    ["logs", "/repo/logs"],
    ["out/x", "/repo/out/x"],
    ["/var/log/mg", "/var/log/mg"],
    ["/home/u/logs", "/home/u/logs"],
  ])("keeps %j without a warning", async (logDir, expected) => {
    const result = await load({ ...BODY, logDir }, {});
    expect(result.warnings).toStrictEqual([]);
    expect(result.logDir).toBe(expected);
  });
});

describe("loadConfig: start profiles", () => {
  it("keeps known profiles and warns on unknown ones", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG, MODE_GATE_PROFILES: "git-write,nope" };
    const result = await loadOk(withEnv(env, { [USER_CONFIG]: "{}" }));
    expect(result.startProfiles).toStrictEqual(["git-write"]);
    expect(result.warnings).toStrictEqual([
      {
        severity: "warning",
        source: "env",
        path: "env.MODE_GATE_PROFILES",
        message: "unknown profile `nope`",
      },
    ]);
  });

  it("skips the unknown-profile check on failure but keeps invalid-name warnings", async () => {
    const env = { MODE_GATE_CONFIG: USER_CONFIG, MODE_GATE_PROFILES: "nope,Bad!" };
    const result = await loadFail(withEnv(env, { [USER_CONFIG]: INVALID_USER }));
    const messages = result.warnings.map((w) => w.message);
    expect(messages).toContain("invalid profile name `Bad!`");
    expect(messages).not.toContain("unknown profile `nope`");
  });

  it("ignores an untrusted MODE_GATE_PROFILES", async () => {
    const deps = fakeDeps(
      { [USER_CONFIG]: "{}" },
      {
        env: { MODE_GATE_CONFIG: USER_CONFIG, MODE_GATE_PROFILES: "git-write" },
        untrustedEnv: ["MODE_GATE_PROFILES"],
      },
    );
    const result = await loadOk(deps);
    expect(result.startProfiles).toStrictEqual([]);
    expect(result.warnings).toStrictEqual([
      expect.objectContaining({ source: "env", path: "env.MODE_GATE_PROFILES" }),
    ]);
  });
});

describe("loadConfig: prototype safety", () => {
  it("rejects __proto__ and constructor profiles without polluting", async () => {
    const text =
      '{ "profiles": { "__proto__": { "description": "d", "polluted": true }, "constructor": { "description": "d" } } }';
    const result = await loadFail(fakeDeps({ [USER_CONFIG]: text }));
    const paths = result.errors.map((e) => e.path);
    expect(paths).toContain("profiles.__proto__");
    expect(paths).toContain("profiles.constructor");
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});
