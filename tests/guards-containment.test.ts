import { describe, expect, it } from "vitest";
import type { Call, GuardResult } from "../plugin/hooks/policy";
import { HOME, hitOf, resultOf, ws } from "./guards-fixtures";

const deny = (message: string): GuardResult => ({ kind: "deny", message });
const ask = (message: string): GuardResult => ({ kind: "ask", message });

const SETTINGS = deny(".claude/settings*.json is protected: Claude Code settings can run hooks");
const PLUGINS = deny("~/.claude/plugins/** is protected: installed plugins run as code");
const PWSH = deny("~/Documents/…/*profile*.ps1 is protected: PowerShell runs it at start");
const CONFIG = deny("the mod's config file is protected: it holds the mod's rules");
const LOG = deny("the mod's log file is protected: it records the mod's decisions");
const SCRIPTS = ask("scripts/** needs approval: the allowed npm scripts run it");
const WORKFLOWS = ask(".github/workflows/** needs approval: CI runs it");
const GIT = ask(".git/** needs approval: git runs hooks from it");

/** The three folder fields containment applies to, each as one call on `path`. */
const FOLDER_CALLS: [string, (path: string) => Call][] = [
  ["delete_directory", (path) => ws("delete_directory", { dir_path: path })],
  ["move_file source", (path) => ws("move_file", { source_path: path, destination_path: "b" })],
  [
    "move_file destination",
    (path) => ws("move_file", { source_path: "b", destination_path: path }),
  ],
];

const rowsOf = <T>(rows: [string, T][]): [string, string, T][] =>
  FOLDER_CALLS.flatMap(([label]) =>
    rows.map(([path, expected]): [string, string, T] => [label, path, expected]),
  );

const callFor = (label: string, path: string): Call => {
  const make = FOLDER_CALLS.find(([l]) => l === label)?.[1];
  if (make === undefined) throw new Error(`no call for ${label}`);
  return make(path);
};

describe("checkPaths: containment denies", () => {
  it.each(
    rowsOf<GuardResult>([
      [".claude", SETTINGS],
      [".", SETTINGS],
      [`${HOME}\\.claude\\plugins`, PLUGINS],
      [`${HOME}\\.config\\mode-gate`, CONFIG],
      ["logs", LOG],
      [`${HOME}\\Documents\\PowerShell`, PWSH],
    ]),
  )("%s on %s", (label, path, expected) => {
    expect(hitOf(callFor(label, path))).toStrictEqual({ result: expected, path });
  });
});

describe("checkPaths: containment asks", () => {
  it.each(
    rowsOf<GuardResult>([
      ["scripts", SCRIPTS],
      [".github", WORKFLOWS],
      [".git", GIT],
    ]),
  )("%s on %s", (label, path, expected) => {
    expect(hitOf(callFor(label, path))).toStrictEqual({ result: expected, path });
  });
});

describe("checkPaths: no containment hit", () => {
  // `src/x/.claude` and `sub/.npmrc` may exist on disk: any-depth rules are not containment targets.
  it.each(
    rowsOf<undefined>([
      ["src", undefined],
      ["sub", undefined],
      ["docs", undefined],
    ]),
  )("%s on %s", (label, path) => {
    expect(hitOf(callFor(label, path))).toBeUndefined();
  });
});

describe("checkPaths: containment on every covered field", () => {
  it("denies an Edit on a folder that holds a protected entry", () => {
    expect(resultOf(".claude")).toStrictEqual(SETTINGS);
    expect(resultOf(`${HOME}\\.config\\mode-gate`)).toStrictEqual(CONFIG);
    expect(resultOf(`${HOME}\\.config`)?.kind).toBe("deny");
  });

  it("denies moving a folder onto a missing .claude", () => {
    const call = ws("move_file", { source_path: "src/new", destination_path: ".claude" });
    expect(hitOf(call)).toStrictEqual({ result: SETTINGS, path: ".claude" });
  });
});
