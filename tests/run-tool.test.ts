import { describe, expect, it } from "vitest";
import { logPath, parseArgs, runTool, staleLogs } from "../scripts/run-tool.mjs";

// Local time, as the log file name uses it.
const START = new Date(2026, 10, 30, 10, 35, 51);
const END = new Date(2026, 10, 30, 10, 35, 58, 500);
const LOG = "logs/mcp_tools_ts_eslint_20261130_103551.log";

type Outcome = { status: number | null; timedOut?: boolean; output?: string };

// Runs the tool against a canned outcome and records what it ran, wrote and printed.
async function tool(
  outcome: Outcome,
  argv: string[] = ["eslint", "--", "eslint", ".", "--max-warnings", "0"],
  write: (path: string, text: string) => void = () => undefined,
  logs: string[] = [],
  remove: (path: string) => void = () => undefined,
) {
  const ran: { command: string; timeoutMs: number }[] = [];
  const written: { path: string; text: string }[] = [];
  const removed: string[] = [];
  const printed: string[] = [];
  const clock = [START, END];
  const exitCode = await runTool(argv, {
    run: (command, timeoutMs) => {
      ran.push({ command, timeoutMs });
      return Promise.resolve({
        status: outcome.status,
        timedOut: outcome.timedOut ?? false,
        output: outcome.output ?? "",
      });
    },
    now: () => clock.shift() ?? END,
    write: (path, text) => {
      write(path, text);
      written.push({ path, text });
    },
    list: () => logs,
    remove: (path) => {
      remove(path);
      removed.push(path);
    },
    print: (line) => printed.push(line),
  });
  return { exitCode, ran, written, removed, printed };
}

const eslintLog = (i: number) =>
  `mcp_tools_ts_eslint_20261130_1000${String(i).padStart(2, "0")}.log`;

describe("staleLogs", () => {
  it("keeps the newest 20 logs of the tool and returns the older ones", () => {
    const names = Array.from({ length: 23 }, (_, i) => eslintLog(i)).reverse();
    expect(staleLogs("eslint", names)).toEqual([eslintLog(0), eslintLog(1), eslintLog(2)]);
  });

  it("never returns another tool's logs or any other file", () => {
    const names = [
      ...Array.from({ length: 21 }, (_, i) => eslintLog(i)),
      "mcp_tools_ts_eslint_x_20261130_100000.log",
      "mcp_tools_ts_tsc_20261130_090000.log",
      "mcp_workspace_20261130_080000.log",
      "notes.txt",
    ];
    expect(staleLogs("eslint", names)).toEqual([eslintLog(0)]);
  });
});

describe("logPath", () => {
  it("names the tool and the local start time", () => {
    expect(logPath("eslint", START)).toBe(LOG);
  });
});

describe("parseArgs", () => {
  it("splits the tool name from the command after --", () => {
    expect(parseArgs(["eslint", "--", "eslint", ".", "--max-warnings", "0"])).toEqual({
      tool: "eslint",
      timeoutSeconds: 120,
      command: "eslint . --max-warnings 0",
    });
  });

  it("takes a time limit in seconds", () => {
    expect(parseArgs(["tsc", "--timeout=30", "--", "tsc"]).timeoutSeconds).toBe(30);
  });

  it.each([
    ["no --", ["eslint", "eslint", "."]],
    ["no command", ["eslint", "--"]],
    ["no tool", ["--", "eslint"]],
    ["a tool name that is not a plain word", ["../x", "--", "eslint"]],
    ["a zero time limit", ["eslint", "--timeout=0", "--", "eslint"]],
    ["an unknown option", ["eslint", "--fast", "--", "eslint"]],
  ])("rejects %s with the usage line", (_, argv) => {
    expect(() => parseArgs(argv)).toThrow(/^usage: node scripts\/run-tool\.mjs/);
  });
});

describe("runTool", () => {
  it("runs the command with the time limit in milliseconds", async () => {
    const { ran } = await tool({ status: 0 });
    expect(ran).toEqual([{ command: "eslint . --max-warnings 0", timeoutMs: 120_000 }]);
  });

  it("passes the tool's exit code through and prints nothing on success", async () => {
    const { exitCode, printed } = await tool({ status: 0 });
    expect(exitCode).toBe(0);
    expect(printed).toEqual([]);
  });

  it("returns a failing exit code and names the log", async () => {
    const { exitCode, printed } = await tool({ status: 2 });
    expect(exitCode).toBe(2);
    expect(printed).toEqual([`eslint: exit 2, log: ${LOG}`]);
  });

  it("fails with 124 on a timeout and says so", async () => {
    const { exitCode, printed } = await tool({ status: 1, timedOut: true });
    expect(exitCode).toBe(124);
    expect(printed).toEqual([`eslint: timed out after 120 s, log: ${LOG}`]);
  });

  it("fails a run that ended without an exit code", async () => {
    const { exitCode, printed } = await tool({ status: null });
    expect(exitCode).toBe(1);
    expect(printed).toEqual([`eslint: no exit code, log: ${LOG}`]);
  });

  it("writes the command, duration, result and full output to the log", async () => {
    const { written } = await tool({ status: 2, output: "a.ts\n  1:1 error\n" });
    expect(written).toHaveLength(1);
    expect(written[0]?.path).toBe(LOG);
    const text = written[0]?.text ?? "";
    expect(text).toContain("tool: eslint\n");
    expect(text).toContain("command: eslint . --max-warnings 0\n");
    expect(text).toContain("duration: 7.5 s\n");
    expect(text).toContain("result: exit 2\n");
    expect(text.endsWith("--- output ---\na.ts\n  1:1 error\n")).toBe(true);
  });

  it("removes the tool's stale logs from logs/", async () => {
    const logs = Array.from({ length: 21 }, (_, i) => eslintLog(i));
    const { removed } = await tool({ status: 0 }, undefined, undefined, logs);
    expect(removed).toEqual([`logs/${eslintLog(0)}`]);
  });

  it("keeps the tool's result when old logs cannot be removed", async () => {
    const logs = Array.from({ length: 21 }, (_, i) => eslintLog(i));
    const { exitCode, printed } = await tool({ status: 0 }, undefined, undefined, logs, () => {
      throw new Error("locked");
    });
    expect(exitCode).toBe(0);
    expect(printed).toEqual(["eslint: could not remove old logs: Error: locked"]);
  });

  it("keeps the tool's result when the log cannot be written", async () => {
    const { exitCode, printed } = await tool({ status: 2 }, undefined, () => {
      throw new Error("disk full");
    });
    expect(exitCode).toBe(2);
    expect(printed).toEqual([`eslint: could not write ${LOG}: Error: disk full`, "eslint: exit 2"]);
  });
});
