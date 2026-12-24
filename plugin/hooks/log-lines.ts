import { driveOf, isRooted, isUnder, joinPath } from "./paths";
import { BASH_METACHARACTERS } from "./policy";
import type { Call, Decision, Verdict } from "./policy";

/** The text that stands in for a masked secret. */
export const MASK = "***";

// A key name that marks its whole value as secret, whatever the value's type.
const SECRET_NAME = /(token|key|secret|password|passwd|authorization)/i;

// Every pattern stays linear on any input: the hooks mask whole commands, and a slow pattern would block them.
// An Authorization value runs to the end of the line or to a quote, so the scheme is masked with the credential.
const AUTHORIZATION = /(authorization\\?["']?\s*[:=]\s*\\?["']?)(?:[^\r\n"'\\]|\\(?!["']))+/gi;
// The lookbehind starts a match only at the start of a name and the lookahead finds the secret word once.
// The value: an existing mask (so a second pass changes nothing), an escaped quoted string, a quoted string, a bare word.
const SECRET_VALUE =
  /(?<![\w.-])(?=[\w.-]*(?:token|key|secret|password|passwd))([\w.-]+\\?["']?\s*[:=]\s*)(?:\*{3}|\\"(?:[^"\\]|\\\\\\"|\\(?!"))*(?:\\")?|\\'(?:[^'\\]|\\(?!'))*(?:\\')?|"(?:[^"\\]|\\[\s\S])*\\?"?|'[^']*'?|[^\s"',}]+)/gi;
// Runs last: run first, it would cut a password with an `@` in it short and leave its end readable.
const URL_CREDENTIALS = /(:\/\/)[^\s/?#"']+@/g;

/** Masks obvious secrets in one string: Authorization headers, *_TOKEN=, *_KEY=, *SECRET*=, *PASSWORD*= values and URL credentials. */
export function maskText(text: string): string {
  return text
    .replace(AUTHORIZATION, `$1${MASK}`)
    .replace(SECRET_VALUE, `$1${MASK}`)
    .replace(URL_CREDENTIALS, `$1${MASK}@`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Masks every string inside a JSON value, and the whole value under a secret-named key (keys kept), so no logged field can be missed. */
export function maskDeep(value: unknown): unknown {
  if (typeof value === "string") return maskText(value);
  if (Array.isArray(value)) return value.map(maskDeep);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_NAME.test(key) ? MASK : maskDeep(item),
    ]),
  );
}

/** A value cut to max characters, noting its full length; shorter strings come back unchanged. */
export function cutText(text: string, max: number): string | { cut: string; length: number } {
  return text.length <= max ? text : { cut: text.slice(0, max), length: text.length };
}

/** A Bash command is cut at this many characters, an MCP argument at MAX_ARG. */
export const MAX_COMMAND = 1000;
/** An MCP argument is cut at this many characters, so one large argument cannot fill the log. */
export const MAX_ARG = 200;

const MCP_PREFIX = "mcp__";

/** The server of an `mcp__<server>__<tool>` name: the part up to the first "__" after the prefix. */
export function mcpServerOf(tool: string): string | undefined {
  if (!tool.startsWith(MCP_PREFIX)) return undefined;
  const rest = tool.slice(MCP_PREFIX.length);
  const end = rest.indexOf("__");
  return end > 0 ? rest.slice(0, end) : undefined;
}

// The own value of a key, never one inherited from the prototype.
function fieldOf(input: unknown, key: string): unknown {
  return isPlainObject(input) ? new Map(Object.entries(input)).get(key) : undefined;
}

function stringOf(input: unknown, key: string): string | undefined {
  const value = fieldOf(input, key);
  return typeof value === "string" ? value : undefined;
}

const FILE_TOOLS = new Set(["Read", "Write", "Edit", "NotebookEdit", "Glob", "Grep"]);
const PATH_KEYS = ["file_path", "notebook_path", "path"];
// Fields that hold file contents: never logged, for any tool.
const CONTENT_KEYS = new Set(["content", "old_string", "new_string", "new_source"]);

function pathOf(tool: unknown, input: unknown): string | undefined {
  if (typeof tool !== "string" || !FILE_TOOLS.has(tool)) return undefined;
  return PATH_KEYS.map((key) => stringOf(input, key)).find((p) => p !== undefined);
}

function bashFields(input: unknown): Record<string, unknown> {
  const command = stringOf(input, "command");
  if (command === undefined) return {};
  return {
    command: cutText(maskText(command), MAX_COMMAND),
    metachars: BASH_METACHARACTERS.some((m) => command.includes(m)),
  };
}

// Values are masked before they are cut, since a cut can hide a secret's closing quote.
function mcpFields(tool: string, input: unknown): Record<string, unknown> {
  const kept = isPlainObject(input)
    ? Object.fromEntries(Object.entries(input).filter(([key]) => !CONTENT_KEYS.has(key)))
    : {};
  const masked = maskDeep(kept) as Record<string, unknown>;
  const args = Object.fromEntries(
    Object.entries(masked).map(([key, v]) => [
      key,
      cutText(typeof v === "string" ? v : JSON.stringify(v), MAX_ARG),
    ]),
  );
  return { server: mcpServerOf(tool) ?? null, args };
}

/** The logged part of a call's input, masked before it is cut: named fields only, never a spread of the input. */
function inputFields(tool: unknown, input: unknown): Record<string, unknown> {
  if (tool === "Bash") return bashFields(input);
  if (tool === "Skill") {
    const skill = stringOf(input, "skill");
    return skill === undefined ? {} : { skill };
  }
  if (typeof tool === "string" && tool.startsWith(MCP_PREFIX)) return mcpFields(tool, input);
  const path = pathOf(tool, input);
  return path === undefined ? {} : { path };
}

// A `~` path is never joined to the root, which would log a home file as inside the project.
function insideRoot(path: string, root: string | undefined): boolean | null {
  if (root === undefined || path.startsWith("~")) return null;
  return isUnder(isRooted(path) ? path : joinPath(root, path), root, driveOf(root));
}

/** What a `check` line records about one permission decision; no file contents, no tool output. */
interface CheckFacts {
  call: Call;
  decision: Pick<Decision, "verdict" | "source" | "rule" | "profile">;
  ceiling?: Verdict | undefined;
  claude?:
    | {
        reason?: string | undefined;
        rule?: string | undefined;
        hook?: string | undefined;
        setting?: string | undefined;
        plugin?: string | undefined;
        ceiling?: string | undefined;
      }
    | undefined;
  active: readonly string[];
  /** "person", "host" or "none"; absent only on a tool.call deny, which is asked of nobody. */
  approver?: string | undefined;
  readOnly?: boolean | undefined;
  /** Newest first, this loop. */
  skills: readonly string[];
  agentType?: string | undefined;
  promptId?: string | undefined;
  /** The session root; undefined when it could not be read. */
  root: string | undefined;
}

const MAX_SKILLS = 5;

/** The fields of a `check` line; the write queue adds kind, time and session. */
export function checkFields(f: CheckFacts): Record<string, unknown> {
  const { call, decision: d } = f;
  // Only the mod's own rule and version decisions name a rule; Claude Code's goes in `claude.rule`.
  const named = d.source === "rule" || d.source === "version";
  const path = pathOf(call.toolName, call.input);
  return {
    // First, so no input-derived field can overwrite a later one.
    ...inputFields(call.toolName, call.input),
    tool: typeof call.toolName === "string" ? call.toolName : null,
    ...(call.toolCallId === undefined ? {} : { toolCallId: call.toolCallId }),
    agent: call.agentId ?? "main",
    verdict: f.ceiling === "ask" && d.verdict === "allow" ? "ask" : d.verdict,
    source: d.source,
    rule: named ? (d.rule ?? null) : null,
    profile: named ? (d.profile ?? null) : null,
    active: [...f.active],
    ...(f.claude === undefined ? {} : { claude: f.claude }),
    ...(f.ceiling === undefined ? {} : { ceiling: f.ceiling }),
    ...(f.approver === undefined ? {} : { approver: f.approver }),
    ...(f.readOnly === undefined ? {} : { readOnly: f.readOnly }),
    skills: f.skills.slice(0, MAX_SKILLS),
    agentType: f.agentType ?? null,
    ...(f.promptId === undefined ? {} : { promptId: f.promptId }),
    ...(path === undefined ? {} : { insideRoot: insideRoot(path, f.root) }),
  };
}
