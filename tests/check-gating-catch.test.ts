import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findUncaught, run } from "../scripts/check-gating-catch.mjs";

const caught = (event: string) => `on("${event}", (call) => decide(call)).catch(() => deny());\n`;
const uncaught = (event: string) => `on("${event}", (call) => decide(call));\n`;
const uncaughtCommand = `on("command.run", { command: "x" }, (call) => decide(call));\n`;

describe("findUncaught", () => {
  it("passes a gating hook with a .catch", () => {
    expect(findUncaught(caught("tool.call"))).toEqual({ scanned: 1, uncaught: [] });
  });

  it.each(["tool.call", "tool.check", "agent.spawn"])(
    "reports a %s hook without a .catch",
    (event) => {
      expect(findUncaught(uncaught(event)).uncaught).toEqual([event]);
    },
  );

  // Its .catch would answer in place of the gate-* hooks nested inside it.
  it("exempts the catch-all command.run, which has no matcher", () => {
    const source = `on("command.run", ($, e, next) => next(e));`;
    expect(findUncaught(source)).toEqual({ scanned: 1, uncaught: [] });
    expect(findUncaught(`on("command.run",\n  async ($, e, next) => next(e));`).uncaught).toEqual(
      [],
    );
  });

  it.each(["session.start", "prompt.submit"])("ignores a non-gating %s hook", (event) => {
    expect(findUncaught(uncaught(event))).toEqual({ scanned: 1, uncaught: [] });
  });

  it("matches a registration with a matcher", () => {
    const source = `on("command.run", { command: "x" }, async ($) => ({ text: "" }));`;
    expect(findUncaught(source)).toEqual({ scanned: 1, uncaught: ["command.run"] });
    expect(findUncaught(`${source.slice(0, -1)}.catch(() => ({ text: "" }));`)).toEqual({
      scanned: 1,
      uncaught: [],
    });
  });

  it.each([`$.on("tool.call", h);`, `addon("tool.call", h);`, `x.on("tool.call", h);`])(
    "does not count %s",
    (source) => {
      expect(findUncaught(source)).toEqual({ scanned: 0, uncaught: [] });
    },
  );

  it("accepts a .catch after spaces or a line break", () => {
    expect(findUncaught(`on("tool.call", h)\n  .catch(deny);`).uncaught).toEqual([]);
    expect(findUncaught(`on("tool.call", h)   .catch(deny);`).uncaught).toEqual([]);
  });

  it("does not credit a hook with a .catch inside its body", () => {
    const source = `on("tool.call", async () => { await p.catch(() => 1); });`;
    expect(findUncaught(source).uncaught).toEqual(["tool.call"]);
  });

  it("does not credit a hook with the .catch of the next registration", () => {
    const source = uncaught("tool.call") + caught("tool.check");
    expect(findUncaught(source).uncaught).toEqual(["tool.call"]);
  });

  it("finds registrations with single quotes and extra spaces", () => {
    expect(findUncaught(`on(  'tool.call', handler);`).uncaught).toEqual(["tool.call"]);
  });

  it("reports every uncaught hook in order", () => {
    const source = uncaught("tool.call") + caught("tool.check") + uncaughtCommand;
    expect(findUncaught(source)).toEqual({ scanned: 3, uncaught: ["tool.call", "command.run"] });
  });

  it("scans nothing in a file without registrations", () => {
    expect(findUncaught("export const register = () => undefined;")).toEqual({
      scanned: 0,
      uncaught: [],
    });
  });
});

describe("run", () => {
  it("fails on a file without registrations", () => {
    expect(run("export const x = 1;")).toEqual({
      code: 1,
      lines: ["check:catch: no registrations found"],
    });
  });

  it("fails with one line per uncaught hook", () => {
    expect(run(uncaught("tool.call") + uncaught("agent.spawn"))).toEqual({
      code: 1,
      lines: [
        'check:catch: hook for "tool.call" has no .catch handler',
        'check:catch: hook for "agent.spawn" has no .catch handler',
      ],
    });
  });

  it("passes when every gating hook is caught", () => {
    expect(run(caught("tool.call") + uncaught("session.start"))).toEqual({
      code: 0,
      lines: ["check:catch: ok (2 registrations scanned)"],
    });
  });

  it("passes the real register.ts", () => {
    const source = readFileSync("plugin/hooks/register.ts", "utf8");
    expect(run(source).code).toBe(0);
    expect(findUncaught(source).scanned).toBeGreaterThan(0);
  });
});
