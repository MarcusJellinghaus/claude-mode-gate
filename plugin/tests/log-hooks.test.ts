import { expect, test } from "claude-code/testing";
import type { Engine } from "claude-code/testing";
import { HOME, USER_CONFIG, begin, clear, harness, hold, run } from "./harness";
import type { Harness, HarnessOptions } from "./harness";

// The logging hooks decide nothing: each returns what the hooks beneath gave. The kit copies an
// answer across a plugin's boundary, so the rows compare by value, not by identity.

const PROVIDER = { plugin: "engine", tier: "core" } as const;
const CALL = { tool_name: "Read", tool_input: { file_path: "x" } } as const;

// No tool.list row: a test's $ has no tool.list, and the kit refuses a test hook's own
// $.tool.list() (only a hooks module that calls it may). plugin:validate still checks the event.

test("tool.describe passes through the answer beneath", async ($, on) => {
  const marked = { description: "marked" };
  on("tool.describe", () => marked);
  const e = { tool: "Read", description: "reads", provider: PROVIDER };
  expect(await $.tool.describe(e)).toEqual(marked);
});

test("tool.offer for a list passes through the answer beneath", async ($, on) => {
  const marked = { isOffered: false };
  on("tool.offer", () => marked);
  const e = { tool: "Read", provider: PROVIDER, for: "list" } as const;
  expect(await $.tool.offer(e)).toEqual(marked);
});

test("skill.prompt passes through the answer beneath", async ($, on) => {
  const marked = { text: "marked" };
  on("skill.prompt", () => marked);
  expect(await $.skill.prompt({ skill: "commit", text: "commit it" })).toEqual(marked);
});

test("tool.judge passes through the answer beneath", async ($, on) => {
  const marked = { decision: "ask", reason: "marked" } as const;
  on("tool.judge", () => marked);
  const e = { tool: "Read", input: { file_path: "x" }, tool_use_id: "t1" };
  expect(await $.tool.judge(e)).toEqual(marked);
});

test("classic.PermissionRequest passes through the answer beneath", async ($, on) => {
  const marked = { decision: { behavior: "deny", message: "marked" } } as const;
  on("classic.PermissionRequest", () => marked);
  expect(await $.classic.PermissionRequest(CALL)).toEqual(marked);
});

test("classic.PermissionDenied passes through the answer beneath", async ($, on) => {
  const marked = { retry: true } as const;
  on("classic.PermissionDenied", () => marked);
  const e = { ...CALL, tool_use_id: "t1", reason: "no" };
  expect(await $.classic.PermissionDenied(e)).toEqual(marked);
});

test("classic.PostToolUse passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.PostToolUse", () => marked);
  const e = { ...CALL, tool_use_id: "t1", tool_response: "ok" };
  expect(await $.classic.PostToolUse(e)).toEqual(marked);
});

test("classic.PostToolUseFailure passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.PostToolUseFailure", () => marked);
  const e = { ...CALL, tool_use_id: "t1", error: "failed" };
  expect(await $.classic.PostToolUseFailure(e)).toEqual(marked);
});

test("classic.ConfigChange passes through the answer beneath", async ($, on) => {
  const marked = { block: "marked" };
  on("classic.ConfigChange", () => marked);
  expect(await $.classic.ConfigChange({ source: "user_settings" })).toEqual(marked);
});

test("classic.UserPromptSubmit passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.UserPromptSubmit", () => marked);
  expect(await $.classic.UserPromptSubmit({ prompt: "hi" })).toEqual(marked);
});

test("classic.SubagentStart passes through the answer beneath", async ($, on) => {
  const marked = { additionalContext: ["marked"] };
  on("classic.SubagentStart", () => marked);
  const e = { agent_id: "a1", agent_type: "Explore" };
  expect(await $.classic.SubagentStart(e)).toEqual(marked);
});

test("the catch-all command.run passes an unknown command through", async ($, on) => {
  const marked = { text: "marked" };
  on("command.run", () => marked);
  expect(await $.command.run(run("other"))).toEqual(marked);
});

test("the catch-all command.run does not hide a gate-* answer", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const status = await $.command.run(run("gate-status"));
  expect(status.text).toMatch(/^Base(line)?: .*\nActive profiles: /);
});

// A .catch on the catch-all would answer in place of this one.
test("the catch-all command.run leaves a failing gate-* command its own text", async ($, on) => {
  harness(on, { root: null });
  const status = await $.command.run(run("gate-status"));
  expect(status).toEqual({ text: "mode-gate: /gate-status failed, nothing changed." });
});

// Log rows: every check line lands in this session's file of the day, written by the queue after
// the hook returned. Every look at a log file or at logFailing awaits drained() first.

const DIR = `${HOME}/.claude/mode-gate/logs`;
const fileOf = (day: string, session = "s1", part = ""): string =>
  `${DIR}/tool-calls-${day}-${session}${part}.jsonl`;
const LOG = fileOf("1970-01-01");
const TIME_0 = "1970-01-01T00:00:00.000Z";
const ASKED = { tool: "Bash", input: { command: "ls" }, approver: "person" } as const;
const READ_X = { tool: "Read", input: { file_path: "x" }, approver: "person" } as const;
const LS = { tool: "Bash", command: "ls" } as const;
const SECRET = "FAKE-SECRET-123";
const SECRET_DENY = {
  decision: "deny",
  rule: `Bash(curl -H "Authorization: Bearer ${SECRET}" *)`,
} as const;
const FAILED = "mode-gate: /gate-status failed, nothing changed.";

interface Lists {
  allow?: string[];
  ask?: string[];
  deny?: string[];
}
const configured = (baseline: Lists): HarnessOptions => ({
  files: { [USER_CONFIG]: JSON.stringify({ baseline }) },
});

// The check lines only, so the lines later steps add leave the counts alone.
const entries = (h: Harness, path = LOG): Record<string, unknown>[] =>
  (h.file(path) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e["kind"] === "check");
const logWrites = (h: Harness): string[] =>
  h.log.filter((l) => l.startsWith("fs.write ") && l.includes("/tool-calls-"));
const statusOf = async ($: Engine): Promise<string | undefined> =>
  (await $.command.run(run("gate-status"))).text;

// Holds every log write once armed, so a test arms it after the start's session line landed.
function armedHold(): {
  held: ReturnType<typeof hold>;
  arm: () => void;
  write: () => boolean | Promise<boolean>;
} {
  const held = hold();
  let armed = false;
  return {
    held,
    arm: () => {
      armed = true;
    },
    write: () => (armed ? held.wait().then(() => false) : false),
  };
}

test("the queue's work ends before drained() resolves", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual({ decision: "allow" });
  await h.drained();
  expect(entries(h)).toHaveLength(1);
});

test("a tool.check writes one check line to the default folder, native and without a user file", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  // The start queues its session line; only the check's enqueue counts here.
  const from = h.log.length;
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toEqual([
    expect.objectContaining({
      kind: "check",
      time: TIME_0,
      session: "s1",
      verdict: "allow",
      source: "claude-code",
      tool: "Bash",
      command: "ls",
      promptId: "p1",
    }),
  ]);
  expect(h.log.slice(from).filter((l) => l.startsWith("session.waitUntil"))).toEqual([
    "session.waitUntil mode-gate log",
  ]);
});

// No session.start: its session line would be the first write.
test("the first write creates the folder's part 1; before it the folder shows and /gate-why is empty", async ($, on) => {
  const h = harness(on);
  expect((await statusOf($))?.split("\n").at(-1)).toBe(`Log: on, ${DIR}`);
  expect((await $.command.run(run("gate-why"))).text).toBe("No verdicts logged in this session.");
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(h.gate()?.logFailing).toBeUndefined();
  expect((await statusOf($))?.split("\n").at(-1)).toBe(`Log: on, ${LOG}`);
});

test("the hook returns before the write finishes, and the line still lands", async ($, on) => {
  const { held, arm, write } = armedHold();
  const h = harness(on, { write });
  await $.session.start(begin());
  await h.drained();
  arm();
  expect(await $.tool.check(ASKED)).toMatchObject({ decision: "ask" });
  await held.reached;
  expect(entries(h)).toEqual([]);
  held.release();
  await h.drained();
  expect(entries(h)).toHaveLength(1);
});

// The second round's fields read session.root with the drain's `$`, long after its hook returned.
test("$ calls the queue makes after the hook returned still run", async ($, on) => {
  const { held, arm, write } = armedHold();
  const h = harness(on, { write });
  await $.session.start(begin());
  await h.drained();
  arm();
  await $.tool.check(ASKED);
  await held.reached;
  await $.tool.check(READ_X);
  held.release();
  await h.drained();
  expect(entries(h)[1]).toMatchObject({ tool: "Read", path: "x", insideRoot: true });
});

test("/gate-why right after a tool.check shows that verdict", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toMatch(/^Last 1 verdicts \(this session\):\n.* ask Bash source=bash-downgrade /);
});

test("parallel calls keep their order", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const ids = ["t1", "t2", "t3"];
  await Promise.all(ids.map((id) => $.tool.check({ ...ASKED, tool_use_id: id })));
  await h.drained();
  expect(entries(h).map((e) => e["toolCallId"])).toEqual(ids);
});

test("lines queued while a write is held go out in one more fs.write", async ($, on) => {
  const { held, arm, write } = armedHold();
  const h = harness(on, { write });
  await $.session.start(begin());
  await h.drained();
  const before = logWrites(h).length;
  arm();
  await $.tool.check({ ...ASKED, tool_use_id: "t1" });
  await held.reached;
  await $.tool.check({ ...ASKED, tool_use_id: "t2" });
  await $.tool.check({ ...ASKED, tool_use_id: "t3" });
  held.release();
  await h.drained();
  expect(entries(h).map((e) => e["toolCallId"])).toEqual(["t1", "t2", "t3"]);
  expect(logWrites(h)).toHaveLength(before + 2);
});

test("a part over 1 MiB continues in -2", async ($, on) => {
  const full = `${"x".repeat(1024 * 1024 - 1)}\n`;
  const h = harness(on, { files: { [USER_CONFIG]: "{}", [LOG]: full } });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(h.file(LOG)).toBe(full);
  expect(entries(h, fileOf("1970-01-01", "s1", "-2"))).toHaveLength(1);
});

test("a new UTC day starts a new file at part 1", async ($, on) => {
  const old = fileOf("1970-01-01", "s1", "-3");
  const h = harness(on, { files: { [USER_CONFIG]: "{}", [old]: "old\n" }, clock: 86_400_000 });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h, fileOf("1970-01-02"))).toHaveLength(1);
  expect(h.file(old)).toBe("old\n");
});

const verdictRows: {
  name: string;
  options: HarnessOptions;
  gateOn?: string;
  check: Parameters<Engine["tool"]["check"]>[0];
  entry: Record<string, unknown>;
}[] = [
  {
    name: "an allow by a profile rule",
    options: configured({}),
    gateOn: "git-write",
    check: { tool: "Bash", input: { command: "git commit -m x" }, approver: "person" },
    entry: {
      verdict: "allow",
      source: "rule",
      rule: "Bash(git commit -m *)",
      profile: "git-write",
    },
  },
  {
    name: "an unmatched Bash ask",
    options: configured({}),
    check: ASKED,
    entry: { verdict: "ask", source: "bash-downgrade", rule: null, profile: null },
  },
  {
    name: "a deny by a baseline rule",
    options: configured({ deny: ["Read"] }),
    check: READ_X,
    entry: { verdict: "deny", source: "rule", tool: "Read", rule: "Read", profile: "baseline" },
  },
  {
    name: "a Claude Code allow under an ask ceiling",
    options: configured({}),
    check: { ...READ_X, ceiling: "ask" },
    entry: { verdict: "ask", source: "claude-code", tool: "Read", ceiling: "ask" },
  },
  {
    name: "an allow the version check turns off",
    options: { ...configured({}), version: { version: "2.1.300", base: "2.1.300" } },
    gateOn: "git-write",
    check: { tool: "Bash", input: { command: "git commit -m x" }, approver: "person" },
    entry: { verdict: "ask", source: "version", rule: "Bash(git commit -m *)" },
  },
];
for (const { name, options, gateOn, check, entry } of verdictRows)
  test(`the log holds one check line for ${name}`, async ($, on) => {
    const h = harness(on, options);
    await $.session.start(begin());
    if (gateOn !== undefined) await $.command.run(run("gate-on", gateOn));
    await $.tool.check(check);
    await h.drained();
    expect(entries(h)).toHaveLength(1);
    expect(entries(h)[0]).toMatchObject({ kind: "check", time: TIME_0, agent: "main", ...entry });
  });

const logDirRows: [string, Record<string, string>, string][] = [
  ["a relative logDir", { [USER_CONFIG]: '{"logDir":"out"}' }, "/repo/out"],
  ["an absolute logDir", { [USER_CONFIG]: '{"logDir":"/var/l"}' }, "/var/l"],
  ["an invalid user file", { [USER_CONFIG]: "{" }, DIR],
  [
    "a valid user file beside an invalid project file",
    { [USER_CONFIG]: '{"logDir":"out"}', "/repo/.mode-gate.json": "{" },
    "/repo/out",
  ],
];
for (const [name, files, dir] of logDirRows)
  test(`with ${name} the log folder is ${dir}`, async ($, on) => {
    const h = harness(on, { files });
    await $.session.start(begin());
    await $.tool.check(ASKED);
    await h.drained();
    expect(entries(h, `${dir}/tool-calls-1970-01-01-s1.jsonl`)).toHaveLength(1);
  });

const noHomeRows: [string, HarnessOptions][] = [
  [
    "no home folder",
    { env: { MODE_GATE_CONFIG: "/cfg/mg.json" }, files: { "/cfg/mg.json": "{}" } },
  ],
  ["a repo-set HOME", { env: { HOME }, settings: { project: { env: { HOME } } } }],
];
for (const [name, options] of noHomeRows)
  test(`with ${name} nothing is written and the log fails for want of a home folder`, async ($, on) => {
    const h = harness(on, options);
    await $.session.start(begin());
    await $.tool.check(ASKED);
    await h.drained();
    expect(logWrites(h)).toEqual([]);
    expect(await statusOf($)).toContain("Log: failing (no home folder)");
    expect((await $.command.run(run("gate-why"))).text).toBe("Log: failing (no home folder)");
  });

test("a Bash check makes no fs.stat call", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await h.drained();
  const from = h.log.length;
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(h.log.slice(from).filter((l) => l.startsWith("fs.stat"))).toEqual([]);
});

// Answers a config read from `files` and hands a read of today's part to `onLog`.
function readWith(
  files: Record<string, string>,
  onLog: (call: number) => Promise<string>,
): (path: string) => Promise<string> {
  const texts = new Map(Object.entries(files));
  let calls = 0;
  return (path) =>
    path === LOG ? onLog(calls++) : Promise.resolve(texts.get(path) ?? `missing ${path}`);
}

test("a rejected log read sets logFailing and leaves the file unchanged", async ($, on) => {
  const files = { [USER_CONFIG]: "{}", [LOG]: "seed\n" };
  const read = readWith(files, () => Promise.reject(new Error("locked")));
  const h = harness(on, { files, read });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toMatchObject({ decision: "ask" });
  await h.drained();
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
  expect(h.file(LOG)).toBe("seed\n");
});

// Without a clock there is no settle(): /gate-status waits for the queue instead.
test("a rejected clock sets logFailing and writes no line", async ($, on) => {
  const h = harness(on, { clock: false });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  expect(await statusOf($)).toContain(`Log: failing (no clock), ${DIR}`);
  expect(h.gate()?.logFailing).toBe("no clock");
  expect(h.file(LOG)).toBeUndefined();
});

test("two overlapping writes both land", async ($, on) => {
  const held = hold();
  const seed = '{"kind":"seed"}\n';
  const files = { [USER_CONFIG]: "{}", [LOG]: seed };
  const read = readWith(files, (call) =>
    call === 0 ? held.wait().then(() => seed) : Promise.resolve(seed),
  );
  // No session.start: its session line would take the held read, and a written file skips the override.
  const h = harness(on, { files, read });
  await $.tool.check(ASKED);
  await held.reached;
  await $.tool.check(ASKED);
  held.release();
  await h.drained();
  expect(entries(h)).toHaveLength(2);
  expect(h.file(LOG)?.startsWith(seed)).toBe(true);
});

test("a failed first write does not stop the second, and the good write clears logFailing", async ($, on) => {
  let refuse = true;
  const h = harness(on, { write: () => refuse });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
  expect(await statusOf($)).toContain("Log: failing (");
  refuse = false;
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(h.gate()?.logFailing).toBeUndefined();
});

test("a failed write leaves the verdict, shows Log: failing and survives /clear", async ($, on) => {
  let refuse = true;
  const options = configured({ allow: ["Bash(ls)"], deny: ["Read"] });
  const h = harness(on, { ...options, write: () => refuse });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toMatchObject({
    decision: "allow",
    reason: "mode-gate: allow by rule Bash(ls) (baseline)",
  });
  expect(await $.tool.check(READ_X)).toMatchObject({
    decision: "deny",
    reason: "mode-gate: deny by rule Read (baseline)",
  });
  await h.drained();
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
  await $.session.end(clear);
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
  refuse = false;
  await $.tool.check(ASKED);
  await h.drained();
  expect(h.gate()?.logFailing).toBeUndefined();
  expect(entries(h)).toHaveLength(1);
});

test("a refused fs.list still answers /gate-status, with the log failing and the folder", async ($, on) => {
  const h = harness(on, { files: { [USER_CONFIG]: "{}", [LOG]: "" }, refuseList: true });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
  const status = await statusOf($);
  expect(status).not.toBe(FAILED);
  expect(status).toMatch(/^Base(line)?: .*\nActive profiles: /);
  expect(status?.split("\n").at(-1)).toMatch(
    /^Log: failing \(.+\), \/home\/u\/\.claude\/mode-gate\/logs$/,
  );
});

test("a rejected session.root logs Claude Code's deny with insideRoot null", async ($, on) => {
  const baseline = { name: "baseline", allow: [], ask: [], deny: [] };
  const config = {
    ok: false as const,
    errors: [],
    baseline,
    logDir: DIR,
    warnings: [],
    startProfiles: [] as [],
  };
  const deny = { decision: "deny", reason: "core says no" } as const;
  const h = harness(on, { root: null, seed: { config }, check: () => deny });
  await $.session.start(begin());
  const edit = { tool: "Edit", input: { file_path: "/repo/x" }, approver: "person" } as const;
  expect(await $.tool.check(edit)).toEqual(deny);
  await h.drained();
  expect(entries(h)).toEqual([
    expect.objectContaining({ tool: "Edit", path: "/repo/x", insideRoot: null }),
  ]);
  expect(h.gate()?.logFailing).toBeUndefined();
});

test("a tool.check without an approver logs none; a tool.call deny logs no approver", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check({ tool: "Bash", input: { command: "ls" } });
  await $.tool.call({ ...LS, agentId: "a1" });
  await h.drained();
  const [check, call] = entries(h);
  expect(check).toMatchObject({ approver: "none" });
  expect(call).toMatchObject({ source: "subagent-bash", agent: "a1" });
  expect(call).not.toHaveProperty("approver");
});

test("a rejected session id skips the line and shows Log: failing (no session id)", async ($, on) => {
  const h = harness(on, { sessionId: null });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(logWrites(h)).toEqual([]);
  expect(h.gate()?.logFailing).toBe("no session id");
  expect(await statusOf($)).toContain(`Log: failing (no session id), ${DIR}`);
  expect((await $.command.run(run("gate-why"))).text).toBe("Log: failing (no session id)");
});

test("Claude Code's deny stands without a session id, and no line is written", async ($, on) => {
  const h = harness(on, { ...configured({}), sessionId: null, check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  await h.drained();
  expect(logWrites(h)).toEqual([]);
  expect(h.gate()?.logFailing).toBe("no session id");
});

// root null makes the lazy load throw: no session.start has stored a config.
test("a gate that cannot be loaded writes nothing and leaves the verdict", async ($, on) => {
  const h = harness(on, { root: null, check: () => SECRET_DENY });
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  await h.drained();
  expect(logWrites(h)).toEqual([]);
  expect(h.writes).toEqual([]);
});

test("a hook that fires before session.start still gets its line", async ($, on) => {
  const h = harness(on);
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
});

test("lines queued before a /clear land in the old session's file with the old ids", async ($, on) => {
  const { held, arm, write } = armedHold();
  let session = "s1";
  let prompt = "p1";
  const h = harness(on, { write, sessionId: () => session, promptId: () => prompt });
  await $.session.start(begin());
  await h.drained();
  arm();
  await $.tool.check({ ...ASKED, tool_use_id: "t1" });
  await held.reached;
  await $.tool.check({ ...ASKED, tool_use_id: "t2" });
  await $.session.end(clear);
  session = "s2";
  prompt = "p2";
  held.release();
  await h.drained();
  expect(entries(h).map((e) => [e["toolCallId"], e["session"], e["promptId"]])).toEqual([
    ["t1", "s1", "p1"],
    ["t2", "s1", "p1"],
  ]);
  expect(h.file(fileOf("1970-01-01", "s2"))).toBeUndefined();
});

const SECRET_BASH = `curl -H "Authorization: Bearer ${SECRET}" x`;
const secretRows: [string, Lists][] = [
  ["allowed", { allow: ["Bash(curl *)"] }],
  ["asked", {}],
];
for (const [name, baseline] of secretRows)
  test(`an ${name} Bash command holding a secret is masked in the file`, async ($, on) => {
    const h = harness(on, configured(baseline));
    await $.session.start(begin());
    await $.tool.check({ tool: "Bash", input: { command: SECRET_BASH }, approver: "person" });
    await h.drained();
    expect(entries(h)).toHaveLength(1);
    expect(h.file(LOG)).toContain("curl -H");
    expect(h.file(LOG)).not.toContain(SECRET);
  });

test("Claude Code's deny logs its rule masked in claude.rule", async ($, on) => {
  const h = harness(on, { ...configured({}), check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).toMatchObject({
    verdict: "deny",
    source: "claude-code",
    rule: null,
    claude: { rule: expect.stringContaining("Authorization: ***") },
  });
  expect(h.file(LOG)).not.toContain(SECRET);
});

test("Claude Code's deny stands when the log write fails", async ($, on) => {
  const h = harness(on, { ...configured({}), write: () => true, check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  await h.drained();
  expect(h.gate()?.logFailing).toEqual(expect.any(String));
});

const line = (session: string, time: string, kind = "check"): string =>
  JSON.stringify({ kind, time, session, verdict: "ask", source: "x", tool: "Bash" }) + "\n";

test("/gate-why reads the parts in order and shows only this session's check lines", async ($, on) => {
  const files = {
    [USER_CONFIG]: "{}",
    [fileOf("1970-01-01", "s1", "-10")]: line("s1", "t3"),
    [fileOf("1970-01-01", "s1", "-2")]: line("s1", "t2"),
    [LOG]: line("s1", "t1") + line("s1", "tx", "prompted"),
    [fileOf("1970-01-01", "s2")]: line("s2", "ty"),
  };
  harness(on, { files });
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-why"));
  expect(text?.split("\n").map((r) => r.split(" ")[0])).toEqual(["Last", "t1", "t2", "t3"]);
});

test("a successful write while logFailing is unset writes no state", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  const before = h.writes.length;
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(h.writes).toHaveLength(before);
});

test("a second check reads the first's line back, past a read override", async ($, on) => {
  const files = configured({}).files ?? {};
  const read = readWith(files, () => Promise.reject(new Error("not seeded")));
  const h = harness(on, { files, read });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toHaveLength(2);
  expect(h.gate()?.logFailing).toBeUndefined();
});

test("the line's time comes from the clock", async ($, on) => {
  const h = harness(on, { ...configured({}), clock: 1000 });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)[0]).toMatchObject({ time: "1970-01-01T00:00:01.000Z" });
});

// A denied call has no done line, so its check line is the only one with the mode.
test("a check line carries the engine's permission mode, a denied call's too", async ($, on) => {
  const h = harness(on, { ...configured({ deny: ["Bash(ls)"] }), permissionMode: "auto" });
  await $.session.start(begin());
  await $.tool.check(READ_X);
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)).toEqual([
    expect.objectContaining({ tool: "Read", permissionMode: "auto" }),
    expect.objectContaining({ tool: "Bash", verdict: "deny", permissionMode: "auto" }),
  ]);
});

test("a check line leaves the permission mode out when the engine gives none", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await h.drained();
  expect(entries(h)[0]).not.toHaveProperty("permissionMode");
});

test("a tool.call deny is one line and never reaches tool.check", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toHaveProperty("deny");
  await h.drained();
  expect(h.log).not.toContain("tool.check Bash");
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).toMatchObject({ verdict: "deny", source: "subagent-bash", tool: "Bash" });
});

// The kit gives every $.tool.call a tool_use_id, so the line carries a toolCallId.
test("an allowed tool.call logs only its check's line", async ($, on) => {
  const h = harness(on, configured({ allow: ["Bash(ls)"] }));
  await $.session.start(begin());
  expect(await $.tool.call(LS)).toEqual({ result: "bottom: ran" });
  await h.drained();
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).toMatchObject({
    verdict: "allow",
    source: "rule",
    rule: "Bash(ls)",
    profile: "baseline",
    toolCallId: expect.any(String),
  });
});

test("the line carries toolCallId only when the query has a tool_use_id", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check({ ...ASKED, tool_use_id: "t1" });
  await $.tool.check(ASKED);
  await h.drained();
  const [withId, without] = entries(h);
  expect(withId).toMatchObject({ toolCallId: "t1", agent: "main" });
  expect(without).not.toHaveProperty("toolCallId");
});

test("the line names the agent id, and a non-string tool is null", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check({ ...ASKED, agentId: "a1" });
  await $.tool.check({ ...ASKED, tool: 42 as unknown as string });
  await h.drained();
  const [sub, odd] = entries(h);
  expect(sub).toMatchObject({ agent: "a1", tool: "Bash" });
  expect(odd).toMatchObject({ agent: "main", tool: null });
});
