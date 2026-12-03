import type { Call, GuardResult } from "./policy";

/** A guard result with the path (or field) it is about, for the toast. */
export interface PathHit {
  result: GuardResult;
  path: string;
}

/** What the path guard must look at: the string path fields of a covered call, plus an ordinary ask per field it cannot read. */
export interface GuardTargets {
  paths: string[];
  asks: PathHit[];
}

const NATIVE_TOOLS = new Set(["Edit", "Write"]);

// Keyed by the MCP tool name after the last `__`, so any server prefix matches.
const MCP_FIELDS = new Map<string, readonly string[]>([
  ["edit_file", ["file_path"]],
  ["save_file", ["file_path"]],
  ["append_file", ["file_path"]],
  ["delete_this_file", ["file_path"]],
  ["delete_directory", ["dir_path"]],
  ["move_file", ["source_path", "destination_path"]],
  ["github_issue_view", ["body_file"]],
]);

/** The path fields of a covered tool name; undefined for every other tool. */
function fieldsOf(toolName: string): readonly string[] | undefined {
  if (NATIVE_TOOLS.has(toolName)) return ["file_path"];
  const cut = toolName.lastIndexOf("__");
  return cut === -1 ? undefined : MCP_FIELDS.get(toolName.slice(cut + 2));
}

/** The own entry of a field, never one inherited from the prototype. */
function ownEntry(input: unknown, field: string): [string, unknown] | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  return Object.entries(input as Record<string, unknown>).find(([key]) => key === field);
}

/** Picks the path fields of a covered write tool; undefined for every other tool. */
export function guardTargets(call: Call): GuardTargets | undefined {
  const { toolName, input } = call;
  if (typeof toolName !== "string") return undefined;
  const fields = fieldsOf(toolName);
  if (fields === undefined) return undefined;
  // body_file is optional: without it, github_issue_view writes nothing.
  if (fields[0] === "body_file" && (ownEntry(input, "body_file")?.[1] ?? null) === null) {
    return undefined;
  }
  const targets: GuardTargets = { paths: [], asks: [] };
  for (const field of fields) {
    const value = ownEntry(input, field)?.[1];
    if (typeof value === "string") targets.paths.push(value);
    else targets.asks.push({ path: field, result: fieldAsk(toolName, field) });
  }
  return targets;
}

/** The ordinary ask for a field that is missing or not a string. */
function fieldAsk(toolName: string, field: string): GuardResult {
  return { kind: "ask", message: `${toolName} has no string ${field}: cannot check its path` };
}
