import { describe, expect, it } from "vitest";
import { machineName, maskDeep, sessionFields } from "../plugin/hooks/log-lines";

describe("machineName", () => {
  const all = {
    envMachine: "env",
    configMachine: "config",
    computerName: "computer",
    hostName: "host",
    etcHostname: "etc",
  };

  it.each([
    ["the env var wins", all, "env"],
    [
      "the config key wins over the system names",
      { configMachine: "config", computerName: "computer", hostName: "host", etcHostname: "etc" },
      "config",
    ],
    [
      "COMPUTERNAME wins over HOSTNAME",
      { computerName: "computer", hostName: "host", etcHostname: "etc" },
      "computer",
    ],
    ["HOSTNAME wins over /etc/hostname", { hostName: "host", etcHostname: "etc" }, "host"],
    ["/etc/hostname is the last source", { etcHostname: "etc\n" }, "etc"],
    ["blanks are skipped", { envMachine: "  ", configMachine: "", hostName: " host " }, "host"],
    ["all missing gives null", {}, null],
    ["all blank gives null", { envMachine: " ", etcHostname: "\n" }, null],
  ])("%s", (_name, sources, expected) => {
    expect(machineName(sources)).toBe(expected);
  });
});

// An empty settings file.
const NO_LAYER = { value: {} };

type Layer = "user" | "project" | "local" | "flag" | "policy";
type Read = { value: unknown } | { error: string };

function facts(settings: Partial<Record<Layer, Read>> = {}, repo: unknown = null) {
  return {
    trigger: "start" as const,
    machine: "box",
    platform: "win32",
    hosted: false,
    os: { name: "Windows_NT", release: "10.0.19045", arch: "x64" },
    container: false,
    interactive: true,
    versions: { claudeCode: "3.1.0", mod: "0.4.0", model: "claude-opus-5-5" },
    pluginRoot: "C:/plugins/mode-gate",
    cwd: "C:/repo",
    root: "C:/repo",
    repo,
    mod: {
      base: "default",
      configPath: "C:/repo/.claude/mode-gate.json",
      active: ["base"],
      startProfiles: [],
      repoProfiles: ["ci"],
    },
    settings: {
      user: settings.user ?? NO_LAYER,
      project: settings.project ?? NO_LAYER,
      local: settings.local ?? NO_LAYER,
      flag: settings.flag ?? NO_LAYER,
      policy: settings.policy ?? NO_LAYER,
    },
  };
}

const layers = (settings: Partial<Record<Layer, Read>>): Record<string, unknown> =>
  sessionFields(facts(settings))["permissions"] as Record<string, unknown>;

describe("sessionFields", () => {
  it("records the environment as given", () => {
    const f = facts({}, { remote: "https://github.com/o/r.git", branch: "main" });
    expect(sessionFields(f)).toMatchObject({
      trigger: "start",
      machine: "box",
      platform: "win32",
      hosted: false,
      os: f.os,
      container: false,
      interactive: true,
      versions: f.versions,
      pluginRoot: f.pluginRoot,
      cwd: f.cwd,
      root: f.root,
      repo: { remote: "https://github.com/o/r.git", branch: "main" },
      mod: f.mod,
    });
  });

  it("keeps the permission parts of each layer and the enabled plugin names", () => {
    const user = {
      value: {
        permissions: {
          allow: ["Bash(npm run test)"],
          ask: ["Bash(git push:*)"],
          deny: ["Read(~/.ssh/**)"],
          defaultMode: "default",
          additionalDirectories: ["../shared"],
        },
        enabledPlugins: { "mode-gate@claude-mode-gate": true, "other@m": false },
      },
    };
    const project = { value: { permissions: { allow: ["Read"] } } };
    expect(layers({ user, project })).toEqual({
      user: {
        allow: ["Bash(npm run test)"],
        ask: ["Bash(git push:*)"],
        deny: ["Read(~/.ssh/**)"],
        defaultMode: "default",
        additionalDirectories: ["../shared"],
        plugins: ["mode-gate@claude-mode-gate", "other@m"],
      },
      project: { allow: ["Read"], plugins: [] },
      local: { plugins: [] },
      flag: { plugins: [] },
      policy: { plugins: [] },
    });
  });

  it("logs a layer without permissions with its plugins only", () => {
    const local = { value: { enabledPlugins: { "a@m": true } } };
    expect(layers({ local })["local"]).toEqual({ plugins: ["a@m"] });
  });

  it("logs a failed read as its error", () => {
    const flag = { error: "Unexpected token } in JSON" };
    expect(layers({ flag })["flag"]).toEqual({ error: "Unexpected token } in JSON" });
  });

  it.each([["a string"], [42], [null], [["allow"]]])(
    "a value %j that is not an object gives no permission parts",
    (value) => {
      expect(layers({ policy: { value } })["policy"]).toEqual({});
    },
  );

  it("does not copy settings other than the permission parts", () => {
    const user = {
      value: {
        env: { GITHUB_TOKEN: "ghp_secret" },
        model: "opus",
        hooks: { PreToolUse: [] },
        permissions: { allow: ["Read"], extra: "kept out" },
      },
    };
    const line = JSON.stringify(sessionFields(facts({ user })));
    expect(line).not.toContain("GITHUB_TOKEN");
    expect(line).not.toContain("ghp_secret");
    expect(line).not.toContain("hooks");
    expect(line).not.toContain("kept out");
    expect(layers({ user })["user"]).toEqual({ allow: ["Read"], plugins: [] });
  });

  it("has no tool list and no server list", () => {
    const fields = sessionFields(facts());
    expect(fields).not.toHaveProperty("tools");
    expect(fields).not.toHaveProperty("servers");
  });

  it("masks the credentials of the repo remote once masked", () => {
    const f = facts({}, { remote: "https://user:abc@github.com/o/r.git" });
    const line = JSON.stringify(maskDeep(sessionFields(f)));
    expect(line).toContain("https://***@github.com/o/r.git");
    expect(line).not.toContain("abc");
  });
});
