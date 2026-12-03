import { expect, test } from "claude-code/testing";
import type { Plugin } from "claude-code/testing";
import { harness, run } from "./harness";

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
