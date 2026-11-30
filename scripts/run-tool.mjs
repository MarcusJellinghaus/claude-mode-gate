// Runs one tool with a time limit and keeps its full output in logs/, so a tool that hangs
// fails with a pointer to its log instead of stalling the caller (a gate, an agent, CI).
// Usage: node scripts/run-tool.mjs <tool> [--timeout=<seconds>] -- <command...>
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { clearTimeout, setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

/** @typedef {{ status: number | null, timedOut: boolean, output: string }} ToolRun */
/**
 * @typedef {{
 *   run: (command: string, timeoutMs: number) => Promise<ToolRun>,
 *   now: () => Date,
 *   write: (path: string, text: string) => void,
 *   list: (dir: string) => string[],
 *   remove: (path: string) => void,
 *   print: (line: string) => void,
 * }} Deps
 */

const LOG_DIR = "logs";
const KEEP_LOGS = 20;
const DEFAULT_TIMEOUT_SECONDS = 120;
// The exit code coreutils `timeout` uses.
const TIMED_OUT_EXIT = 124;
const USAGE = "usage: node scripts/run-tool.mjs <tool> [--timeout=<seconds>] -- <command...>";

/** @param {number} n */
const pad = (n) => String(n).padStart(2, "0");

/**
 * @param {string} tool
 * @param {Date} at
 * @returns {string} `logs/mcp_tools_ts_<tool>_<YYYYMMDD_HHMMSS>.log`, in local time
 */
export function logPath(tool, at) {
  const date = `${String(at.getFullYear())}${pad(at.getMonth() + 1)}${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `${LOG_DIR}/mcp_tools_ts_${tool}_${date}_${time}.log`;
}

/**
 * @param {string} tool
 * @param {readonly string[]} names file names in logs/
 * @returns {string[]} the tool's logs beyond the newest 20; never another tool's or file
 */
export function staleLogs(tool, names) {
  const prefix = `mcp_tools_ts_${tool}_`;
  // The timestamp in the name sorts oldest first.
  const logs = names
    .filter(
      (name) => name.startsWith(prefix) && /^\d{8}_\d{6}\.log$/.test(name.slice(prefix.length)),
    )
    .toSorted();
  return logs.slice(0, Math.max(0, logs.length - KEEP_LOGS));
}

/**
 * @param {readonly string[]} argv
 * @returns {{ tool: string, timeoutSeconds: number, command: string }}
 */
export function parseArgs(argv) {
  const split = argv.indexOf("--");
  if (split === -1) throw new Error(USAGE);
  const [tool, ...options] = argv.slice(0, split);
  const command = argv.slice(split + 1);
  // A plain word only: the name becomes part of the log file's path.
  if (tool === undefined || !/^[\w-]+$/.test(tool) || command.length === 0) {
    throw new Error(USAGE);
  }
  let timeoutSeconds = DEFAULT_TIMEOUT_SECONDS;
  for (const option of options) {
    const seconds = Number(/^--timeout=(\d+)$/.exec(option)?.[1]);
    if (!(seconds > 0)) throw new Error(USAGE);
    timeoutSeconds = seconds;
  }
  return { tool, timeoutSeconds, command: command.join(" ") };
}

/**
 * @param {ToolRun} run
 * @param {number} timeoutSeconds
 */
function resultText(run, timeoutSeconds) {
  if (run.timedOut) return `timed out after ${String(timeoutSeconds)} s`;
  return run.status === null ? "no exit code" : `exit ${String(run.status)}`;
}

/**
 * @param {readonly string[]} argv
 * @param {Deps} deps
 * @returns {Promise<number>} the tool's exit code, 124 on a timeout, 1 without one
 */
export async function runTool(argv, deps) {
  const { tool, timeoutSeconds, command } = parseArgs(argv);
  const start = deps.now();
  const run = await deps.run(command, timeoutSeconds * 1000);
  const seconds = (deps.now().getTime() - start.getTime()) / 1000;
  const path = logPath(tool, start);
  const result = resultText(run, timeoutSeconds);
  const header = [
    `tool: ${tool}`,
    `command: ${command}`,
    `started: ${start.toISOString()}`,
    `duration: ${seconds.toFixed(1)} s`,
    `result: ${result}`,
    "--- output ---",
  ];
  let logged = true;
  try {
    deps.write(path, `${header.join("\n")}\n${run.output}`);
  } catch (error) {
    logged = false;
    deps.print(`${tool}: could not write ${path}: ${String(error)}`);
  }
  try {
    for (const name of staleLogs(tool, deps.list(LOG_DIR))) deps.remove(`${LOG_DIR}/${name}`);
  } catch (error) {
    deps.print(`${tool}: could not remove old logs: ${String(error)}`);
  }
  if (run.timedOut || run.status !== 0) {
    deps.print(`${tool}: ${result}${logged ? `, log: ${path}` : ""}`);
  }
  if (run.timedOut) return TIMED_OUT_EXIT;
  return run.status ?? 1;
}

// Kills the shell and everything it started: killing only the shell would leave a hung
// tool running.
/** @param {number} pid */
function killTree(pid) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]);
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The group has already exited.
  }
}

/**
 * Runs the command through a shell, which finds the tool's .cmd shim on Windows. The
 * command comes from package.json. Output is shown live and kept for the log.
 * @param {string} command
 * @param {number} timeoutMs
 * @returns {Promise<ToolRun>}
 */
function runCommand(command, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      shell: true,
      // Its own process group on POSIX, so killTree reaches the tool behind the shell.
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    /** @type {Buffer[]} */
    const chunks = [];
    let timedOut = false;
    child.stdout.on("data", (/** @type {Buffer} */ chunk) => {
      chunks.push(chunk);
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (/** @type {Buffer} */ chunk) => {
      chunks.push(chunk);
      process.stderr.write(chunk);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) killTree(child.pid);
    }, timeoutMs);
    const finish = (/** @type {number | null} */ status) => {
      clearTimeout(timer);
      resolve({ status, timedOut, output: Buffer.concat(chunks).toString("utf8") });
    };
    child.on("error", (error) => {
      chunks.push(Buffer.from(`${String(error)}\n`));
      finish(null);
    });
    child.on("close", finish);
  });
}

/**
 * @param {string} path
 * @param {string} text
 */
function writeLog(path, text) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- path is logs/ plus a checked tool name and a timestamp
  mkdirSync(dirname(path), { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- as above
  writeFileSync(path, text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runTool(process.argv.slice(2), {
      run: runCommand,
      now: () => new Date(),
      write: writeLog,
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- always LOG_DIR
      list: (dir) => readdirSync(dir),
      remove: (path) => {
        rmSync(path);
      },
      print: (line) => {
        console.error(line);
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
