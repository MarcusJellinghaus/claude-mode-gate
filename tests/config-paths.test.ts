import { describe, expect, it } from "vitest";
import { homeDirOf, resolveConfigPath, trustedEnv } from "../plugin/hooks/config";

const NO_HOME = {
  issue: {
    severity: "error",
    source: "user",
    path: "",
    message: "no home folder: set HOME or USERPROFILE",
  },
};

describe("resolveConfigPath", () => {
  const rows: [string, Record<string, string>, unknown][] = [
    [
      "an absolute MODE_GATE_CONFIG",
      { MODE_GATE_CONFIG: "/home/u/mg.json", XDG_CONFIG_HOME: "/xdg", HOME: "/home/u" },
      { path: "/home/u/mg.json" },
    ],
    [
      "an empty MODE_GATE_CONFIG falls through to XDG_CONFIG_HOME",
      { MODE_GATE_CONFIG: "", XDG_CONFIG_HOME: "/xdg", HOME: "/home/u" },
      { path: "/xdg/mode-gate/config.json" },
    ],
    [
      "a Windows XDG_CONFIG_HOME",
      { XDG_CONFIG_HOME: "C:\\cfg" },
      { path: "C:\\cfg\\mode-gate\\config.json" },
    ],
    [
      "an empty XDG_CONFIG_HOME falls through to HOME",
      { XDG_CONFIG_HOME: "", HOME: "/home/u" },
      { path: "/home/u/.config/mode-gate/config.json" },
    ],
    [
      "a relative XDG_CONFIG_HOME falls through to HOME",
      { XDG_CONFIG_HOME: "cfg", HOME: "/home/u" },
      { path: "/home/u/.config/mode-gate/config.json" },
    ],
    [
      "an empty HOME falls through to USERPROFILE",
      { HOME: "", USERPROFILE: "C:\\Users\\u" },
      { path: "C:\\Users\\u\\.config\\mode-gate\\config.json" },
    ],
    [
      "a relative HOME falls through to USERPROFILE",
      { HOME: "home", USERPROFILE: "C:\\Users\\u" },
      { path: "C:\\Users\\u\\.config\\mode-gate\\config.json" },
    ],
    ["a relative HOME and USERPROFILE", { HOME: "home", USERPROFILE: "Users\\u" }, NO_HOME],
    [
      "all values empty",
      { MODE_GATE_CONFIG: "", XDG_CONFIG_HOME: "", HOME: "", USERPROFILE: "" },
      NO_HOME,
    ],
    ["nothing set", {}, NO_HOME],
  ];

  it.each(rows)("%s", (_, env, expected) => {
    expect(resolveConfigPath(env)).toEqual(expected);
  });

  it.each(["mg.json", "C:mg.json", "~/mg.json"])(
    "a relative MODE_GATE_CONFIG %s is an error",
    (value) => {
      expect(resolveConfigPath({ MODE_GATE_CONFIG: value, HOME: "/home/u" })).toEqual({
        issue: {
          severity: "error",
          source: "env",
          path: "env.MODE_GATE_CONFIG",
          message: expect.stringMatching(/MODE_GATE_CONFIG.*absolute/) as unknown,
        },
      });
    },
  );
});

describe("homeDirOf", () => {
  const rows: [string, Record<string, string>, string | undefined][] = [
    ["HOME wins", { HOME: "/home/u", USERPROFILE: "C:\\Users\\u" }, "/home/u"],
    [
      "an empty HOME falls through to USERPROFILE",
      { HOME: "", USERPROFILE: "C:\\Users\\u" },
      "C:\\Users\\u",
    ],
    [
      "a relative HOME falls through to USERPROFILE",
      { HOME: "home", USERPROFILE: "C:\\Users\\u" },
      "C:\\Users\\u",
    ],
    ["a relative HOME and USERPROFILE", { HOME: "home", USERPROFILE: "Users\\u" }, undefined],
    ["nothing set", {}, undefined],
  ];

  it.each(rows)("%s", (_, env, expected) => {
    expect(homeDirOf(env)).toBe(expected);
  });

  it("does not return a HOME withheld as untrusted", () => {
    expect(homeDirOf(trustedEnv({ HOME: "/evil" }, ["HOME"]).env)).toBeUndefined();
  });
});

describe("trustedEnv", () => {
  const full = {
    MODE_GATE_PROFILES: "git-write",
    MODE_GATE_CONFIG: "/home/u/mg.json",
    XDG_CONFIG_HOME: "/xdg",
    HOME: "/home/u",
    USERPROFILE: "C:\\Users\\u",
    MODE_GATE_MACHINE: "work-laptop",
    COMPUTERNAME: "WORK-PC",
    HOSTNAME: "work.local",
  };

  it.each([
    "MODE_GATE_CONFIG",
    "HOME",
    "MODE_GATE_PROFILES",
    "MODE_GATE_MACHINE",
    "COMPUTERNAME",
    "HOSTNAME",
  ] as const)("drops an untrusted %s with one warning", (name) => {
    const rest = Object.fromEntries(Object.entries(full).filter(([key]) => key !== name));
    expect(trustedEnv(full, [name])).toEqual({
      env: rest,
      warnings: [
        {
          severity: "warning",
          source: "env",
          path: `env.${name}`,
          message: expect.stringContaining(name) as unknown,
        },
      ],
    });
  });

  it("keeps only the eight names", () => {
    const env = { ...full, PATH: "/usr/bin", FOO: "bar" };
    expect(trustedEnv(env, [])).toEqual({ env: full, warnings: [] });
  });

  it("skips empty values", () => {
    expect(trustedEnv({ HOME: "", USERPROFILE: "C:\\Users\\u" }, [])).toEqual({
      env: { USERPROFILE: "C:\\Users\\u" },
      warnings: [],
    });
  });
});
