import { expect, test } from "claude-code/testing";
import type { Engine } from "claude-code/testing";
import { HOME, USER_CONFIG, begin, clear, harness, run } from "./harness";
import type { Harness } from "./harness";

// Native mode: no user file, or one with "base": "native". Claude Code's own permissions decide.

const LOG = `${HOME}/.claude/mode-gate/logs/tool-calls-1970-01-01-s1.jsonl`;
const checksOf = (h: Harness): Record<string, unknown>[] =>
  (h.file(LOG) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e["kind"] === "check");
const LS = { tool: "Bash", command: "ls" } as const;
const ASKED = { tool: "Bash", input: { command: "ls" }, approver: "person" } as const;
const RAN = { result: "bottom: ran" };
const NATIVE_FILE = { [USER_CONFIG]: JSON.stringify({ base: "native" }) };

const agentCheck = (prompt: string) => ({
  tool: "Agent",
  input: { prompt, description: "d", subagent_type: "general-purpose" },
  tool_use_id: "t1",
  approver: "person" as const,
});

test("no user file: tool.call does not deny a subagent's Bash call", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual(RAN);
  const tools = h.log.filter((c) => c.startsWith("tool."));
  expect(tools).toEqual(["tool.check Bash", "tool.run Bash"]);
});

test("no user file: Claude Code's Bash allow stands and is logged without a user file", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  const edit = { tool: "Edit", input: { file_path: "/repo/.claude/settings.json" } };
  expect(await $.tool.check({ ...edit, approver: "person" })).toMatchObject({ decision: "deny" });
  expect(await $.tool.check(ASKED)).toEqual({ decision: "allow" });
  await h.drained();
  expect(checksOf(h).map((e) => [e["tool"], e["verdict"]])).toEqual([
    ["Edit", "deny"],
    ["Bash", "allow"],
  ]);
});

test("a native user file logs its decisions", async ($, on) => {
  const h = harness(on, { files: NATIVE_FILE });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual({ decision: "allow" });
  await h.drained();
  expect(checksOf(h)).toHaveLength(1);
  expect(checksOf(h)[0]).toMatchObject({ verdict: "allow", source: "claude-code" });
});

test("no user file: an Agent marker naming an unknown profile is denied", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("mode-gate-profiles: nope\nlist the files"))).toMatchObject({
    decision: "deny",
    reason: "mode-gate: unknown profiles: nope",
  });
  expect(h.gate()?.pending).toBeUndefined();
});

test("no user file: /gate-why shows the empty text", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toBe("No verdicts logged in this session.");
});

const BAND = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 5,
  bodyColumns: 80,
  scroll: { offset: 0, bodyRows: 5 },
  view: {},
};

const bandText = async ($: Engine): Promise<string | undefined> => {
  const ui = await $.ui.mount({
    plugin: "mode-gate",
    surface: "terminal",
    component: "AbovePrompt",
    props: BAND,
  });
  return (await ui.find({ type: "Text" }))?.text;
};

const STARTED = { files: {}, env: { HOME, MODE_GATE_PROFILES: "git-write" } };

test("no user file: MODE_GATE_PROFILES starts a built-in", async ($, on) => {
  harness(on, STARTED);
  await $.session.start(begin());
  expect(await bandText($)).toBe("mode-gate: native + git-write");
});

test("no user file: MODE_GATE_PROFILES applies again after /clear", async ($, on) => {
  const h = harness(on, STARTED);
  await $.session.start(begin());
  // The start's session line loads nothing after the reset once the queue is drained.
  await h.drained();
  await $.session.end(clear);
  expect(h.gate()?.active).toEqual([]);
  await $.tool.check(ASKED);
  expect(h.gate()?.active).toEqual(["git-write"]);
  expect(await bandText($)).toBe("mode-gate: native + git-write");
});

test("no user file: MODE_GATE_PROFILES applies after two /clears in a row", async ($, on) => {
  const h = harness(on, STARTED);
  await $.session.start(begin());
  await h.drained();
  await $.session.end(clear);
  await $.session.end(clear);
  await $.tool.check(ASKED);
  expect(h.gate()?.active).toEqual(["git-write"]);
  expect(await bandText($)).toBe("mode-gate: native + git-write");
});

test("no user file: /gate-on switches a built-in on", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-on", "git-write"));
  expect(text).toContain("Switched on: git-write");
  expect(h.gate()?.active).toEqual(["git-write"]);
});

test("no user file: /gate-on switches a repo profile on and the band shows it", async ($, on) => {
  const project = { profiles: { "repo-push": { description: "d", allow: ["Bash(git push *)"] } } };
  const h = harness(on, { files: { "/repo/.mode-gate.json": JSON.stringify(project) } });
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-on", "repo-push"));
  expect(text).toContain("Switched on: repo-push");
  expect(h.gate()?.repoProfiles).toMatchObject({ "repo-push": { name: "repo-push" } });
  expect(await bandText($)).toBe("mode-gate: native + repo-push");
});

// /gate-setup reload: repo profiles are native-only, so the reload into mod mode switches them off.

const PROJECT_FILE = {
  "/repo/.mode-gate.json": JSON.stringify({
    profiles: { "repo-push": { description: "d", allow: ["Bash(git push *)"] } },
  }),
};
const BOTH = ["git-write", "repo-push"];
const DELEGATED = {
  assignments: { a1: { parent: "main", profiles: BOTH } },
  pending: { t9: { requested: BOTH, caller: "main" } },
};

const switchBoth = async ($: Engine): Promise<void> => {
  await $.command.run(run("gate-on", "git-write"));
  await $.command.run(run("gate-on", "repo-push"));
};

const expectRepoProfileGone = async ($: Engine, h: Harness): Promise<void> => {
  expect(await bandText($)).toBe("mode-gate: baseline + git-write");
  expect(h.gate()?.active).toEqual(["git-write"]);
  expect(h.gate()?.repoProfiles).toBeUndefined();
  expect(h.gate()?.assignments).toEqual({ a1: { parent: "main", profiles: ["git-write"] } });
  expect(h.gate()?.pending).toEqual({ t9: { requested: ["git-write"], caller: "main" } });
};

test("no user file: /gate-setup write switches repo profiles off and revokes them", async ($, on) => {
  const h = harness(on, { files: PROJECT_FILE, seed: DELEGATED });
  await $.session.start(begin());
  await switchBoth($);
  expect(await bandText($)).toBe("mode-gate: native + git-write, repo-push");
  const { exitCode } = await $.command.run(run("gate-setup", "write"));
  expect(exitCode).toBe(0);
  await expectRepoProfileGone($, h);
});

// The read override stands in for the hand edit: the user file reads native until the edit.
test("a native file switched to mod by hand: /gate-setup add revokes repo profiles", async ($, on) => {
  let userText = JSON.stringify({ base: "native" });
  const files = new Map(Object.entries({ ...PROJECT_FILE, [USER_CONFIG]: userText }));
  const h = harness(on, {
    files: Object.fromEntries(files),
    seed: DELEGATED,
    settings: { local: { permissions: { allow: ["Bash(npm run check)"] } } },
    read: (path) =>
      Promise.resolve(path === USER_CONFIG ? userText : (files.get(path) ?? `missing ${path}`)),
  });
  await $.session.start(begin());
  await switchBoth($);
  userText = "{}";
  const { exitCode } = await $.command.run(run("gate-setup", "add"));
  expect(exitCode).toBe(0);
  await expectRepoProfileGone($, h);
});
