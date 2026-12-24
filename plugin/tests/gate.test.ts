import type { PromptOrigin, SessionEndInput } from "claude-code";
import { expect, test } from "claude-code/testing";
import type { Engine } from "claude-code/testing";
import { FLOOR } from "../hooks/engine-version";
import { RELOAD_FAILED } from "../hooks/setup";
import { HOME, LOG_DIR, USER_CONFIG, begin, clear, harness, hold, run } from "./harness";

const BAND = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 5,
  bodyColumns: 80,
  scroll: { offset: 0, bodyRows: 5 },
  view: {},
};

const mountBand = ($: Engine, props = BAND) =>
  $.ui.mount({ plugin: "mode-gate", surface: "terminal", component: "AbovePrompt", props });

const bandOf = async (ui: Awaited<ReturnType<typeof mountBand>>): Promise<string | undefined> =>
  (await ui.find({ type: "Text" }))?.text;

// The probe: a mounted AbovePrompt redraws on a state write, with no invalidate call.
test("the band redraws after /gate-on and /gate-off", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const ui = await mountBand($);
  expect(await bandOf(ui)).toBe("mode-gate: baseline");
  await $.command.run(run("gate-on", "git-write"));
  expect(await bandOf(ui)).toBe("mode-gate: baseline + git-write");
  await $.command.run(run("gate-off", "git-write"));
  expect(await bandOf(ui)).toBe("mode-gate: baseline");
});

test("the band lists two profiles in switch-on order", async ($, on) => {
  const profile = { description: "d", allow: ["Read"] };
  const files = { [USER_CONFIG]: JSON.stringify({ profiles: { a: profile, b: profile } }) };
  harness(on, { files });
  await $.session.start(begin());
  const ui = await mountBand($);
  await $.command.run(run("gate-on", "b"));
  await $.command.run(run("gate-on", "a"));
  expect(await bandOf(ui)).toBe("mode-gate: baseline + b, a");
});

test("the band says native without a user file", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  expect(await bandOf(await mountBand($))).toBe("mode-gate: native");
});

test("the band says native for a native user file", async ($, on) => {
  harness(on, { files: { [USER_CONFIG]: JSON.stringify({ base: "native" }) } });
  await $.session.start(begin());
  const ui = await mountBand($);
  expect(await bandOf(ui)).toBe("mode-gate: native");
  await $.command.run(run("gate-on", "git-write"));
  expect(await bandOf(ui)).toBe("mode-gate: native + git-write");
});

test("the band says config invalid for a broken native user file", async ($, on) => {
  const broken = JSON.stringify({ base: "native", baseline: { allow: ["Read"] } });
  harness(on, { files: { [USER_CONFIG]: broken } });
  await $.session.start(begin());
  expect(await bandOf(await mountBand($))).toBe("mode-gate: baseline (config invalid)");
});

test("the band says config invalid for a broken user file", async ($, on) => {
  harness(on, { files: { [USER_CONFIG]: "{" } });
  await $.session.start(begin());
  expect(await bandOf(await mountBand($))).toBe("mode-gate: baseline (config invalid)");
});

test("the band shows the version suffix below the floor", async ($, on) => {
  harness(on, { version: { version: "2.1.300", base: "2.1.300" } });
  await $.session.start(begin());
  expect(await bandOf(await mountBand($))).toMatch(/ \(version check failed\)$/);
});

test("the band is neutral after session.end and reads a failed lazy load", async ($, on) => {
  let content = "{}";
  const h = harness(on, { read: () => Promise.resolve(content) });
  await $.session.start(begin());
  // The start's session line loads nothing after the reset once the queue is drained.
  await h.drained();
  await $.session.end(clear);
  const ui = await mountBand($);
  const neutral = await bandOf(ui);
  expect(neutral).toMatch(/^mode-gate: /);
  expect(neutral).not.toContain("baseline");
  expect(neutral).not.toContain("(config invalid)");
  expect(neutral).not.toContain("native");
  content = "{";
  await $.command.run(run("gate-status"));
  expect(await bandOf(ui)).toContain("(config invalid)");
});

test("the band yields to a survey", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const ui = await mountBand($, { ...BAND, hasSurvey: true });
  expect(await ui.find({ type: "Text", text: /mode-gate:/ })).toBeUndefined();
});

// The kit cannot mount the slot of a plugin that is not loaded: a mount's `plugin` names only
// whose elements its acts address. The engine's `part` stamp shows the row is the mod's own.
test("the band draws in the mod's own slot", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const ui = await mountBand($);
  expect(await ui.drawn()).toMatchObject({ type: "Text", part: { plugin: "mode-gate" } });
});

// Holds the first fs.read, which is /gate-status's: it starts first and reads the user config.
function heldFirstRead(): {
  held: ReturnType<typeof hold>;
  read: (p: string, n: number) => Promise<string>;
} {
  const held = hold();
  const read = async (path: string, call: number): Promise<string> => {
    if (call === 0) await held.wait();
    return path === USER_CONFIG ? "{}" : `missing ${path}`;
  };
  return { held, read };
}

test("a /gate-on that lands while /gate-status loads its config is kept", async ($, on) => {
  const { held, read } = heldFirstRead();
  const h = harness(on, { read });
  const status = $.command.run(run("gate-status"));
  await held.reached;
  await $.command.run(run("gate-on", "git-write"));
  held.release();
  await status;
  expect(h.gate()?.active).toEqual(["git-write"]);
  expect(h.gate()?.config).toBeDefined();
});

test("a reset that lands while /gate-status loads its config is kept", async ($, on) => {
  const { held, read } = heldFirstRead();
  const h = harness(on, { read });
  const status = $.command.run(run("gate-status"));
  await held.reached;
  await $.command.run(run("gate-on", "git-write"));
  await $.session.end(clear);
  const afterReset = h.writes.length;
  expect(h.gate()?.active).toEqual([]);
  expect(h.gate()?.config).toBeUndefined();
  held.release();
  await status;
  expect(h.gate()?.active).toEqual([]);
  expect(h.writes.slice(afterReset).filter((g) => g.active.includes("git-write"))).toEqual([]);
});

// Forced miss: a competing write lands first, so update must retry on the value that stands.
test("a missed write is retried on the fresh value and keeps both writes", async ($, on) => {
  const competing = { active: ["other"], started: true, headless: false };
  const h = harness(on, { competing });
  const result = await $.command.run(run("gate-on", "git-write"));
  expect(h.writes[0]).toEqual(competing);
  expect(h.log.filter((c) => c === "state.set gate")).toHaveLength(2);
  expect(h.gate()).toMatchObject({ ...competing, active: ["other", "git-write"] });
  expect(h.gate()?.config).toBeDefined();
  expect(result.text).toMatch(/\nActive: other, git-write$/);
});

for (const command of ["gate-on", "gate-off"]) {
  test(`a refused /${command} writes no state`, async ($, on) => {
    const h = harness(on);
    await $.session.start(begin(false));
    const before = h.writes.length;
    const result = await $.command.run(run(command, "git-write", "sdk"));
    expect(result.text).toMatch(/^Not switched: /);
    expect(h.writes).toHaveLength(before);
  });
}

test("a /gate-status with the config already stored writes no state", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const before = h.writes.length;
  await $.command.run(run("gate-status"));
  expect(h.writes).toHaveLength(before);
});

test("/gate-on returns its message and stores the new active list", async ($, on) => {
  const h = harness(on);
  const result = await $.command.run(run("gate-on", "git-write"));
  expect(result.text).toMatch(/^Switched on: git-write\n/);
  expect(result.text).toContain("Active: git-write");
  expect(h.gate()?.active).toEqual(["git-write"]);
});

for (const command of ["gate-on", "gate-status"]) {
  test(`/${command} fails closed and writes nothing when its load throws`, async ($, on) => {
    const h = harness(on, { root: null });
    const result = await $.command.run(run(command, "git-write"));
    expect(result.text).toBe(`mode-gate: /${command} failed, nothing changed.`);
    expect(h.writes).toEqual([]);
  });
}

// Owner decision A: with no session.start, headless is unset and reads as false.
test("an sdk /gate-on switches on while headless is unset", async ($, on) => {
  const h = harness(on);
  await $.command.run(run("gate-on", "git-write", "sdk"));
  expect(h.gate()?.active).toEqual(["git-write"]);
  expect(h.gate()?.headless).toBeUndefined();
});

const NAMES = [
  "gate-on",
  "gate-off",
  "gate-status",
  "gate-check",
  "gate-why",
  "gate-explain",
  "gate-setup",
];
const ENV_NAMES = [
  "MODE_GATE_PROFILES",
  "MODE_GATE_CONFIG",
  "XDG_CONFIG_HOME",
  "HOME",
  "USERPROFILE",
  "MODE_GATE_MACHINE",
  "COMPUTERNAME",
  "HOSTNAME",
];
const userFile = (allow: readonly string[]): string => JSON.stringify({ baseline: { allow } });
const BROKEN = { [USER_CONFIG]: "{" };

for (const isInteractive of [true, false]) {
  test(`session.start (isInteractive ${String(isInteractive)}) stores the initial state`, async ($, on) => {
    const h = harness(on);
    await $.session.start(begin(isInteractive));
    const g = h.gate();
    expect(Object.keys(g ?? {}).sort()).toEqual([
      "active",
      "config",
      "headless",
      "started",
      "versionOk",
    ]);
    expect(g?.active).toEqual([]);
    expect(g?.started).toBe(true);
    expect(g?.versionOk).toBe(true);
    expect(g?.config?.ok).toBe(true);
    expect(g?.headless).toBe(!isInteractive);
  });
}

test("a second session.start keeps the session's state and updates headless", async ($, on) => {
  const seed = {
    assignments: { a: { parent: "main", profiles: ["x"] } },
    pending: { p: { requested: ["x"], caller: "main" } },
  };
  const h = harness(on, { seed });
  await $.session.start(begin(true));
  await $.command.run(run("gate-on", "git-write"));
  await $.session.start(begin(false));
  expect(h.gate()).toMatchObject({ ...seed, active: ["git-write"], started: true, headless: true });
  expect(h.commands.map((c) => c.name)).toEqual([...NAMES, ...NAMES]);
});

const other: SessionEndInput = { ...clear, reason: "other" };
for (const end of [clear, other]) {
  // Every log write is refused, so the /gate-on line cannot clear the seeded reason.
  test(`a session.end (${end.reason}) resets the state without reading a file`, async ($, on) => {
    const seed = {
      assignments: { a: { parent: "main", profiles: ["x"] } },
      pending: { p: { requested: ["x"], caller: "main" } },
      logFailing: "disk full",
      skills: { main: ["review"] },
    };
    const h = harness(on, { seed, write: () => true });
    await $.session.start(begin());
    await $.command.run(run("gate-on", "git-write"));
    await h.drained();
    const before = h.log.length;
    await $.session.end(end);
    expect(h.gate()).toEqual({
      active: [],
      started: true,
      logFailing: expect.any(String),
      headless: false,
      versionOk: true,
    });
    const during = h.log.slice(before);
    expect(during).toContain("state.set gate");
    expect(during.filter((c) => c.startsWith("fs.") || c.startsWith("settings."))).toEqual([]);
    await $.command.run(run("gate-status"));
    expect(h.log.slice(before)).toContain(`fs.read ${USER_CONFIG}`);
  });
}

test("no profile switched on before a reset is active after it", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  await $.command.run(run("gate-on", "git-write"));
  await h.drained();
  await $.session.end(clear);
  const status = await $.command.run(run("gate-status"));
  expect(h.gate()?.active).toEqual([]);
  expect(status.text).toContain("Active profiles: none");
});

test("session.start registers the seven commands, all but gate-setup immediate", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  expect(h.commands.map((c) => c.name)).toEqual(NAMES);
  for (const c of h.commands) {
    expect(c.immediate).toBe(c.name === "gate-setup" ? undefined : true);
    expect(c.description).not.toBe("");
  }
  const hinted = h.commands.filter((c) => c.argumentHint !== undefined).map((c) => c.name);
  expect(hinted).toEqual(["gate-on", "gate-off", "gate-why", "gate-explain", "gate-setup"]);
});

const LOG = `${HOME}/.claude/mode-gate/logs/tool-calls-1970-01-01-s1.jsonl`;
const ASKED = { tool: "Bash", input: { command: "ls" }, approver: "person" } as const;

test("/gate-why after one logged check shows it", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toMatch(/^Last 1 verdicts \(this session\):\n.* ask Bash source=bash-downgrade /);
});

test("/gate-why reads the log in the configured logDir", async ($, on) => {
  const h = harness(on, { files: { [USER_CONFIG]: '{"logDir":"out"}' } });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(h.log).toContain("fs.read /repo/out/tool-calls-1970-01-01-s1.jsonl");
  expect(text).toMatch(/^Last 1 verdicts/);
});

// The other session's line sits in this session's file, so only its session field tells them apart.
test("/gate-why shows only this session's verdicts", async ($, on) => {
  const other = { kind: "check", time: "t", session: "s2", verdict: "ask", source: "x" };
  harness(on, { files: { [USER_CONFIG]: "{}", [LOG]: `${JSON.stringify(other)}\n` } });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(text?.split("\n")[0]).toBe("Last 1 verdicts (this session):");
});

test("/gate-why with a missing log shows the empty text", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toBe("No verdicts logged in this session.");
});

// Seeded, not written by the mod: a file the mod wrote is read past the override.
test("/gate-why fails with its own text when the log read rejects", async ($, on) => {
  const files = { [USER_CONFIG]: "{}", [LOG]: '{"time":"t","verdict":"ask","source":"x"}\n' };
  const texts = new Map(Object.entries(files));
  const read = (path: string): Promise<string> =>
    path === LOG ? Promise.reject(new Error("locked")) : Promise.resolve(texts.get(path) ?? "");
  harness(on, { files, read });
  await $.session.start(begin());
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toBe("mode-gate: /gate-why failed, nothing changed.");
});

test("/gate-why without a session id says the log fails", async ($, on) => {
  harness(on, { sessionId: null });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toBe("Log: failing (no session id)");
});

test("/gate-why never shows the rule of Claude Code's deny", async ($, on) => {
  const secret = "FAKE-SECRET-123";
  const rule = `Bash(curl -H "Authorization: Bearer ${secret}" *)`;
  harness(on, { check: () => ({ decision: "deny", rule }) });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const { text } = await $.command.run(run("gate-why"));
  expect(text).toMatch(/ deny Bash source=claude-code rule=- /);
  expect(text).not.toContain(secret);
});

const startLoads: [string, Parameters<typeof harness>[1]][] = [
  ["resolves", {}],
  ["rejects", { root: null }],
  ["has ok false", { files: BROKEN }],
];
for (const [outcome, options] of startLoads) {
  test(`the commands are registered before the first write when the load ${outcome}`, async ($, on) => {
    const h = harness(on, options);
    await $.session.start(begin());
    const registered = h.log.flatMap((c, i) => (c.startsWith("command.register") ? [i] : []));
    expect(registered).toHaveLength(7);
    expect(h.log.indexOf("state.set gate")).toBeGreaterThan(Math.max(...registered));
  });
}

test("a load that rejects at session.start stores headless and versionOk only", async ($, on) => {
  const h = harness(on, { root: null });
  await $.session.start(begin(false));
  expect(h.gate()).toEqual({ active: [], started: false, headless: true, versionOk: true });
});

test("a load with ok false at session.start completes the start", async ($, on) => {
  const h = harness(on, { files: BROKEN });
  await $.session.start(begin());
  expect(h.gate()?.started).toBe(true);
  expect(h.gate()?.config?.ok).toBe(false);
});

test("a rejected command.register still stores headless and passes the start on", async ($, on) => {
  const h = harness(on, { register: false });
  const result = await $.session.start(begin(false));
  expect(result).toEqual({ cwd: begin().cwd });
  expect(h.gate()).toEqual({ active: [], started: false, headless: true });
});

const BELOW = { version: "2.1.300", base: "2.1.300" };

test("a version at the floor stores versionOk true and logs nothing", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  expect(h.gate()?.versionOk).toBe(true);
  await $.command.run(run("gate-status"));
  expect(h.uiLogs).toEqual([]);
});

test("a version below the floor warns, stores versionOk false and still starts", async ($, on) => {
  const h = harness(on, { version: BELOW });
  await $.session.start(begin());
  const warning = await h.loggedAt(0);
  expect(warning).toContain("2.1.300");
  expect(warning).toContain(FLOOR);
  expect(h.gate()?.versionOk).toBe(false);
  expect(h.gate()?.started).toBe(true);
});

test("a rejected version call warns with unknown and stores versionOk false", async ($, on) => {
  const h = harness(on, { version: "unanswered" });
  await $.session.start(begin());
  expect(await h.loggedAt(0)).toContain("unknown");
  expect(h.gate()?.versionOk).toBe(false);
  expect(h.gate()?.started).toBe(true);
});

for (const versionAnswer of [null, 42]) {
  test(`a ${String(versionAnswer)} version answer warns with unknown`, async ($, on) => {
    const h = harness(on, { versionAnswer });
    await $.session.start(begin());
    expect(await h.loggedAt(0)).toContain("unknown");
    expect(h.gate()?.versionOk).toBe(false);
    expect(h.gate()?.started).toBe(true);
  });
}

test("the version warning comes before a registration that rejects", async ($, on) => {
  const h = harness(on, { version: BELOW, register: false });
  await $.session.start(begin());
  expect(await h.loggedAt(0)).toContain("2.1.300");
});

test("each session.start below the floor warns again", async ($, on) => {
  const h = harness(on, { version: BELOW });
  await $.session.start(begin());
  await $.session.start(begin());
  expect(await h.loggedAt(1)).toContain("2.1.300");
  expect(h.uiLogs).toHaveLength(2);
});

const loaders: [string, (engine: Engine) => Promise<unknown>][] = [
  ["session.start", ($) => $.session.start(begin())],
  [
    "a lazy load",
    async ($) => {
      await $.session.end(clear);
      return $.command.run(run("gate-status"));
    },
  ],
  ["/gate-check", ($) => $.command.run(run("gate-check"))],
];
for (const [name, load] of loaders) {
  // The first eight: /gate-check stores no config, so its command line loads it again.
  test(`${name} reads the eight names, both settings and the session root`, async ($, on) => {
    const h = harness(on, { root: "/r2" });
    await load($);
    expect(h.envNames.slice(0, ENV_NAMES.length)).toEqual(ENV_NAMES);
    expect(h.log).toContain("settings.read project");
    expect(h.log).toContain("settings.read local");
    const root = h.log.indexOf("session.root");
    expect(root).toBeGreaterThan(-1);
    expect(h.log.indexOf("fs.exists /r2/.mode-gate.json")).toBeGreaterThan(root);
  });

  // With HOME, USERPROFILE and XDG_CONFIG_HOME untrusted there is no user file to look for.
  test(`${name} trusts none of the eight names when a settings read rejects`, async ($, on) => {
    const h = harness(on, { settings: null });
    await load($);
    expect(h.log).toContain("fs.exists /repo/.mode-gate.json");
    expect(h.log).not.toContain(`fs.exists ${USER_CONFIG}`);
  });

  // The session line reads the mod's own plugin.json in the background, so only the config files count.
  test(`${name} reads a missing file as undefined`, async ($, on) => {
    const h = harness(on, { files: {} });
    await load($);
    expect(h.log).toContain(`fs.exists ${USER_CONFIG}`);
    expect(h.log).not.toContain(`fs.read ${USER_CONFIG}`);
    expect(h.log).not.toContain("fs.read /repo/.mode-gate.json");
  });
}

test("a lazy load that finishes last keeps the config stored before it", async ($, on) => {
  const held = hold();
  const [a, b] = [userFile(["Read", "Edit"]), userFile(["Read"])];
  const read = async (_path: string, call: number): Promise<string> => {
    if (call === 0) await held.wait();
    return call === 1 ? b : a;
  };
  const h = harness(on, { read });
  await $.session.end(clear);
  const first = $.command.run(run("gate-status"));
  await held.reached;
  expect((await $.command.run(run("gate-status"))).text).toMatch(/^Baseline: 1 allow/);
  held.release();
  expect((await first).text).toMatch(/^Baseline: 1 allow/);
  const stored = h.writes.flatMap((g) => (g.config?.ok === true ? [g.config] : []));
  // The held load finds B stored, so it changes nothing and writes nothing.
  expect(stored.map((c) => c.config.baseline.allow.length)).toEqual([1]);
  expect((await $.command.run(run("gate-status"))).text).toMatch(/^Baseline: 1 allow/);
});

test("/gate-off returns its message and stores the new active list", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  await $.command.run(run("gate-on", "git-write"));
  const result = await $.command.run(run("gate-off", "git-write"));
  expect(result.text).toBe("Switched off: git-write\nActive: none");
  expect(h.gate()?.active).toEqual([]);
});

const ORIGINS: PromptOrigin[] = [
  { kind: "composer" },
  { kind: "sdk" },
  { kind: "plugin", name: "x" },
  { kind: "not-yet-known" } as unknown as PromptOrigin,
];
// The first command line creates the log file, which /gate-status then shows in place of the folder.
test("/gate-status and /gate-check show the same output for every origin", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin(false));
  await $.command.run(run("gate-status"));
  await h.drained();
  const outputs: unknown[] = [];
  for (const origin of ORIGINS) {
    const status = await $.command.run({ ...run("gate-status"), origin });
    const check = await $.command.run({ ...run("gate-check"), origin });
    outputs.push([status.text, check.text, check.exitCode]);
  }
  expect(outputs).toEqual(ORIGINS.map(() => outputs[0]));
});

for (const [command, exitCode] of [
  ["gate-off", undefined],
  ["gate-check", 1],
] as const) {
  test(`/${command} fails closed and writes nothing when its load throws`, async ($, on) => {
    const h = harness(on, { root: null });
    const result = await $.command.run(run(command, "git-write"));
    expect(result.text).toBe(`mode-gate: /${command} failed, nothing changed.`);
    expect(result.exitCode).toBe(exitCode);
    expect(h.writes).toEqual([]);
  });
}

const exits: [string, Record<string, string>, number][] = [
  ["a user file with an error", BROKEN, 1],
  ["a valid user file", { [USER_CONFIG]: "{}" }, 0],
  ["no user file", {}, 0],
];
for (const [name, files, exitCode] of exits) {
  test(`/gate-check exits ${String(exitCode)} for ${name}`, async ($, on) => {
    harness(on, { files });
    expect((await $.command.run(run("gate-check"))).exitCode).toBe(exitCode);
  });
}

test("a user file edited after the load changes /gate-status only after a reset", async ($, on) => {
  let content = "{}";
  const h = harness(on, { read: () => Promise.resolve(content) });
  await $.session.start(begin());
  content = userFile(["Read"]);
  expect((await $.command.run(run("gate-status"))).text).toMatch(/^Baseline: 0 allow/);
  await h.drained();
  await $.session.end(clear);
  expect((await $.command.run(run("gate-status"))).text).toMatch(/^Baseline: 1 allow/);
});

// The harness `env` option replaces the default, so HOME is passed again.
const starting = (value: string) => ({ env: { HOME, MODE_GATE_PROFILES: value } });

test("MODE_GATE_PROFILES switches its profiles on at the first session.start", async ($, on) => {
  const h = harness(on, starting("git-write"));
  await $.session.start(begin());
  expect(h.gate()?.active).toEqual(["git-write"]);
});

test("a failed config switches no starting profile on", async ($, on) => {
  const h = harness(on, { ...starting("git-write"), files: BROKEN });
  await $.session.start(begin());
  expect(h.gate()?.active).toEqual([]);
});

test("a hot reload does not switch the starting profiles on again", async ($, on) => {
  const h = harness(on, starting("git-write"));
  await $.session.start(begin());
  await $.command.run(run("gate-off", "git-write"));
  await $.session.start(begin());
  expect(h.gate()?.active).toEqual([]);
});

test("a reset switches the starting profiles off", async ($, on) => {
  const h = harness(on, starting("git-write"));
  await $.session.start(begin());
  await h.drained();
  await $.session.end(clear);
  expect(h.gate()?.active).toEqual([]);
});

test("an unknown starting profile switches nothing on and /gate-status warns", async ($, on) => {
  const h = harness(on, starting("nope"));
  await $.session.start(begin());
  expect(h.gate()?.active).toEqual([]);
  const status = await $.command.run(run("gate-status"));
  expect(status.text).toMatch(/^Warning: .*`nope`/m);
});

// /gate-explain rows: a dry run through the live decision path, with no side effects.

const explain = (args: string) => run("gate-explain", args);
const textOf = async ($: Engine, args: string): Promise<string> =>
  (await $.command.run(explain(args))).text ?? "";
const ALLOW_NOTE = "unless Claude Code denies, or asks from a setting, hook or plugin";
const MANAGED_NOTE = "an organisation's managed settings may still ask or deny";
const APPROX_AGENT = "approximation: explained as an unbound subagent";
const APPROX_HEADLESS = "approximation: a headless run turned the mod's ask into this deny";
const NATIVE_NOTE = "native: Claude Code's own permissions are the base";
const SETTINGS_EDIT = 'Edit {"file_path": "/repo/.claude/settings.json"}';
const marked = (name: string): string =>
  `Agent ${JSON.stringify({ prompt: `mode-gate-profiles: ${name}\nlist the files` })}`;
const withProfiles = (profiles: Record<string, object>) => ({
  files: { [USER_CONFIG]: JSON.stringify({ profiles }) },
});

test("/gate-explain without a call shows the usage", async ($, on) => {
  harness(on);
  const result = await $.command.run(explain(""));
  expect(result.text).toMatch(/^Usage: \/gate-explain /);
  expect(result).not.toHaveProperty("isTextDisplayOnly");
});

test("/gate-explain shows an allow by a baseline rule with its notes", async ($, on) => {
  const read = "mcp__mcp-workspace__read_file";
  harness(on, { files: { [USER_CONFIG]: userFile([read]) } });
  await $.session.start(begin());
  const text = await textOf($, `${read} {"file_path": "README.md"}`);
  expect(text).toContain("verdict: allow");
  expect(text).toContain("source: rule");
  expect(text).toContain(ALLOW_NOTE);
  expect(text).toContain(MANAGED_NOTE);
});

test("/gate-explain gives tool.check's verdict and reason", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const text = await textOf($, "Bash npm install");
  const checked = await $.tool.check({
    tool: "Bash",
    input: { command: "npm install" },
    approver: "person",
  });
  expect(text).toContain("source: bash-downgrade");
  expect(text).toContain(`verdict: ${checked.decision}`);
  expect(text).toContain(`message: ${checked.reason ?? ""}\n`);
});

test("/gate-explain records, toasts and logs nothing", async ($, on) => {
  const h = harness(on, withProfiles({ lister: { description: "d", allow: ["Bash(ls)"] } }));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  const before = { pending: h.gate()?.pending, assignments: h.gate()?.assignments };
  expect(await textOf($, marked("lister"))).toContain("verdict: allow");
  expect(await textOf($, SETTINGS_EDIT)).toContain("source: guard");
  expect({ pending: h.gate()?.pending, assignments: h.gate()?.assignments }).toEqual(before);
  expect(h.toasts).toEqual([]);
  await h.drained();
  const checks = (h.file(LOG) ?? "").split("\n").filter((l) => l.includes('"kind":"check"'));
  expect(checks).toEqual([]);
});

const ASSIGNABLE = withProfiles({
  lister: { description: "d", allow: ["Bash(ls)"] },
  solo: { description: "d", delegable: false, allow: ["Read"] },
});
const assignmentRows: [string, string, string | undefined][] = [
  ["an unknown profile", "nope", undefined],
  ["a profile not held", "lister", undefined],
  ["a non-delegable profile", "solo", "solo"],
];
for (const [name, profile, gateOn] of assignmentRows)
  test(`/gate-explain shows the assignment guard's deny for ${name}`, async ($, on) => {
    harness(on, ASSIGNABLE);
    await $.session.start(begin());
    if (gateOn !== undefined) await $.command.run(run("gate-on", gateOn));
    const text = await textOf($, marked(profile));
    expect(text).toContain("verdict: deny");
    expect(text).toContain("source: guard");
    const message = text.split("\n").find((line) => line.startsWith("message: "));
    expect(message).toContain(profile);
  });

test("/gate-explain lets a held delegable profile through the guard", async ($, on) => {
  harness(on, ASSIGNABLE);
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  expect(await textOf($, marked("lister"))).not.toContain("source: guard");
});

test("/gate-explain --agent denies every assignment marker", async ($, on) => {
  harness(on, ASSIGNABLE);
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  for (const profile of ["lister", "nope"]) {
    const text = await textOf($, `--agent a1 ${marked(profile)}`);
    expect(text).toContain("verdict: deny");
    expect(text).toContain("source: guard");
    expect(text).toContain(profile);
  }
});

test("/gate-explain --agent applies the main session's deny rules", async ($, on) => {
  harness(on, withProfiles({ locked: { description: "d", deny: ["Edit"] } }));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "locked"));
  const text = await textOf($, '--agent a1 Edit {"file_path": "src/x.ts"}');
  expect(text).toContain("verdict: deny");
  expect(text).toContain(APPROX_AGENT);
});

// Without the strip, the bound a1 would hold git-status, and the check below shows it would allow.
test("/gate-explain --agent ignores a real assignment", async ($, on) => {
  const seed = { assignments: { a1: { parent: "main", profiles: ["git-status"] } } };
  const profiles = { "git-status": { description: "d", allow: ["Bash(git status)"] } };
  harness(on, { ...withProfiles(profiles), seed });
  await $.session.start(begin());
  await $.command.run(run("gate-on", "git-status"));
  const text = await textOf($, "--agent a1 Bash git status");
  expect(text).toContain("source: subagent-bash");
  expect(text).toContain("stop and report this step to your parent");
  expect(text).toContain(APPROX_AGENT);
  const bound = { tool: "Bash", input: { command: "git status" }, agentId: "a1" };
  expect(await $.tool.check({ ...bound, approver: "person" })).toMatchObject({ decision: "allow" });
});

test("/gate-explain reads an unset headless as false", async ($, on) => {
  harness(on);
  const unset = await textOf($, "Bash npm install");
  expect(unset).toContain("verdict: ask");
  expect(unset).not.toContain("approximation");
  await $.session.start(begin(false));
  const headless = await textOf($, "Bash npm install");
  expect(headless).toContain("verdict: deny");
  expect(headless).toContain(APPROX_HEADLESS);
});

test("/gate-explain without a user file shows the guard deny and Claude Code's verdict", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  const guarded = await textOf($, SETTINGS_EDIT);
  expect(guarded).toContain("verdict: deny");
  expect(guarded).toContain("source: guard");
  expect(guarded).toContain(NATIVE_NOTE);
  const passed = await textOf($, "Bash npm install");
  expect(passed).toContain("verdict: allow");
  expect(passed).toContain("source: claude-code");
  expect(passed).toContain(NATIVE_NOTE);
});

test("/gate-explain with a failed config says so", async ($, on) => {
  harness(on, { files: BROKEN });
  await $.session.start(begin());
  expect(await textOf($, "Bash ls")).toContain("config invalid: /gate-check shows the errors");
});

test("/gate-explain fails closed and writes nothing when its load throws", async ($, on) => {
  const h = harness(on, { root: null });
  const result = await $.command.run(explain("Bash ls"));
  expect(result.text).toBe("mode-gate: /gate-explain failed, nothing changed.");
  expect(h.writes).toEqual([]);
});

// /gate-setup rows: the handler's I/O around the pure runSetup.

const setup = (args = "") => run("gate-setup", args);
const LOCAL_ALLOW = { local: { permissions: { allow: ["Bash(npm run check)"] } } };
// The command lines the log queue writes are left out.
const writesOf = (log: readonly string[]): string[] =>
  log.filter((c) => c.startsWith("fs.write") && !c.startsWith(`fs.write ${LOG_DIR}/`));

test("/gate-setup write from the composer writes, reloads and redraws", async ($, on) => {
  const h = harness(on, { files: {}, settings: LOCAL_ALLOW });
  await $.session.start(begin());
  const ui = await mountBand($);
  expect(await bandOf(ui)).toBe("mode-gate: native");
  const result = await $.command.run(setup("write"));
  const written = h.file(USER_CONFIG);
  expect(written).toBeDefined();
  expect(result.text).toContain(written?.trimEnd());
  expect(result.isTextDisplayOnly).toBe(true);
  expect(result.exitCode).toBe(0);
  expect(await bandOf(ui)).toBe("mode-gate: baseline");
  expect(h.gate()?.config).toMatchObject({ ok: true, setUp: true });
});

// The seeded failed config stands in for a stale one; only the reload can change the band.
test("/gate-setup add from the composer adds the profile, reloads and redraws", async ($, on) => {
  const baseline = { name: "baseline", allow: [], ask: [], deny: [] };
  const stale = { errors: [], baseline, logDir: "/repo/logs", warnings: [] };
  const h = harness(on, {
    files: { [USER_CONFIG]: "{}" },
    settings: LOCAL_ALLOW,
    seed: { config: { ...stale, ok: false, startProfiles: [] } },
  });
  await $.session.start(begin());
  const ui = await mountBand($);
  expect(await bandOf(ui)).toBe("mode-gate: baseline (config invalid)");
  const result = await $.command.run(setup("add x"));
  expect(result.exitCode).toBe(0);
  expect(await bandOf(ui)).toBe("mode-gate: baseline");
  const file = JSON.parse(h.file(USER_CONFIG) ?? "{}") as { profiles?: Record<string, unknown> };
  expect(file.profiles?.["x"]).toBeDefined();
  const config = h.gate()?.config;
  expect(config?.ok === true && config.setUp ? Object.keys(config.config.profiles) : []).toContain(
    "x",
  );
});

test("/gate-setup write from a plugin origin is refused", async ($, on) => {
  const h = harness(on, { files: {}, settings: LOCAL_ALLOW });
  await $.session.start(begin());
  const result = await $.command.run({ ...setup("write"), origin: { kind: "plugin", name: "x" } });
  expect(result.exitCode).toBe(1);
  expect(writesOf(h.log)).toEqual([]);
});

test("the /gate-setup preview reads all five sources", async ($, on) => {
  const settings = {
    user: { permissions: { allow: ["Bash(git status)"] } },
    policy: {},
    project: {},
    local: { permissions: { allow: ["Bash(npm run check)"] } },
    flag: { permissions: { allow: ["Bash(make)"] } },
  };
  const h = harness(on, { files: {}, settings });
  await $.session.start(begin());
  // The start's session line reads the same five sources; only the preview's reads count.
  await h.drained();
  const from = h.log.length;
  const { text = "", exitCode } = await $.command.run(setup());
  for (const source of ["user", "policy", "project", "local", "flag"])
    expect(h.log.slice(from)).toContain(`settings.read ${source}`);
  expect(exitCode).toBe(0);
  // The indentation tells the baseline's allow list from the profile's.
  expect(text).toContain('"allow": [\n      "Bash(git status)"\n    ]');
  expect(text).toContain('"allow": [\n        "Bash(npm run check)"\n      ]');
  expect(text).toContain("The --settings (flag) rules are not imported.");
  expect(writesOf(h.log)).toEqual([]);
});

test("a rejected user settings read makes the /gate-setup preview show the error", async ($, on) => {
  const h = harness(on, { rejectSettings: ["user"] });
  await $.session.start(begin());
  const result = await $.command.run(setup());
  expect(result.exitCode).toBe(1);
  expect(result.text).toMatch(/^\/gate-setup cannot read the user settings: /);
  expect(writesOf(h.log)).toEqual([]);
});

test("/gate-setup says the reload failed after the write", async ($, on) => {
  const h = harness(on, {
    files: {},
    stateDeny: (g) => g.config?.ok === true && g.config.setUp,
  });
  await $.session.start(begin());
  const result = await $.command.run(setup("write"));
  expect(h.file(USER_CONFIG)).toBeDefined();
  expect(result.text?.startsWith(`${RELOAD_FAILED}\n`)).toBe(true);
  expect(result.exitCode).toBe(1);
});

test("/gate-setup fails closed and writes nothing when its load throws", async ($, on) => {
  const h = harness(on, { root: null });
  const result = await $.command.run(setup("write"));
  expect(result.text).toBe("mode-gate: /gate-setup failed, nothing changed.");
  expect(result.exitCode).toBe(1);
  expect(result.isTextDisplayOnly).toBe(true);
  expect(writesOf(h.log)).toEqual([]);
});
