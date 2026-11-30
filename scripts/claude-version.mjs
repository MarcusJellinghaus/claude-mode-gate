// Compares the installed Claude Code version with the floor in plugin.json's `engines` and the pin
// in package.json. The launchers call `node scripts/claude-version.mjs <version>`: exit 0 means no
// pause, any other code pauses so the user can read the message.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pinnedVersion } from "./lay-types.mjs";

/**
 * The numeric core of a version; a `-dev` suffix is ignored.
 * @param {string | undefined} text
 * @returns {[number, number, number] | undefined}
 */
export function parseVersion(text) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(text ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/**
 * True when `version` parses and its core is at or above `floor`'s.
 * @param {string} version
 * @param {string} floor
 * @returns {boolean}
 */
export function atLeast(version, floor) {
  const a = parseVersion(version);
  const b = parseVersion(floor);
  if (!a || !b) return false;
  const [major, minor, patch] = a;
  const [floorMajor, floorMinor, floorPatch] = b;
  if (major !== floorMajor) return major > floorMajor;
  if (minor !== floorMinor) return minor > floorMinor;
  return patch >= floorPatch;
}

/**
 * The floor in an `engines` value: ">=X.Y.Z" exactly, else undefined.
 * @param {unknown} engines
 * @returns {string | undefined}
 */
export function floorOf(engines) {
  if (typeof engines !== "object" || engines === null) return undefined;
  const range = /** @type {Record<string, unknown>} */ (engines)["claude-code"];
  if (typeof range !== "string") return undefined;
  return /^>=(\d+\.\d+\.\d+)$/.exec(range)?.[1];
}

/**
 * `floor` and `pin` are undefined when plugin.json or package.json could not be read or holds none.
 * @param {string | undefined} have
 * @param {string | undefined} floor
 * @param {string | undefined} pin
 * @returns {{ message: string | undefined, pause: boolean }}
 */
export function launcherVerdict(have, floor, pin) {
  if (floor === undefined || pin === undefined || parseVersion(pin) === undefined) {
    return {
      message:
        "WARNING: cannot read the supported Claude Code versions from plugin.json and package.json.",
      pause: true,
    };
  }
  const fix = `mode-gate needs ${floor} or newer. Fix: claude install ${pin}`;
  if (!have) return { message: `WARNING: Claude Code not found. ${fix}`, pause: true };
  if (!atLeast(have, floor)) {
    return { message: `WARNING: Claude Code ${have} is not supported: ${fix}`, pause: true };
  }
  if (!atLeast(pin, have)) {
    return {
      message: `Note: Claude Code ${have} is newer than ${pin}, the version mode-gate is tested on.`,
      pause: false,
    };
  }
  return { message: undefined, pause: false };
}

/**
 * A failed read or parse gives undefined.
 * @param {() => string} read
 * @returns {unknown}
 */
function parsed(read) {
  try {
    return /** @type {unknown} */ (JSON.parse(read()));
  } catch {
    return undefined;
  }
}

/** @returns {number} 0 = no pause, 1 = pause */
function main() {
  const plugin = /** @type {{ engines?: unknown } | null | undefined} */ (
    parsed(() => readFileSync("plugin/.claude-plugin/plugin.json", "utf8"))
  );
  const pkg = /** @type {{ devDependencies?: Record<string, string> } | null | undefined} */ (
    parsed(() => readFileSync("package.json", "utf8"))
  );
  const verdict = launcherVerdict(
    process.argv[2],
    floorOf(plugin?.engines),
    pinnedVersion(pkg ?? {}),
  );
  if (verdict.message !== undefined) console.log(verdict.message);
  return verdict.pause ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
