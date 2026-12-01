import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { builtinProfiles } from "../plugin/hooks/builtin-profiles";
import { checkReport } from "../plugin/hooks/commands";
import { loadConfig } from "../plugin/hooks/config";
import { decide } from "../plugin/hooks/policy";
import { USER_CONFIG, fakeDeps } from "./config-fixtures";
import {
  ALLOW,
  ASK,
  CLAUDE_DENY,
  CLAUDE_DENY_DECISION,
  NO_MATCH,
  bash,
  call,
  input,
  ruleDecision,
} from "./fixtures/policy/builders";

const EXAMPLE = readFileSync("examples/config.json", "utf8");
const WS = "mcp__mcp-workspace__";

// The real built-ins; overriding env replaces it whole, so MODE_GATE_CONFIG stays.
const load = (file: string, env: Record<string, string> = {}) =>
  loadConfig(
    fakeDeps(
      { [USER_CONFIG]: file },
      { builtins: builtinProfiles, env: { MODE_GATE_CONFIG: USER_CONFIG, ...env } },
    ),
  );

const loaded = await load(EXAMPLE, { MODE_GATE_PROFILES: "issues,git-write" });
if (!loaded.ok) throw new Error("examples/config.json failed to load");
const { baseline, profiles } = loaded.config;
const issues = profiles["issues"];
const gitWrite = profiles["git-write"];
if (issues === undefined || gitWrite === undefined)
  throw new Error("examples/config.json lacks issues or git-write");

const tool = (name: string) => call(WS + name);
const VALID = { text: `Config: ${USER_CONFIG} (valid)\nWarnings: none`, exitCode: 0 };

const ISSUES_TOOLS = [
  "github_issue_create",
  "github_issue_edit",
  "github_issue_comment",
  "github_pr_create",
  "github_subissue_add",
  "github_subissue_remove",
  "github_review_comment_reply",
  "github_review_thread_resolve",
  "github_label_list",
  "github_subissue_list",
];

describe("examples/config.json through /gate-check", () => {
  it("an empty file is valid with no warnings", async () => {
    expect(checkReport(await load("{}"))).toStrictEqual(VALID);
  });

  it("the example is valid with no warnings and starts issues and git-write", () => {
    expect(checkReport(loaded)).toStrictEqual(VALID);
    expect(loaded.startProfiles).toStrictEqual(["issues", "git-write"]);
  });
});

describe("examples/config.json profiles", () => {
  it("issues allows the pinned mcp-workspace GitHub tools", () => {
    expect(issues.allow.map((r) => r.raw)).toStrictEqual(ISSUES_TOOLS.map((t) => WS + t));
    expect(issues.delegable).toBe(true);
    expect(issues.ask).toStrictEqual([]);
    expect(issues.deny).toStrictEqual([]);
  });

  it("git-write is the built-in plus the mcp-workspace git tools", () => {
    expect(gitWrite.allow.map((r) => r.raw)).toStrictEqual([
      ...builtinProfiles["git-write"].allow,
      WS + "git_branch",
      WS + "git_commit",
      WS + "git_push",
    ]);
    expect(gitWrite.delegable).toBe(true);
  });
});

describe("example issues through decide", () => {
  it.each(ISSUES_TOOLS)("%s, issues on, Claude Code ask", (t) => {
    expect(decide(input(tool(t), [baseline, issues], ASK))).toStrictEqual(
      ruleDecision("allow", WS + t, "issues"),
    );
  });

  it.each(ISSUES_TOOLS)("%s, issues off, Claude Code ask", (t) => {
    expect(decide(input(tool(t), [baseline], ASK))).toStrictEqual(NO_MATCH);
  });

  it("github_issue_set_status stays out of issues", () => {
    expect(decide(input(tool("github_issue_set_status"), [baseline, issues], ASK))).toStrictEqual(
      NO_MATCH,
    );
  });

  it("github_issue_view is a baseline read", () => {
    expect(decide(input(tool("github_issue_view"), [baseline], ASK))).toStrictEqual(
      ruleDecision("allow", WS + "github_issue_view", "baseline"),
    );
  });

  it("github_issue_create under a Claude Code deny stays denied", () => {
    expect(
      decide(input(tool("github_issue_create"), [baseline, issues], CLAUDE_DENY)),
    ).toStrictEqual(CLAUDE_DENY_DECISION);
  });
});

describe("example git-write through decide", () => {
  it.each(["git_branch", "git_commit", "git_push"])("%s is allowed", (t) => {
    expect(decide(input(tool(t), [baseline, gitWrite], ASK))).toStrictEqual(
      ruleDecision("allow", WS + t, "git-write"),
    );
  });

  it.each(["git_push_force", "git_branch_delete"])("%s stays out", (t) => {
    expect(decide(input(tool(t), [baseline, gitWrite], ASK))).toStrictEqual(NO_MATCH);
  });
});

// No assignment.ts yet: the subagent's effective set is built by hand.
describe("example git-write in a subagent", () => {
  const agentPush = { ...bash("git push"), agentId: "a1" };

  it("is denied when git-write is not assigned to the subagent", () => {
    const unheld = [baseline, { ...gitWrite, allow: [] }];
    expect(decide(input(agentPush, unheld, ALLOW))).toStrictEqual({
      verdict: "deny",
      source: "subagent-bash",
    });
  });

  it("is allowed when git-write is assigned to the subagent", () => {
    expect(decide(input(agentPush, [baseline, gitWrite], ALLOW))).toStrictEqual(
      ruleDecision("allow", "Bash(git push)", "git-write"),
    );
  });
});
