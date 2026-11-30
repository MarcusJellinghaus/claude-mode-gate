import { expect, test } from "claude-code/testing";
import { USER_CONFIG, clear, harness, hold, run } from "./harness";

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
