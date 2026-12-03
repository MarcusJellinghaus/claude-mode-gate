// Which Claude Code the mod accepts. Pure: no imports, no `$`.

/** A constant tuple, so the floor itself never needs parsing. */
const FLOOR_CORE = [2, 1, 326] as const;
/** The floor equals plugin.json's `engines`; tests/engine-version.test.ts fails while they differ. */
export const FLOOR = FLOOR_CORE.join(".");

/** The part of `$.session.version()`'s answer the check reads. */
interface EngineVersion {
  version: string;
  base?: string;
}

/** The numeric `<major>.<minor>.<patch>` core; a `-dev` suffix compares by its core. */
function core(text: string): readonly [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

/** True only when the running Claude Code is at or above the floor; unknown or unparsable fails. */
export function versionPasses(found: EngineVersion | undefined): boolean {
  if (found === undefined) return false;
  const have = core(found.base ?? found.version);
  if (have === undefined) return false;
  const [major, minor, patch] = have;
  const [floorMajor, floorMinor, floorPatch] = FLOOR_CORE;
  if (major !== floorMajor) return major > floorMajor;
  if (minor !== floorMinor) return minor > floorMinor;
  return patch >= floorPatch;
}

/** The text shown once when the running Claude Code is below the floor or unknown. */
export function versionWarning(found: EngineVersion | undefined): string {
  return `mode-gate: needs Claude Code ${FLOOR} or newer; this session runs ${found?.version ?? "unknown"}. Update Claude Code.`;
}
