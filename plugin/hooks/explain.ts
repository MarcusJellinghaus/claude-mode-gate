import type { Call } from "./policy";

const USAGE =
  "Usage: /gate-explain [--agent <id>] <tool> <input>. For Bash the input is the command; for any other tool a JSON object.";

type Parsed = { call: Call } | { usage: string };

/** Splits off the text before the first space; the rest drops only that one space. */
function firstWord(text: string): [string, string] {
  const space = text.indexOf(" ");
  return space === -1 ? [text, ""] : [text.slice(0, space), text.slice(space + 1)];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Turns the raw argument text of the command into the call to dry-run, or the usage text when it
 * names none. Bash input stays verbatim, so the dry run judges exactly what the user typed.
 */
export function parseExplainArgs(args: string): Parsed {
  let rest = args;
  let agentId: string | undefined;
  if (rest === "--agent" || rest.startsWith("--agent ")) {
    const [id, after] = firstWord(rest.slice("--agent ".length));
    if (id === "") return { usage: USAGE };
    agentId = id;
    rest = after;
  }
  const [tool, input] = firstWord(rest);
  if (tool === "") return { usage: USAGE };
  const agent = agentId === undefined ? {} : { agentId };
  if (tool === "Bash") return { call: { toolName: "Bash", input: { command: input }, ...agent } };
  const parsed = parseJson(input);
  if (!isPlainObject(parsed)) return { usage: USAGE };
  return { call: { toolName: tool, input: parsed, ...agent } };
}
