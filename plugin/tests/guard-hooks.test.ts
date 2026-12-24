import { expect, test } from "claude-code/testing";
import type { Plugin, TestBody } from "claude-code/testing";
import { HOME, USER_CONFIG, begin, harness, run } from "./harness";
import type { Harness } from "./harness";

const MISSING = "/repo/missing";
const ENOENT = { deny: `stat ${MISSING} failed: ENOENT` };
const stat = (path: string) => (path === MISSING ? ENOENT : { realPath: path });

// The test's $ carries only engine events, and the kit lets only a plugin's hooks make the
// plugin-side calls, so /probe makes the ones the guard wiring uses.
const PROBE: Plugin = {
  name: "probe",
  register(on) {
    on("command.run", { command: "probe" }, async ($, e) => {
      const [call = "", arg = ""] = e.args.split(" ");
      try {
        if (call === "stat") {
          const found = await $.fs.stat(arg, { resolve: true });
          return { text: `realPath ${found.realPath ?? "absent"}` };
        }
        if (call === "cwd") return { text: await $.session.cwd() };
        $.ui.toast(arg);
        return { text: "toasted" };
      } catch (error) {
        return { text: `rejected: ${error instanceof Error ? error.message : String(error)}` };
      }
    });
  },
};
const WITH_PROBE = { plugins: [PROBE] };

// Probe rows: the harness answers the kit leaves to the test, which the guard wiring relies on.

test(
  "probe: a { deny } beneath fs.stat rejects with the ENOENT message",
  WITH_PROBE,
  async ($, on) => {
    harness(on, { stat });
    const missing = await $.command.run(run("probe", `stat ${MISSING}`));
    expect(missing.text).toMatch(/^rejected: .* failed: ENOENT$/);
    const found = await $.command.run(run("probe", "stat /repo/here"));
    expect(found.text).toBe("realPath /repo/here");
  },
);

test("probe: $.session.cwd() answers the cwd option", WITH_PROBE, async ($, on) => {
  harness(on, { cwd: "/repo/sub" });
  expect((await $.command.run(run("probe", "cwd"))).text).toBe("/repo/sub");
});

test("probe: $.ui.toast is recorded", WITH_PROBE, async ($, on) => {
  const h = harness(on);
  await $.command.run(run("probe", "toast x"));
  expect(await h.toastedAt(0)).toBe("x");
});

// Guard rows: tool.check runs the path guard on the covered write tools.

const SETTINGS = "/repo/.claude/settings.json";
const SETTINGS_DENY = ".claude/settings*.json is protected: Claude Code settings can run hooks";
const PACKAGE_ASK = "package.json needs approval: npm runs its scripts";
const PROJECT_FILE_ASK = ".mode-gate.json needs approval: it holds the repo's mode-gate profiles";
const SAVE = "mcp__mcp-workspace__save_file";
const edit = (filePath: string, approver?: "person") => ({
  tool: "Edit",
  input: { file_path: filePath, old_string: "a", new_string: "b" },
  ...(approver === undefined ? {} : { approver }),
});
const save = (filePath: string) => ({
  tool: SAVE,
  input: { file_path: filePath, content: "x" },
  approver: "person" as const,
});
// A stat answer without realPath: the path resolves to itself.
const ITSELF: { realPath?: string } = {};
const stats = (log: readonly string[]): string[] => log.filter((c) => c.startsWith("fs.stat "));

test("an uncovered tool makes no guard call", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  // The start's session line reads session.cwd in the background.
  await h.drained();
  const from = h.log.length;
  await $.tool.check({ tool: "Read", input: { file_path: SETTINGS }, approver: "person" });
  await $.tool.check({ tool: "Bash", input: { command: "ls" }, approver: "person" });
  const calls = h.log.slice(from);
  expect(stats(calls)).toEqual([]);
  expect(calls).not.toContain("session.cwd");
  expect(h.envNames).not.toContain("MCP_CODER_PROJECT_DIR");
});

test("Edit of a .claude settings file is denied, its paths stat'ed with resolve", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const result = await $.tool.check(edit(SETTINGS, "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
  const lines = stats(h.log);
  expect(lines).toContain(`fs.stat ${SETTINGS} resolve=true`);
  expect(lines.every((c) => c.endsWith(" resolve=true"))).toBe(true);
});

test("Edit of package.json asks with the guard message", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const result = await $.tool.check(edit("/repo/package.json", "person"));
  expect(result).toMatchObject({ decision: "ask" });
  expect(result.reason).toContain(PACKAGE_ASK);
});

test("a relative path is stat'ed under each project folder", async ($, on) => {
  const h = harness(on, {
    cwd: "/repo/sub",
    env: { HOME: "/home/u", MCP_CODER_PROJECT_DIR: "/mcp" },
  });
  await $.session.start(begin());
  await $.tool.check(save("src/a.ts"));
  const lines = stats(h.log);
  for (const dir of ["/repo", "/repo/sub", "/mcp"]) {
    expect(lines).toContain(`fs.stat ${dir}/src/a.ts resolve=true`);
  }
});

test("a relative MCP_CODER_PROJECT_DIR is ignored", async ($, on) => {
  const h = harness(on, { env: { HOME: "/home/u", MCP_CODER_PROJECT_DIR: "rel/dir" } });
  await $.session.start(begin());
  const result = await $.tool.check(save("src/a.ts"));
  expect(stats(h.log).filter((c) => c.includes("rel/dir"))).toEqual([]);
  expect(result).toEqual({ decision: "allow" });
});

test("move_file: a non-string field does not hide the deny on the other", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const result = await $.tool.check({
    tool: "mcp__mcp-workspace__move_file",
    input: { source_path: 5, destination_path: SETTINGS },
    approver: "person",
  });
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
});

test("the root's realPath is a project folder too", async ($, on) => {
  harness(on, { stat: (p) => (p === "/repo" ? { realPath: "/mnt/repo" } : {}) });
  await $.session.start(begin());
  const result = await $.tool.check(edit("/mnt/repo/.claude/settings.json", "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
});

test("a refused stat on a context folder keeps the spelled folder", async ($, on) => {
  harness(on, { stat: (p) => (p === "/repo" ? { deny: "refused" } : ITSELF) });
  await $.session.start(begin());
  const result = await $.tool.check(edit(SETTINGS, "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
});

test("a missing path is denied through the walk", async ($, on) => {
  const target = "/repo/link/new/x.ts";
  const missing = new Set([target, "/repo/link/new"]);
  harness(on, {
    stat: (p) => {
      if (missing.has(p)) return { deny: `stat ${p} failed: ENOENT` };
      return p === "/repo/link" ? { realPath: "/home/u/.claude/plugins" } : ITSELF;
    },
  });
  await $.session.start(begin());
  const result = await $.tool.check(edit(target, "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain("~/.claude/plugins/** is protected");
});

test("no home: a path landing under the root's realPath is inside the project", async ($, on) => {
  harness(on, {
    env: { HOME: "/evil" },
    settings: { project: { env: { HOME: "/evil" } } },
    stat: (p) => (p.startsWith("/repo") ? { realPath: p.replace("/repo", "/mnt/repo") } : ITSELF),
  });
  await $.session.start(begin());
  const result = await $.tool.check(save("src/a.ts"));
  expect(result).toEqual({ decision: "allow" });
});

test("a repo-set HOME is not the home folder", async ($, on) => {
  harness(on, { env: { HOME: "/evil" }, settings: { project: { env: { HOME: "/evil" } } } });
  await $.session.start(begin());
  const result = await $.tool.check(edit("/evil/.bashrc", "person"));
  expect(result).toMatchObject({ decision: "ask" });
  expect(result.reason).toMatch(/cannot verify .*\.bashrc: no home folder/);
});

test("an NFD spelling of a protected path is denied", async ($, on) => {
  harness(on, { root: "/répo" });
  await $.session.start(begin());
  const result = await $.tool.check(edit("/répo/.claude/settings.json", "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
});

test("no user file: a deny path is denied, a risky path keeps Claude Code's verdict", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(edit(SETTINGS, "person"))).toMatchObject({ decision: "deny" });
  expect(await $.tool.check(edit("/repo/package.json", "person"))).toEqual({ decision: "allow" });
});

test("no user file: a write to the user config file is denied", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(edit(USER_CONFIG, "person"))).toMatchObject({ decision: "deny" });
});

const LOG_DIR = `${HOME}/.claude/mode-gate/logs`;
const LOG_DENY = "<logDir>/** is protected: the mod's log";

for (const [name, files] of [
  ["a user file", { [USER_CONFIG]: "{}" }],
  ["no user file", {}],
] as const)
  test(`${name}: a new file in the log folder is denied`, async ($, on) => {
    harness(on, { files });
    await $.session.start(begin());
    const result = await $.tool.check(save(`${LOG_DIR}/new.jsonl`));
    expect(result).toMatchObject({ decision: "deny" });
    expect(result.reason).toContain(LOG_DENY);
  });

test('"logDir": "." leaves an ordinary project file alone', async ($, on) => {
  harness(on, { files: { [USER_CONFIG]: '{"logDir":"."}' } });
  await $.session.start(begin());
  const result = await $.tool.check(save("src/a.ts"));
  expect(result.decision).not.toBe("deny");
  expect(result.reason ?? "").not.toContain(LOG_DENY);
  const logged = await $.tool.check(save(`${LOG_DIR}/new.jsonl`));
  expect(logged.reason).toContain(LOG_DENY);
});

test("headless, an ask path is denied", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const result = await $.tool.check(edit("/repo/package.json"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(PACKAGE_ASK);
});

test("a save_file of .mode-gate.json asks, and headless denies", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const asked = await $.tool.check(save(".mode-gate.json"));
  expect(asked).toMatchObject({ decision: "ask" });
  expect(asked.reason).toContain(PROJECT_FILE_ASK);
  const headless = { tool: SAVE, input: { file_path: ".mode-gate.json", content: "x" } };
  const denied = await $.tool.check(headless);
  expect(denied).toMatchObject({ decision: "deny" });
  expect(denied.reason).toContain(PROJECT_FILE_ASK);
});

test("the check writes no state", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const from = h.log.length;
  await $.tool.check(edit(SETTINGS, "person"));
  expect(h.log.slice(from)).not.toContain("state.set gate");
});

// Toast rows: a deny the path guard caused raises one toast; nothing else does.

const toastText = (tool: string, path: string, message: string): string =>
  `mode-gate denied ${tool} on ${path}: ${message}`;
const SETTINGS_TOAST = toastText("Edit", SETTINGS, SETTINGS_DENY);

// $.ui.toast returns no promise, so a later toast is the marker that an earlier call raised none.
async function onlyMarkerToast($: Parameters<TestBody>[0], h: Harness): Promise<void> {
  await $.tool.check(edit(SETTINGS, "person"));
  expect(await h.toastedAt(0)).toBe(SETTINGS_TOAST);
  expect(h.toasts).toEqual([SETTINGS_TOAST]);
}

test("a path-guard deny raises one toast naming the tool, the path and the reason", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  await $.tool.check(edit(SETTINGS, "person"));
  expect(await h.toastedAt(0)).toBe(SETTINGS_TOAST);
  expect(h.toasts).toEqual([SETTINGS_TOAST]);
});

test("no user file: a cannot-verify deny raises one toast", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  const path = "/repo/a.txt.";
  const result = await $.tool.check(edit(path, "person"));
  expect(result).toMatchObject({ decision: "deny" });
  const message = `cannot verify ${path}: a trailing dot or space`;
  expect(await h.toastedAt(0)).toBe(toastText("Edit", path, message));
  expect(h.toasts).toHaveLength(1);
});

test("headless, a path-guard ask turned deny raises one toast", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  await $.tool.check(edit("/repo/package.json"));
  expect(await h.toastedAt(0)).toBe(toastText("Edit", "/repo/package.json", PACKAGE_ASK));
  expect(h.toasts).toHaveLength(1);
});

test("an interactive guard ask raises no toast and carries the guard message", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const result = await $.tool.check(edit("/repo/package.json", "person"));
  expect(result).toMatchObject({ decision: "ask" });
  expect(result.reason).toContain(PACKAGE_ASK);
  await onlyMarkerToast($, h);
});

test("a rule deny and an uncovered tool raise no toast", async ($, on) => {
  const files = { [USER_CONFIG]: JSON.stringify({ baseline: { deny: ["Edit"] } }) };
  const h = harness(on, { files });
  await $.session.start(begin());
  const ruled = await $.tool.check(edit("/repo/package.json", "person"));
  expect(ruled).toMatchObject({ decision: "deny" });
  expect(ruled.reason).toContain("Edit");
  await $.tool.check({ tool: "Read", input: { file_path: SETTINGS }, approver: "person" });
  await onlyMarkerToast($, h);
});

test("a refused toast leaves the decision unchanged", async ($, on) => {
  const h = harness(on, { toast: "deny" });
  await $.session.start(begin());
  const result = await $.tool.check(edit(SETTINGS, "person"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(SETTINGS_DENY);
  expect(await h.toastedAt(0)).toBe(SETTINGS_TOAST);
});

// /gate-explain runs the same path guard, its stat walk included.
test("/gate-explain and tool.check deny a path landing on a protected file alike", async ($, on) => {
  const stat = (p: string) =>
    p === "/repo/docs/notes.md" ? { realPath: "/home/u/.claude/settings.json" } : ITSELF;
  harness(on, { stat });
  await $.session.start(begin());
  const explained = await $.command.run(run("gate-explain", 'Edit {"file_path": "docs/notes.md"}'));
  const checked = await $.tool.check(edit("docs/notes.md", "person"));
  expect(checked).toMatchObject({ decision: "deny" });
  expect(explained.text).toContain("verdict: deny");
  expect(explained.text).toContain(`message: ${checked.reason ?? ""}\n`);
});
