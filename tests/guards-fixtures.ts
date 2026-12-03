import type { Call } from "../plugin/hooks/policy";

/** A native Edit call on one path. */
export function edit(path: unknown): Call {
  return { toolName: "Edit", input: { file_path: path } };
}

/** A call to an mcp-workspace tool, `mcp__mcp-workspace__<tool>`. */
export function ws(tool: string, input: unknown): Call {
  return { toolName: `mcp__mcp-workspace__${tool}`, input };
}
