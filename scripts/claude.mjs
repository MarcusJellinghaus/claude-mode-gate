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
 * @param {readonly string[]} args
 * @param {{ env?: NodeJS.ProcessEnv, stdio?: "inherit" | "ignore" }} [options]
 * @returns {number} the exit code
 */
export function runClaude(args, { env = process.env, stdio = "inherit" } = {}) {
  // A literal specifier on a `require` binding, so knip counts the devDependency as used.
  const require = createRequire(import.meta.url);
  const pkgFile = require.resolve("@anthropic-ai/claude-code/package.json");
  const command = claudeCommand(dirname(pkgFile), args, process.execPath);
  const result = spawnSync(command.command, command.args, {
    stdio,
    env: { ...env, DISABLE_AUTOUPDATER: "1" },
  });
  if (result.error) {
    // Without this, a failed spawn (ENOENT, EACCES) would exit 1 with no output.
    console.error(`claude: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(runClaude(process.argv.slice(2)));
}
