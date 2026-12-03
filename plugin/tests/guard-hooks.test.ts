import { expect, test } from "claude-code/testing";
import type { Plugin } from "claude-code/testing";
import { begin, harness, run } from "./harness";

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

test("not set up: a deny path is denied, an ask path keeps Claude Code's verdict", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(edit(SETTINGS, "person"))).toMatchObject({ decision: "deny" });
  expect(await $.tool.check(edit("/repo/package.json", "person"))).toEqual({ decision: "allow" });
});

test("headless, an ask path is denied", async ($, on) => {
  harness(on);
  await $.session.start(begin());
  const result = await $.tool.check(edit("/repo/package.json"));
  expect(result).toMatchObject({ decision: "deny" });
  expect(result.reason).toContain(PACKAGE_ASK);
});

test("the check writes no state", async ($, on) => {
  const h = harness(on);
  await $.session.start(begin());
  const from = h.log.length;
  await $.tool.check(edit(SETTINGS, "person"));
  expect(h.log.slice(from)).not.toContain("state.set gate");
});
