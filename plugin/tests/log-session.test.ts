import type { SessionEndReason } from "claude-code";
import { expect, test } from "claude-code/testing";
import { FLOOR } from "../hooks/engine-version";
import {
  HOME,
  LOG_DIR,
  MOD_VERSION,
  USER_CONFIG,
  begin,
  clear,
  harness,
  linesOf,
  run,
} from "./harness";
import type { Harness } from "./harness";

// The session line: one per session id, queued by session.start, /gate-on, /gate-off and a
// settings change, and written by the queue ahead of the first other line under an unseen id.
// The queue's seen ids are a module variable that may outlive a test, so each test has its own ids.

const TIME_0 = "1970-01-01T00:00:00.000Z";
const SECRET = "FAKE-SECRET-123";
const READ = { tool: "Read", input: { file_path: "x" }, approver: "person" } as const;
const fileOf = (session: string): string => `${LOG_DIR}/tool-calls-1970-01-01-${session}.jsonl`;

// Every line of a file, in order.
const allLines = (h: Harness, path: string): Record<string, unknown>[] =>
  (h.file(path) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);

test("session.start writes a session line with the environment, the mod state and five layers", async ($, on) => {
  const user = { permissions: { allow: ["Read"], defaultMode: "default" } };
  const h = harness(on, { sessionId: "st1", settings: { user } });
  await $.session.start(begin());
  await h.drained();
  const lines = linesOf(h, "session", fileOf("st1"));
  expect(lines).toEqual([
    expect.objectContaining({
      kind: "session",
      time: TIME_0,
      session: "st1",
      trigger: "start",
      platform: "linux",
      hosted: false,
      os: { name: "Linux", release: "6.8.0", arch: "x86_64" },
      container: false,
      interactive: true,
      versions: { claudeCode: FLOOR, mod: MOD_VERSION, model: "test-model" },
      pluginRoot: expect.any(String),
      cwd: "/repo",
      root: "/repo",
      repo: { root: "/repo", remote: null, internal: false, name: null },
      mod: expect.objectContaining({ active: [], startProfiles: [], repoProfiles: [] }),
    }),
  ]);
  const permissions = lines[0]?.["permissions"] as Record<string, unknown>;
  expect(Object.keys(permissions).sort()).toEqual(["flag", "local", "policy", "project", "user"]);
  expect(permissions["user"]).toEqual({ allow: ["Read"], defaultMode: "default", plugins: [] });
});

test("a line before session.start, then the start, then a check: one session line, from the start", async ($, on) => {
  const h = harness(on, { sessionId: "st2" });
  await $.tool.check(READ);
  await h.drained();
  await $.session.start(begin());
  await $.tool.check(READ);
  await h.drained();
  const lines = allLines(h, fileOf("st2"));
  expect(lines.map((l) => l["kind"])).toEqual(["check", "session", "check"]);
  expect(lines[1]).toMatchObject({ trigger: "start" });
});

test("a second session.start under the same id adds no second session line", async ($, on) => {
  const h = harness(on, { sessionId: "st3" });
  await $.session.start(begin());
  await h.drained();
  await $.session.start(begin());
  await h.drained();
  expect(linesOf(h, "session", fileOf("st3"))).toHaveLength(1);
});

test("a started gate's first line under an unseen id comes after a new-session line", async ($, on) => {
  const h = harness(on, { sessionId: "st4", seed: { started: true } });
  await $.tool.check(READ);
  await h.drained();
  const lines = allLines(h, fileOf("st4"));
  expect(lines.map((l) => l["kind"])).toEqual(["session", "check"]);
  expect(lines[0]).toMatchObject({ trigger: "new-session", session: "st4" });
});

test("a session line whose write failed is written again by the next round under that id", async ($, on) => {
  const write = (_path: string, _text: string, call: number): boolean => call === 0;
  const h = harness(on, { sessionId: "st12", seed: { started: true }, write });
  await $.tool.check(READ);
  await h.drained();
  await $.tool.check(READ);
  await h.drained();
  const lines = allLines(h, fileOf("st12"));
  expect(lines.map((l) => l["kind"])).toEqual(["session", "check"]);
  expect(lines[0]).toMatchObject({ trigger: "new-session", session: "st12" });
});

test("/gate-on and /gate-off write a session line with the new active profiles", async ($, on) => {
  const h = harness(on, { sessionId: "st5" });
  await $.session.start(begin());
  await $.command.run(run("gate-on", "git-write"));
  await $.command.run(run("gate-off", "all"));
  await h.drained();
  const lines = linesOf(h, "session", fileOf("st5"));
  expect(lines.map((l) => [l["trigger"], (l["mod"] as { active: unknown }).active])).toEqual([
    ["start", []],
    ["gate-on", ["git-write"]],
    ["gate-off", []],
  ]);
});

test("after /clear the new id's file starts with a session line; the old file gets nothing", async ($, on) => {
  let session = "st6";
  const env = { HOME, MODE_GATE_MACHINE: "box" };
  const h = harness(on, { env, sessionId: () => session });
  await $.session.start(begin());
  await $.command.run(run("gate-on", "git-write"));
  await $.tool.check(READ);
  await h.drained();
  const old = h.file(fileOf("st6"));
  await $.session.end({ ...clear, sessionId: "st6" });
  session = "st7";
  await $.tool.check(READ);
  await h.drained();
  await $.tool.check(READ);
  await h.drained();
  const lines = allLines(h, fileOf("st7"));
  expect(lines.map((l) => l["kind"])).toEqual(["session", "check", "check"]);
  expect(lines[0]).toMatchObject({
    trigger: "new-session",
    session: "st7",
    machine: "box",
    mod: expect.objectContaining({ active: [] }),
  });
  expect(h.file(fileOf("st6"))).toBe(old);
});

const reasons: SessionEndReason[] = [
  "clear",
  "resume",
  "logout",
  "prompt_input_exit",
  "other",
  "unload",
];
for (const reason of reasons)
  test(`session.end with reason ${reason} reads nothing and writes no line`, async ($, on) => {
    const h = harness(on, { sessionId: `end-${reason}` });
    await $.session.start(begin());
    await h.drained();
    const before = h.file(fileOf(`end-${reason}`));
    const failing = h.gate()?.logFailing;
    const from = h.log.length;
    await $.session.end({ ...clear, reason, sessionId: `end-${reason}` });
    await h.drained();
    expect(h.log.slice(from).filter((l) => /^(fs|settings)\./.test(l))).toEqual([]);
    expect(h.file(fileOf(`end-${reason}`))).toBe(before);
    expect(h.gate()?.logFailing).toBe(failing);
  });

test("a settings change writes exactly one line, a session line with the changed rules", async ($, on) => {
  const user = { permissions: { allow: ["Read"] } };
  const h = harness(on, { sessionId: "st8", settings: { user } });
  on("classic.ConfigChange", () => ({}));
  await $.session.start(begin());
  await h.drained();
  const from = allLines(h, fileOf("st8")).length;
  user.permissions.allow.push("Bash(ls)");
  expect(await $.classic.ConfigChange({ source: "user_settings" })).toEqual({});
  await h.drained();
  const added = allLines(h, fileOf("st8")).slice(from);
  expect(added).toEqual([
    expect.objectContaining({
      kind: "session",
      trigger: "config-change",
      permissions: expect.objectContaining({
        user: { allow: ["Read", "Bash(ls)"], plugins: [] },
      }),
    }),
  ]);
});

const machineRows: [string, Parameters<typeof harness>[1], string][] = [
  [
    "MODE_GATE_MACHINE beats the config key",
    { env: { HOME, MODE_GATE_MACHINE: "env-box" } },
    "env-box",
  ],
  [
    "a MODE_GATE_MACHINE set by project settings is ignored",
    {
      env: { HOME, MODE_GATE_MACHINE: "repo-box" },
      settings: { project: { env: { MODE_GATE_MACHINE: "repo-box" } } },
    },
    "cfg-box",
  ],
];
for (const [name, options, machine] of machineRows)
  test(`the machine name: ${name}`, async ($, on) => {
    const session = `m-${machine}`;
    const files = { [USER_CONFIG]: JSON.stringify({ machine: "cfg-box" }) };
    const h = harness(on, { files, ...options, sessionId: session });
    await $.session.start(begin());
    await h.drained();
    expect(linesOf(h, "session", fileOf(session))).toEqual([expect.objectContaining({ machine })]);
  });

test("a rejected session.machine nulls only the OS fields", async ($, on) => {
  const h = harness(on, { sessionId: "st9", machine: null });
  await $.session.start(begin());
  await h.drained();
  expect(linesOf(h, "session", fileOf("st9"))).toEqual([
    expect.objectContaining({
      os: { name: null, release: null, arch: null },
      platform: "linux",
      versions: { claudeCode: FLOOR, mod: MOD_VERSION, model: "test-model" },
      root: "/repo",
    }),
  ]);
});

test("a secret in a settings rule and the credentials of the remote are masked", async ($, on) => {
  const rule = `Bash(curl -H "Authorization: Bearer ${SECRET}" *)`;
  const remote = `https://user:${SECRET}@github.com/o/r.git`;
  const h = harness(on, {
    sessionId: "st10",
    settings: { local: { permissions: { allow: [rule] } } },
    repo: { root: "/repo", remote, internal: false, name: null },
  });
  await $.session.start(begin());
  await h.drained();
  const text = h.file(fileOf("st10")) ?? "";
  expect(linesOf(h, "session", fileOf("st10"))).toHaveLength(1);
  expect(text).not.toContain(SECRET);
  expect(text).toContain("https://***@github.com/o/r.git");
  expect(text).toContain("Authorization: ***");
});

test("the mod version is null when plugin.json has no version", async ($, on) => {
  const h = harness(on, { sessionId: "st11", pluginJson: '{"name":"mode-gate"}' });
  await $.session.start(begin());
  await h.drained();
  const [line] = linesOf(h, "session", fileOf("st11"));
  expect(line?.["versions"]).toMatchObject({ mod: null });
});
