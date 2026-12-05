import { checkPaths, guardTargets, type GuardContext, type PathHit } from "../plugin/hooks/guards";
import type { BaseMode, Call } from "../plugin/hooks/policy";

/** The home folder of the default context. */
export const HOME = "C:\\Users\\x";
/** The project folder of the default context. */
export const PROJECT = "C:\\Users\\x\\proj";

/** The default context: a Windows project inside a usable home folder. */
export const CTX: GuardContext = {
  projectDirs: [PROJECT],
  homeDirs: [HOME],
  configFiles: ["C:\\Users\\x\\.config\\mode-gate\\config.json"],
  logFiles: ["C:\\Users\\x\\proj\\logs\\mode-gate.log.jsonl"],
};

/** A native Edit call on one path. */
export function edit(path: unknown): Call {
  return { toolName: "Edit", input: { file_path: path } };
}

/** A call to an mcp-workspace tool, `mcp__mcp-workspace__<tool>`. */
export function ws(tool: string, input: unknown): Call {
  return { toolName: `mcp__mcp-workspace__${tool}`, input };
}

/** Runs a covered call through guardTargets and checkPaths, mod mode by default, without resolved paths. */
export function hitOf(
  call: Call,
  ctx: GuardContext = CTX,
  mode: BaseMode = "mod",
): PathHit | undefined {
  const targets = guardTargets(call);
  if (targets === undefined) return undefined;
  const pathTargets = targets.paths.map((path) => ({ path, resolved: [] }));
  return checkPaths({ targets: pathTargets, asks: targets.asks, ctx, mode });
}

/** The guard result for an Edit of one path. */
export function resultOf(path: string, ctx: GuardContext = CTX) {
  return hitOf(edit(path), ctx)?.result;
}
