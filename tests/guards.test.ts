import { describe, expect, it } from "vitest";
import { loadConfig } from "../plugin/hooks/config";
import {
  guardTargets,
  type GuardContext,
  type GuardTargets,
  type PathHit,
} from "../plugin/hooks/guards";
import { decide, type GuardResult, type RuleSet } from "../plugin/hooks/policy";
import { fakeDeps, USER_CONFIG } from "./config-fixtures";
import { CTX, edit, HOME, hitOf, PROJECT, resultOf, ws } from "./guards-fixtures";

/** The ordinary ask for a field the guard cannot read. */
function fieldAsk(tool: string, field: string): PathHit {
  return {
    path: field,
    result: { kind: "ask", message: `${tool} has no string ${field}: cannot check its path` },
  };
}

const WS = "mcp__mcp-workspace__";

describe("guardTargets: covered tools", () => {
  it.each([
    ["Edit", { file_path: "C:\\x\\a.ts" }, ["C:\\x\\a.ts"]],
    ["Write", { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}edit_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}save_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}append_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}delete_this_file`, { file_path: "a.ts" }, ["a.ts"]],
    [`${WS}delete_directory`, { dir_path: "src" }, ["src"]],
    [`${WS}move_file`, { source_path: "a.ts", destination_path: "b.ts" }, ["a.ts", "b.ts"]],
    [`${WS}github_issue_view`, { number: 1, body_file: ".scratch/b.md" }, [".scratch/b.md"]],
    ["mcp__plugin_x_mcp-workspace__edit_file", { file_path: "a.ts" }, ["a.ts"]],
    ["mcp__other__edit_file", { file_path: "a.ts" }, ["a.ts"]],
  ])("%s returns its path fields", (toolName, input, paths) => {
    const expected: GuardTargets = { paths, asks: [] };
    expect(guardTargets({ toolName, input })).toStrictEqual(expected);
  });

  it("builds the same call through the fixtures", () => {
    expect(guardTargets(edit("a.ts"))).toStrictEqual({ paths: ["a.ts"], asks: [] });
    expect(guardTargets(ws("save_file", { file_path: "b.ts" }))).toStrictEqual({
      paths: ["b.ts"],
      asks: [],
    });
  });
});

describe("guardTargets: tools it does not cover", () => {
  it.each([
    [`${WS}github_pr_view`, { number: 1 }],
    ["edit_file", { file_path: "a.ts" }],
    ["Read", { file_path: "a.ts" }],
    ["Bash", { command: "ls" }],
    [undefined, { file_path: "a.ts" }],
    [42, { file_path: "a.ts" }],
    [`${WS}github_issue_view`, { number: 1 }],
    [`${WS}github_issue_view`, { number: 1, body_file: null }],
  ])("%s with %j is not covered", (toolName, input) => {
    expect(guardTargets({ toolName, input })).toBeUndefined();
  });
});

describe("guardTargets: fields it cannot read", () => {
  it.each([
    ["missing", {}],
    ["undefined", { file_path: undefined }],
    ["a number", { file_path: 7 }],
    ["null", { file_path: null }],
  ])("Edit with a %s file_path gives one ordinary ask", (_label, input) => {
    expect(guardTargets({ toolName: "Edit", input })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("Edit", "file_path")],
    });
  });

  it("asks for an mcp__other__edit_file call without file_path", () => {
    expect(guardTargets({ toolName: "mcp__other__edit_file", input: {} })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("mcp__other__edit_file", "file_path")],
    });
  });

  it("asks for a github_issue_view body_file that is not a string", () => {
    expect(guardTargets(ws("github_issue_view", { body_file: 3 }))).toStrictEqual({
      paths: [],
      asks: [fieldAsk(`${WS}github_issue_view`, "body_file")],
    });
  });

  it.each([null, "a.ts", 3, ["a.ts"]])("asks once per field for a non-object input %j", (input) => {
    expect(guardTargets(ws("move_file", input))).toStrictEqual({
      paths: [],
      asks: [
        fieldAsk(`${WS}move_file`, "source_path"),
        fieldAsk(`${WS}move_file`, "destination_path"),
      ],
    });
  });

  it("keeps checking the other fields after one it cannot read", () => {
    const call = ws("move_file", { source_path: 1, destination_path: ".claude/settings.json" });
    expect(guardTargets(call)).toStrictEqual({
      paths: [".claude/settings.json"],
      asks: [fieldAsk(`${WS}move_file`, "source_path")],
    });
  });

  it("ignores an inherited field", () => {
    const input = Object.create({ file_path: "a.ts" }) as object;
    expect(guardTargets({ toolName: "Write", input })).toStrictEqual({
      paths: [],
      asks: [fieldAsk("Write", "file_path")],
    });
  });
});

const deny = (message: string): GuardResult => ({ kind: "deny", message });
const ask = (message: string): GuardResult => ({ kind: "ask", message });

const SETTINGS = deny(".claude/settings*.json is protected: Claude Code settings can run hooks");
const CLAUDE_DIR = ask(
  ".claude/ needs approval: Claude Code loads skills, agents and instructions from it",
);
const PLUGINS = deny("~/.claude/plugins/** is protected: installed plugins run as code");
const shell = (name: string) => deny(`~/${name} is protected: the shell runs it at start`);
const PWSH = deny("~/Documents/…/*profile*.ps1 is protected: PowerShell runs it at start");
const CONFIG = deny("the mod's config file is protected: it holds the mod's rules");
const LOG = deny("<logDir>/** is protected: the mod's log");
const PACKAGE = ask("package.json needs approval: npm runs its scripts");
const SCRIPTS = ask("scripts/** needs approval: the allowed npm scripts run it");
const toolConfig = (name: string) => ask(`${name} needs approval: the allowed npm scripts load it`);
const MCP = ask(".mcp.json needs approval: it can launch programs");
const MCP_VARIANT = ask(".mcp.*.json needs approval: it can launch programs");
const WORKFLOWS = ask(".github/workflows/** needs approval: CI runs it");
const GIT = ask(".git/** needs approval: git runs hooks from it");
const CLAUDE_JSON = ask("~/.claude.json needs approval: it can launch programs");
const NPMRC = ask(".npmrc needs approval: npm reads its settings from it");
const PROJECT_FILE = ask(".mode-gate.json needs approval: it holds the repo's mode-gate profiles");

const SHELL_PROFILES = [
  ".bashrc",
  ".bash_profile",
  ".profile",
  ".zshrc",
  ".zprofile",
  ".zshenv",
  ".config/fish/config.fish",
];
const TOOL_CONFIGS = [
  "eslint.config.js",
  "vitest.config.ts",
  ".dependency-cruiser.cjs",
  "knip.json",
  "tsconfig.json",
  ".markdownlint-cli2.jsonc",
  ".prettierrc.json",
  ".oxlintrc.json",
  "audit-allowlist.json",
];
const ctxWith = (over: Partial<GuardContext>): GuardContext => ({ ...CTX, ...over });

describe("checkPaths: deny", () => {
  it.each<[string, GuardResult]>([
    [".claude/settings.json", SETTINGS],
    ["src/../.claude/settings.json", SETTINGS],
    [".claude/settings.local.json", SETTINGS],
    ["src/x/.claude/settings.json", SETTINGS],
    [`${HOME}\\.claude\\settings.json`, SETTINGS],
    [`${HOME}\\.claude\\plugins\\x\\hooks\\register.ts`, PLUGINS],
    ...SHELL_PROFILES.map((name): [string, GuardResult] => [`${HOME}\\${name}`, shell(name)]),
    [`${HOME}\\Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1`, PWSH],
    [`${HOME}\\Documents\\WindowsPowerShell\\profile.ps1`, PWSH],
    ["../.claude/settings.json", SETTINGS],
    [`${HOME}\\.config\\mode-gate\\config.json`, CONFIG],
    ["logs/tool-calls-2026-10-09-s1.jsonl", LOG],
    [`${PROJECT}\\logs\\new.txt`, LOG],
    ["logs/a/b/c.jsonl", LOG],
    ["logs", LOG],
  ])("Edit of %s", (path, expected) => {
    expect(resultOf(path)).toStrictEqual(expected);
  });

  it("protects a custom config file", () => {
    const ctx = ctxWith({ configFiles: ["D:\\cfg\\mg.json"] });
    expect(resultOf("D:\\cfg\\mg.json", ctx)).toStrictEqual(CONFIG);
  });

  it("protects every file in a custom absolute logDir", () => {
    const ctx = ctxWith({ logDirs: ["D:\\mg\\logs"] });
    expect(resultOf("D:\\mg\\logs\\new.jsonl", ctx)).toStrictEqual(LOG);
    expect(resultOf("logs/new.jsonl", ctx)).toBeUndefined();
  });

  it("protects a file in a relative logDir from the loaded config", async () => {
    const user = JSON.stringify({ logDir: "x" });
    const { logDir } = await loadConfig(fakeDeps({ [USER_CONFIG]: user }, { cwd: PROJECT }));
    const ctx = ctxWith({ logDirs: [logDir] });
    expect(resultOf("x/tool-calls-2026-10-09-s1.jsonl", ctx)).toStrictEqual(LOG);
  });

  it.each(["D:\\mg\\logs", "D:\\mg", "D:\\"])("denies delete_directory on %s", (dir) => {
    const ctx = ctxWith({ logDirs: ["D:\\mg\\logs"] });
    expect(hitOf(ws("delete_directory", { dir_path: dir }), ctx)?.result).toStrictEqual(LOG);
  });

  it.each(["D:\\mg\\logs-old\\a.jsonl", "D:\\mg\\logs-old", "D:\\mg\\log"])(
    "leaves the sibling %s alone",
    (path) => {
      const ctx = ctxWith({ logDirs: ["D:\\mg\\logs"] });
      expect(resultOf(path, ctx)).toBeUndefined();
    },
  );

  it.each([[[]], [[""]]])("adds no log entry for the log folders %j", (logDirs) => {
    const ctx = ctxWith({ logDirs });
    expect(resultOf("logs/new.jsonl", ctx)).toBeUndefined();
    expect(resultOf("new.jsonl", ctx)).toBeUndefined();
  });

  it("works without project folders and still protects the home folder", () => {
    const ctx = ctxWith({ projectDirs: [] });
    expect(resultOf("~/.bashrc", ctx)).toStrictEqual(shell(".bashrc"));
    expect(resultOf("package.json", ctx)).toBeUndefined();
  });

  it("ranks a spelling it cannot verify above an ask on the other field", () => {
    const call = ws("move_file", { source_path: "~bob/.bashrc", destination_path: "package.json" });
    expect(hitOf(call)).toStrictEqual({
      result: ask("cannot verify ~bob/.bashrc: a ~name path"),
      path: "~bob/.bashrc",
    });
  });

  it("works without a config file and still protects the rest", () => {
    const ctx = ctxWith({ configFiles: [] });
    expect(resultOf(".claude/settings.json", ctx)).toStrictEqual(SETTINGS);
    expect(resultOf(`${HOME}\\.config\\mode-gate\\config.json`, ctx)).toBeUndefined();
  });
});

describe("checkPaths: ask", () => {
  it.each<[string, GuardResult]>([
    [".claude/CLAUDE.md", CLAUDE_DIR],
    [".claude/skills/x/SKILL.md", CLAUDE_DIR],
    [".claude/settings.txt", CLAUDE_DIR],
    [`${HOME}\\.claude\\agents\\a.md`, CLAUDE_DIR],
    [`${HOME}\\.claude\\projects\\p\\memory\\MEMORY.md`, CLAUDE_DIR],
    [`${HOME}\\.claude\\projects\\p\\memory\\settings.json`, CLAUDE_DIR],
    ["package.json", PACKAGE],
    ["scripts/check.mjs", SCRIPTS],
    ...TOOL_CONFIGS.map((name): [string, GuardResult] => [name, toolConfig(name)]),
    [".mcp.json", MCP],
    [".mcp.linux.json", MCP_VARIANT],
    [".github/workflows/ci.yml", WORKFLOWS],
    [".git/hooks/pre-commit", GIT],
    [`${HOME}\\.claude.json`, CLAUDE_JSON],
    [".npmrc", NPMRC],
    ["src/sub/.npmrc", NPMRC],
    [`${HOME}\\.npmrc`, NPMRC],
    ["D:\\other\\.npmrc", NPMRC],
    [".mode-gate.json", PROJECT_FILE],
    [`${PROJECT}\\.MODE-GATE.json`, PROJECT_FILE],
  ])("Edit of %s", (path, expected) => {
    expect(resultOf(path)).toStrictEqual(expected);
  });

  it.each([
    { toolName: "Write", input: { file_path: ".mode-gate.json" } },
    ws("edit_file", { file_path: ".mode-gate.json" }),
    ws("save_file", { file_path: ".mode-gate.json" }),
    ws("move_file", { source_path: "a.json", destination_path: ".mode-gate.json" }),
  ])("%j asks for the project's .mode-gate.json", (call) => {
    expect(hitOf(call)).toStrictEqual({ result: PROJECT_FILE, path: ".mode-gate.json" });
  });

  it("asks for .mode-gate.json under cwd and MCP_CODER_PROJECT_DIR", () => {
    const ctx = ctxWith({ projectDirs: [PROJECT, `${PROJECT}\\sub`, "D:\\mcp"] });
    expect(resultOf(`${PROJECT}\\sub\\.mode-gate.json`, ctx)).toStrictEqual(PROJECT_FILE);
    expect(resultOf("D:\\mcp\\.mode-gate.json", ctx)).toStrictEqual(PROJECT_FILE);
  });

  it("does not ask for a .mode-gate.json below the project folder", () => {
    expect(resultOf("src/.mode-gate.json")).toBeUndefined();
  });

  it("asks for package.json in a second project folder", () => {
    const ctx = ctxWith({ projectDirs: [PROJECT, "D:\\work"] });
    expect(resultOf("D:\\work\\package.json", ctx)).toStrictEqual(PACKAGE);
    expect(resultOf("package.json", ctx)).toStrictEqual(PACKAGE);
  });
});

describe("checkPaths: not protected", () => {
  it.each([
    "plugin/hooks/register.ts",
    "plugin/hooks/policy.ts",
    "src/../plugin/hooks/register.ts",
    "plugin/types/index.d.ts",
    "plugin/tests/gate.test.ts",
    "tests/policy.test.ts",
    "plugin/.claude-plugin/plugin.json",
    "logs-old/other.log",
    "settings.json",
    "src/../../package.json",
  ])("Edit of %s", (path) => {
    expect(resultOf(path)).toBeUndefined();
  });

  it.each([
    `${HOME}\\.bashrc.bak`,
    ".gitignore",
    ".github/dependabot.yml",
    "src/.mcp.json",
    `${HOME}\\.claude.jsonl`,
    ".npmrc.bak",
    "x.npmrc",
    "docs/npmrc.md",
    "src/package.json.bak",
  ])("look-alike %s", (path) => {
    expect(resultOf(path)).toBeUndefined();
  });
});

describe("checkPaths: tools", () => {
  it.each([
    edit(".claude/settings.json"),
    { toolName: "Write", input: { file_path: ".claude/settings.json" } },
    ws("edit_file", { file_path: ".claude/settings.json" }),
    ws("save_file", { file_path: ".claude/settings.json" }),
    ws("append_file", { file_path: ".claude/settings.json" }),
    ws("delete_this_file", { file_path: ".claude/settings.json" }),
    ws("delete_directory", { dir_path: ".claude/settings.json" }),
    ws("move_file", { source_path: ".claude/settings.json", destination_path: "a.md" }),
    ws("move_file", { source_path: "a.md", destination_path: ".claude/settings.json" }),
    ws("github_issue_view", { number: 1, body_file: ".claude/settings.json" }),
  ])("%j denies", (call) => {
    expect(hitOf(call)).toStrictEqual({ result: SETTINGS, path: ".claude/settings.json" });
  });

  it.each([
    edit("package.json"),
    { toolName: "Write", input: { file_path: "package.json" } },
    ws("edit_file", { file_path: "package.json" }),
    ws("save_file", { file_path: "package.json" }),
    ws("append_file", { file_path: "package.json" }),
    ws("delete_this_file", { file_path: "package.json" }),
    ws("delete_directory", { dir_path: "package.json" }),
    ws("move_file", { source_path: "package.json", destination_path: "a.md" }),
    ws("move_file", { source_path: "a.md", destination_path: "package.json" }),
    ws("github_issue_view", { number: 1, body_file: "package.json" }),
  ])("%j asks", (call) => {
    expect(hitOf(call)).toStrictEqual({ result: PACKAGE, path: "package.json" });
  });

  it("lets a deny on one move_file field beat an ask on the other", () => {
    const call = ws("move_file", { source_path: "package.json", destination_path: "~/.bashrc" });
    expect(hitOf(call)).toStrictEqual({ result: shell(".bashrc"), path: "~/.bashrc" });
  });

  it("returns nothing for a move between unprotected paths", () => {
    expect(hitOf(ws("move_file", { source_path: "a.md", destination_path: "b.md" }))).toBe(
      undefined,
    );
  });
});

describe("checkPaths: normalisation", () => {
  it.each<[string, GuardResult | undefined]>([
    [".CLAUDE/Settings.JSON", SETTINGS],
    ["C:/Users\\x/proj\\.claude/settings.json", SETTINGS],
    ["/c/Users/x/.bashrc", shell(".bashrc")],
    ["~/.claude/settings.json", SETTINGS],
    ["~\\.bashrc", shell(".bashrc")],
    ["~/notes.txt", undefined],
    ["src/~/x", undefined],
    ["./package.json", PACKAGE],
    ["src/../package.json", PACKAGE],
    ["C:\\..\\Users\\x\\.bashrc", shell(".bashrc")],
    ["\\Users\\x\\.bashrc", shell(".bashrc")],
  ])("Edit of %s", (path, expected) => {
    expect(resultOf(path)).toStrictEqual(expected);
  });

  it.each([
    ["C:\\Users\\Jose\u0301", "C:\\Users\\Jos\u00e9\\.bashrc"],
    ["C:\\Users\\Jos\u00e9", "C:\\Users\\Jose\u0301\\.bashrc"],
  ])("matches NFC both ways: home %j, path %j", (home, path) => {
    expect(resultOf(path, ctxWith({ homeDirs: [home] }))).toStrictEqual(shell(".bashrc"));
  });

  it("matches a Windows path against a Git Bash home", () => {
    const ctx = ctxWith({ homeDirs: ["/c/Users/x"] });
    expect(resultOf("C:\\Users\\x\\.bashrc", ctx)).toStrictEqual(shell(".bashrc"));
  });

  it.each([
    "\\\\server\\share\\.claude\\settings.json",
    "\\\\server\\share\\..\\.claude\\settings.json",
  ])("denies %s in a UNC project", (path) => {
    const ctx = ctxWith({ projectDirs: ["\\\\server\\share"] });
    expect(resultOf(path, ctx)).toStrictEqual(SETTINGS);
  });

  it("matches context values spelled in other forms", () => {
    const ctx: GuardContext = {
      projectDirs: ["c:/users/X/PROJ"],
      homeDirs: ["/c/Users/x"],
      configFiles: ["C:/USERS/x\\.config/mode-gate/CONFIG.json"],
      logDirs: ["/c/users/x/proj/LOGS"],
    };
    expect(resultOf("package.json", ctx)).toStrictEqual(PACKAGE);
    expect(resultOf("C:\\Users\\x\\.bashrc", ctx)).toStrictEqual(shell(".bashrc"));
    expect(resultOf("C:\\Users\\x\\.config\\mode-gate\\config.json", ctx)).toStrictEqual(CONFIG);
    expect(resultOf("logs\\new.jsonl", ctx)).toStrictEqual(LOG);
  });
});

describe("checkPaths through decide", () => {
  const whole = (tool: string) => ({ tool, kind: "whole" as const, raw: tool });
  const ALLOW_EDIT: RuleSet = { name: "p", allow: [whole("Edit")], ask: [], deny: [] };
  const DENY_ALL: RuleSet = { name: "p", allow: [], ask: [], deny: [whole("*")] };

  const decideWith = (path: string, set: RuleSet) => {
    const call = edit(path);
    const guards = [hitOf(call)?.result].filter((g) => g !== undefined);
    expect(guards).toHaveLength(1);
    return decide({ call, sets: [set], guards, claude: { decision: "allow" }, mode: "mod" });
  };

  it("lets a guard deny beat a profile allow", () => {
    const d = decideWith(".claude/settings.json", ALLOW_EDIT);
    expect(d).toMatchObject({ verdict: "deny", source: "guard", message: SETTINGS.message });
  });

  it("keeps the .mode-gate.json ask against a profile allow", () => {
    expect(decideWith(".mode-gate.json", ALLOW_EDIT)).toMatchObject({
      verdict: "ask",
      source: "guard",
      message: PROJECT_FILE.message,
    });
  });

  it("lets a profile deny * beat a guard ask", () => {
    expect(decideWith("package.json", DENY_ALL)).toMatchObject({
      verdict: "deny",
      source: "rule",
    });
  });
});
