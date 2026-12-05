import type { BaseMode, Call, ChainEntry, Decision, Source } from "./policy";

const USAGE =
  "Usage: /gate-explain [--agent <id>] <tool> <input>. For Bash the input is the command; for any other tool a JSON object.";

type Parsed = { call: Call } | { usage: string };

interface ExplainFlags {
  mode: BaseMode;
  configOk: boolean;
  headless: boolean;
  versionOk: boolean | undefined;
  agent: boolean;
}

// The mod's own asks a headless run turns into denies; mirrors MOD_ASKS in gate.ts.
const CONVERTIBLE: readonly Source[] = ["rule", "guard", "bash-downgrade", "malformed", "version"];

const UNLESS_DENIES = "unless Claude Code denies";
const UNLESS_PROTECTED = "unless Claude Code denies, or asks from a setting, hook or plugin";
const UNLESS_PROTECTED_NATIVE =
  "unless Claude Code denies, or asks from a rule, setting, hook or plugin";
const UNLESS_ASKS = "unless Claude Code denies or asks";
const ASSUMED_ALLOW = "Claude Code's own verdict was assumed to be allow";
const CEILING = "the organisation's ceiling decided this call; explain passes no ceiling";
const NATIVE =
  "native: Claude Code's own permissions are the base; the mod adds the path guards and the active profiles";
const MANAGED = "an organisation's managed settings may still ask or deny";
const CONFIG_INVALID = "config invalid: /gate-check shows the errors";
const VERSION_NOTE = "the Claude Code version check did not pass: the mod's allow rules are off";
const APPROX_AGENT =
  "approximation: explained as an unbound subagent; a real assignment could allow this call";
const APPROX_HEADLESS = "approximation: a headless run turned the mod's ask into this deny";

/**
 * The dry-run report of one decision: its fields, the rule chain as decide walked it, and what
 * explain cannot see.
 */
export function explainText(d: Decision, flags: ExplainFlags): string {
  return [
    `verdict: ${d.verdict}`,
    `source: ${d.source}`,
    `rule: ${d.rule ?? "-"}`,
    `profile: ${d.profile ?? "-"}`,
    `message: ${d.message ?? "-"}`,
    ...section("chain", (d.chain ?? []).map(chainLine)),
    ...section(
      "notes",
      notesOf(d, flags).map((note) => `  - ${note}`),
    ),
  ].join("\n");
}

function section(name: string, lines: string[]): string[] {
  return lines.length === 0 ? [`${name}: -`] : [`${name}:`, ...lines];
}

function chainLine(e: ChainEntry): string {
  const profile = e.profile === undefined ? "" : ` [${e.profile}]`;
  const skipped = e.skipped === undefined ? "" : ` skipped: ${e.skipped}`;
  return `  ${String(e.step)} ${e.cls} ${e.text}${profile}${skipped}`;
}

// Fixed order: approximation, source notes, version, managed settings, config, mode.
function notesOf(d: Decision, f: ExplainFlags): string[] {
  const notes: string[] = [];
  if (f.agent) notes.push(APPROX_AGENT);
  else if (isConversion(d, f)) notes.push(APPROX_HEADLESS);
  notes.push(...sourceNotes(d, f.mode));
  if (f.versionOk !== true && d.source !== "version") notes.push(VERSION_NOTE);
  if (d.verdict !== "deny") notes.push(MANAGED);
  if (!f.configOk) notes.push(CONFIG_INVALID);
  if (f.mode === "native") notes.push(NATIVE);
  return notes;
}

// A deny rule or guard ends the chain with a deny entry; a converted ask does not.
function isConversion(d: Decision, f: ExplainFlags): boolean {
  return (
    f.headless &&
    d.verdict === "deny" &&
    CONVERTIBLE.includes(d.source) &&
    d.chain?.at(-1)?.cls !== "deny"
  );
}

// Explain passes Claude Code's verdict as allow, so a non-deny may still meet its deny or ask.
function sourceNotes(d: Decision, mode: BaseMode): string[] {
  if (d.source === "ceiling") return [CEILING];
  if (d.source === "version")
    return d.verdict === "deny" ? [VERSION_NOTE] : [UNLESS_DENIES, VERSION_NOTE];
  if (d.verdict === "deny") return [];
  if (d.source === "claude-code") return [UNLESS_ASKS, ASSUMED_ALLOW];
  if (d.verdict === "ask") return [UNLESS_DENIES];
  return [mode === "native" ? UNLESS_PROTECTED_NATIVE : UNLESS_PROTECTED];
}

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
