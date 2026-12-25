// Lays the engine's `claude-code` types under plugin/.claude-plugin/types/ so `tsc` can resolve them,
// with the Claude Code version pinned in package.json, started through scripts/claude.mjs on the
// plugin/ folder. Claude Code writes them when it loads the mod from a folder it watches, before it
// checks the login, so a `-p` run that fails to authenticate is enough (docs/design/assumptions.md,
// "Assumptions", rows 16 and 23). The laid types are fine only when they come from the pin.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runClaude } from "./claude.mjs";

const TYPES_FILE = "plugin/.claude-plugin/types/claude-code/index.d.ts";

/**
 * @param {string | undefined} text the laid file
 * @returns {string | undefined} X from "// Written by Claude Code X."
 */
export function laidVersionOf(text) {
  const first = text?.split(/\r?\n/, 1)[0];
  return first?.match(/^\/\/ Written by Claude Code (\S+?)\.?$/)?.[1];
}

/**
 * @param {{ devDependencies?: Record<string, string> }} pkg
 * @returns {string | undefined}
 */
export function pinnedVersion(pkg) {
  return pkg.devDependencies?.["@anthropic-ai/claude-code"];
}

/**
 * @param {{ laidVersion: () => string | undefined, run: () => number, pin: string, force?: boolean }} deps
 * @returns {{ ok: true, version: string } | { ok: false, message: string }}
 */
export function layTypes({ laidVersion, run, pin, force = false }) {
  if (!force && laidVersion() === pin) return { ok: true, version: pin };
  // The exit code is ignored: the run fails at the login check, after the types are laid.
  run();
  const laid = laidVersion();
  if (laid === pin) return { ok: true, version: laid };
  return {
    ok: false,
    message:
      laid === undefined
        ? `${TYPES_FILE} is missing after the lay: run \`npm ci\`, then \`npm run types:lay\`.`
        : `types laid by Claude Code ${laid}, but package.json pins ${pin}: run \`npm ci\`.`,
  };
}

/**
 * A placeholder key makes the run fail at the login check instead of calling the model.
 * From 2.1.323 Claude Code lays the types only in a plugin folder it watches, and
 * `claude -p` watches a `--plugin-dir` only when CLAUDE_CODE_PLUGIN_DIR_WATCH is 1.
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function claudeEnv(env) {
  return {
    ...env,
    ANTHROPIC_API_KEY: "sk-ant-placeholder-so-no-model-call",
    CLAUDE_CODE_PLUGIN_DIR_WATCH: "1",
  };
}

/** @returns {string | undefined} */
function readLaidVersion() {
  return existsSync(TYPES_FILE) ? laidVersionOf(readFileSync(TYPES_FILE, "utf8")) : undefined;
}

/** @returns {number} */
function main() {
  const parsed = /** @type {unknown} */ (JSON.parse(readFileSync("package.json", "utf8")));
  const pin = pinnedVersion(/** @type {{ devDependencies?: Record<string, string> }} */ (parsed));
  if (pin === undefined) {
    console.error("lay-types: package.json pins no @anthropic-ai/claude-code");
    return 1;
  }
  const result = layTypes({
    laidVersion: readLaidVersion,
    run: () =>
      runClaude(["-p", "ok", "--plugin-dir", "plugin", "--strict-mcp-config"], {
        env: claudeEnv(process.env),
        stdio: "ignore",
      }),
    pin,
    force: process.argv.includes("--force"),
  });
  if (result.ok) {
    console.log(`lay-types: ok (${result.version})`);
    return 0;
  }
  console.error(`lay-types: ${result.message}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
