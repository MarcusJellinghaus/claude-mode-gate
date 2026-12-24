import { describe, expect, it } from "vitest";
import { checkReport } from "../plugin/hooks/commands";
import { loadConfig } from "../plugin/hooks/config";
import { DEFAULT_CONFIG, DEFAULT_LOG_DIR, fakeDeps, USER_CONFIG } from "./config-fixtures";

const PROJECT = "/repo/.mode-gate.json";
const KEY_SPACE = "key must not be empty or have whitespace at its edges";
const NOT_STRING = "expected a non-empty string";

const load = (user: unknown, project?: unknown) =>
  loadConfig(
    fakeDeps({
      [USER_CONFIG]: JSON.stringify(user),
      ...(project === undefined ? {} : { [PROJECT]: JSON.stringify(project) }),
    }),
  );

async function loadOk(user: unknown, project?: unknown) {
  const result = await load(user, project);
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.errors)}`);
  return result;
}

const hintWarning = (path: string, message: string) => ({
  severity: "warning",
  source: "user",
  path,
  message,
});

describe("loadConfig: redirectHints", () => {
  it("loads valid hints into the config", async () => {
    const redirectHints = { cat: "use read_file", "git status": "use the git tool" };
    const result = await loadOk({ redirectHints });
    expect(result.config.redirectHints).toStrictEqual(redirectHints);
    expect(result.warnings).toStrictEqual([]);
  });

  it("gives {} without the key", async () => {
    const result = await loadOk({});
    expect(result.config.redirectHints).toStrictEqual({});
  });

  it.each([
    ["an array", ["cat"]],
    ["a string", "cat"],
    ["null", null],
  ])("warns on %s and drops the whole value", async (_name, redirectHints) => {
    const result = await loadOk({ redirectHints });
    expect(result.config.redirectHints).toStrictEqual({});
    expect(result.warnings).toStrictEqual([
      hintWarning("redirectHints", "expected an object of command → hint"),
    ]);
  });

  it.each([
    ["an empty key", "", "x", KEY_SPACE],
    ["a key with leading whitespace", " cat", "x", KEY_SPACE],
    ["a key with trailing whitespace", "cat ", "x", KEY_SPACE],
    ["a non-string value", "cat", 1, NOT_STRING],
    ["an empty value", "cat", "", NOT_STRING],
  ])("warns on %s, drops it and keeps the rest", async (_name, key, value, message) => {
    const result = await loadOk({ redirectHints: { [key]: value, rg: "use search_files" } });
    expect(result.config.redirectHints).toStrictEqual({ rg: "use search_files" });
    const path = `redirectHints[${JSON.stringify(key)}]`;
    expect(result.warnings).toStrictEqual([hintWarning(path, message)]);
    expect(checkReport(result).text).toContain(`Warning: user ${path}: ${message}`);
  });

  it("keeps a __proto__ key as an own key", async () => {
    const result = await loadOk(JSON.parse('{"redirectHints":{"__proto__":"no"}}'));
    expect(Object.hasOwn(result.config.redirectHints, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(result.config.redirectHints)).toBe(Object.prototype);
  });

  it("carries no hints from a user file with an error", async () => {
    const result = await load({ redirectHints: { cat: "x" }, extra: 1 });
    expect(result.ok).toBe(false);
    expect("config" in result).toBe(false);
  });

  it("ignores redirectHints in a project file", async () => {
    const result = await loadOk({}, { redirectHints: { cat: "x" } });
    expect(result.config.redirectHints).toStrictEqual({});
    expect(result.config.proposals).toStrictEqual({});
    expect(result.warnings).toStrictEqual([
      {
        severity: "warning",
        source: "project",
        path: "redirectHints",
        message: "ignored in a project file",
      },
    ]);
  });

  it("gives {} without a user file, next to built-ins and proposals", async () => {
    const project = { redirectHints: { cat: "x" }, profiles: { p: { description: "d" } } };
    const files = { [PROJECT]: JSON.stringify(project) };
    const result = await loadConfig(fakeDeps(files, { env: { HOME: "/home/u" } }));
    if (!result.ok) throw new Error("expected a loaded config");
    expect(result).toMatchObject({
      setUp: false,
      base: "native",
      configPath: DEFAULT_CONFIG,
      logDir: DEFAULT_LOG_DIR,
    });
    expect(result.config.redirectHints).toStrictEqual({});
    expect(Object.keys(result.config.profiles)).toStrictEqual(["git-write"]);
    expect(Object.keys(result.config.proposals)).toStrictEqual(["p"]);
  });
});
