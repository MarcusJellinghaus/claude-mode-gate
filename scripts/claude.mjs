// The one way the repo starts Claude Code: the version pinned in package.json, through the
// package's cli-wrapper.cjs. Its `bin` target is a placeholder that the postinstall replaces,
// and `ignore-scripts=true` skips that; the wrapper finds the platform binary on its own.
// No shell: on Windows cmd.exe would find the repo's own claude.bat first.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * @param {string} pkgDir the package folder
 * @param {readonly string[]} args
 * @param {string} nodePath process.execPath
 * @returns {{ command: string, args: string[] }}
 */
export function claudeCommand(pkgDir, args, nodePath) {
  return { command: nodePath, args: [resolve(pkgDir, "cli-wrapper.cjs"), ...args] };
}

/**
 * @overload
 * @param {readonly string[]} args
 * @param {{ env: NodeJS.ProcessEnv, stdio: "pipe", encoding: "utf8" }} options
 * @returns {import("node:child_process").SpawnSyncReturns<string>}
 */
/**
 * @overload
 * @param {readonly string[]} args
 * @param {{ env: NodeJS.ProcessEnv, stdio: "inherit" | "ignore" | "pipe" }} options
 * @returns {import("node:child_process").SpawnSyncReturns<Buffer>} `stdout` and `stderr` are null unless piped
 */
/**
 * @param {readonly string[]} args
 * @param {{ env: NodeJS.ProcessEnv, stdio: "inherit" | "ignore" | "pipe", encoding?: "utf8" }} options
 * @returns {import("node:child_process").SpawnSyncReturns<string | Buffer>}
 */
function spawnClaude(args, { env, stdio, encoding }) {
  // A literal specifier on a `require` binding, so knip counts the devDependency as used.
  const require = createRequire(import.meta.url);
  const pkgFile = require.resolve("@anthropic-ai/claude-code/package.json");
  const command = claudeCommand(dirname(pkgFile), args, process.execPath);
  const result = spawnSync(command.command, command.args, {
    stdio,
    encoding,
    env: { ...env, DISABLE_AUTOUPDATER: "1" },
  });
  if (result.error) {
    // Without this, a failed spawn (ENOENT, EACCES) would exit 1 with no output.
    console.error(`claude: ${result.error.message}`);
  }
  return result;
}

/**
 * @param {readonly string[]} args
 * @param {{ env?: NodeJS.ProcessEnv, stdio?: "inherit" | "ignore" }} [options]
 * @returns {number} the exit code
 */
export function runClaude(args, { env = process.env, stdio = "inherit" } = {}) {
  const result = spawnClaude(args, { env, stdio });
  return result.error ? 1 : (result.status ?? 1);
}

/**
 * The code for a run without an exit status, ended by a signal: not 1, the validator's own failure
 * code, so a caller never judges the output of a run that was cut off.
 */
const NO_STATUS = 128;

/**
 * @param {Pick<import("node:child_process").SpawnSyncReturns<string>, "status" | "signal" | "stdout" | "stderr" | "error">} result
 * @returns {{ code: number, output: string }} the exit code and stdout followed by stderr
 */
export function capturedResult(result) {
  if (result.error) return { code: 1, output: "" };
  return { code: result.status ?? NO_STATUS, output: result.stdout + result.stderr };
}

/**
 * For a caller that judges the output itself, such as scripts/plugin-validate.mjs.
 * @param {readonly string[]} args
 * @returns {{ code: number, output: string }} the exit code and stdout followed by stderr
 */
export function captureClaude(args) {
  return capturedResult(spawnClaude(args, { env: process.env, stdio: "pipe", encoding: "utf8" }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(runClaude(process.argv.slice(2)));
}
