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
  /** The main conversation's mode, as the engine holds it; logged on main-loop calls only. */
  permissionMode?: string | undefined;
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
    // A subagent can run under a mode of its own, so the main conversation's would mislead.
    ...(f.permissionMode === undefined || call.agentId !== undefined
      ? {}
      : { permissionMode: f.permissionMode }),
    ...(path === undefined ? {} : { insideRoot: insideRoot(path, f.root) }),
  };
}

type Fields = Record<string, unknown>;

// Absent facts are left out of a line, never written as undefined or null.
function defined(fields: Fields): Fields {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
}

/** Who provides a tool or an agent, as the engine's `Origin` says it. */
export interface OriginLike {
  plugin: string;
  tier?: string | undefined;
}

const MCP_PROVIDER = "mcp:";

// A configured MCP server's tool is provided by `mcp:<server>`; any other tool falls back to its name.
function serverOf(tool: string, provider: OriginLike | undefined): string | undefined {
  const plugin = provider?.plugin;
  if (plugin?.startsWith(MCP_PROVIDER) === true) return plugin.slice(MCP_PROVIDER.length);
  return mcpServerOf(tool);
}

/** The fields of a `tools` line: every tool the session lists, MCP tools with their server. */
export function toolsFields(tools: readonly { name: string; mcp: boolean }[]): Fields {
  return {
    tools: tools.map((t) =>
      defined({ name: t.name, mcp: t.mcp, server: t.mcp ? mcpServerOf(t.name) : undefined }),
    ),
  };
}

/** The fields of a `described` line: who provides a tool, where its MCP server is, and whether it is deferred; never its description. */
export function describedFields(
  e: {
    tool: string;
    provider?: OriginLike | undefined;
    mcpServer?: { type: string; origin?: string | undefined } | undefined;
  },
  isDeferred: boolean,
): Fields {
  return defined({
    tool: e.tool,
    provider: e.provider?.plugin,
    tier: e.provider?.tier,
    isDeferred,
    server: serverOf(e.tool, e.provider),
    transport: e.mcpServer?.type,
    origin: e.mcpServer?.origin,
  });
}

/** The fields of an `offered` line: whether one loop's model is offered a tool. */
export function offeredFields(
  e: {
    tool: string;
    provider?: OriginLike | undefined;
    agentId?: string | undefined;
    subagentType?: string | undefined;
  },
  isOffered: boolean,
): Fields {
  return defined({
    tool: e.tool,
    provider: e.provider?.plugin,
    tier: e.provider?.tier,
    server: serverOf(e.tool, e.provider),
    agent: e.agentId ?? "main",
    agentType: e.subagentType,
    isOffered,
  });
}

/** The context fields every classic hook input carries. */
interface ClassicLike {
  prompt_id?: string | undefined;
  permission_mode?: string | undefined;
  agent_id?: string | undefined;
  agent_type?: string | undefined;
}

/** A classic `UserPromptSubmit` input. */
interface ClassicPromptLike extends ClassicLike {
  /** Never read: the prompt text stays out of the log. */
  prompt: string;
  source?: string | undefined;
}

/** The fields of a `prompt` line: the prompt's id, source and permission mode; never the prompt text. */
export function promptFields(e: ClassicPromptLike): Fields {
  return defined({
    promptId: e.prompt_id,
    source: e.source,
    permissionMode: e.permission_mode,
    agent: e.agent_id ?? "main",
  });
}

/** A `skill.prompt` input; its `text` is never read. */
interface SkillPromptLike {
  skill: string;
  source: string;
  pluginName?: string | undefined;
  path?: string | undefined;
  frontmatter: Readonly<Record<string, unknown>>;
}

/** The fields of a `skill` line: which skill, whose it is, where its file is and the tools it allows; never its text. */
export function skillFields(e: SkillPromptLike): Fields {
  return defined({
    skill: e.skill,
    source: e.source,
    plugin: e.pluginName,
    path: e.path,
    allowedTools: fieldOf(e.frontmatter, "allowed-tools"),
  });
}

/** The fields of a `command` line: the slash command and its arguments as typed. */
export function commandFields(e: { command: string; args: string }): Fields {
  return { command: e.command, args: e.args };
}

/** What an `agent` line records about a subagent, from `agent.spawn` or a classic `SubagentStart`. */
interface AgentFacts {
  agentId?: string | undefined;
  agentType?: string | undefined;
  permissionMode?: string | undefined;
  model?: string | undefined;
  background?: boolean | undefined;
  fork?: boolean | undefined;
  parentAgentId?: string | undefined;
  profiles?: readonly string[] | undefined;
}

/** The fields of an `agent` line; without an agent id (a denied spawn) there is no `agent` field, never `main`. */
export function agentFields(f: AgentFacts): Fields {
  return defined({
    agent: f.agentId,
    agentType: f.agentType,
    permissionMode: f.permissionMode,
    model: f.model,
    background: f.background,
    fork: f.fork,
    parentAgentId: f.parentAgentId,
    profiles: f.profiles === undefined ? undefined : [...f.profiles],
  });
}

/** The fields of a `judge` line: the verdict the classifier or a hook gave on one call. */
export function judgeFields(
  tool: string,
  toolCallId: string | undefined,
  agentId: string | undefined,
  verdict: unknown,
): Fields {
  return defined({
    tool,
    toolCallId,
    agent: agentId ?? "main",
    decision: stringOf(verdict, "decision") ?? null,
    reason: stringOf(verdict, "reason"),
    plugin: stringOf(verdict, "plugin"),
  });
}

/** A classic input about one tool call. */
interface ClassicToolLike extends ClassicLike {
  tool_name: string;
  tool_input: unknown;
  mcp_server?: { name: string; source: string } | undefined;
}

// Logged as `mcpServer`, so it does not clash with the `server` of the input fields.
function callContext(e: ClassicToolLike): Fields {
  return {
    tool: e.tool_name,
    agent: e.agent_id ?? "main",
    permissionMode: e.permission_mode,
    promptId: e.prompt_id,
    agentType: e.agent_type,
    mcpServer: e.mcp_server,
  };
}

/** A classic `PermissionRequest` input. */
interface ClassicPermissionRequestLike extends ClassicToolLike {
  permission_suggestions?: unknown;
}

/** The fields of a `prompted` line; with no call id, it is joined to its `check` line by tool, input and time. */
export function promptedFields(e: ClassicPermissionRequestLike): Fields {
  return defined({
    // First, so no input-derived field can overwrite a later one.
    ...inputFields(e.tool_name, e.tool_input),
    ...callContext(e),
    permissionSuggestions: e.permission_suggestions,
  });
}

/** A classic `PermissionDenied` input. */
interface ClassicPermissionDeniedLike extends ClassicToolLike {
  tool_use_id: string;
  reason: string;
}

/** The fields of a `denied` line; a refused call has no `done` line, so its permission mode is logged here. */
export function deniedFields(e: ClassicPermissionDeniedLike): Fields {
  return defined({ ...callContext(e), toolCallId: e.tool_use_id, reason: e.reason });
}

/** A classic `PostToolUse` or `PostToolUseFailure` input; its `tool_response` and `error` are never read. */
interface ClassicPostToolLike extends ClassicToolLike {
  tool_use_id: string;
  duration_ms?: number | undefined;
  is_interrupt?: boolean | undefined;
}

/** The fields of a `done` line: how a call ended; never its response or error text, which can hold tool output. */
export function doneFields(e: ClassicPostToolLike, failed: boolean): Fields {
  return defined({
    ...callContext(e),
    toolCallId: e.tool_use_id,
    ok: !failed,
    interrupted: failed ? (e.is_interrupt ?? false) : undefined,
    durationMs: e.duration_ms,
  });
}

/** The machine name: MODE_GATE_MACHINE, the config key, COMPUTERNAME, HOSTNAME, /etc/hostname, else null. */
export function machineName(s: {
  envMachine?: string | undefined;
  configMachine?: string | undefined;
  computerName?: string | undefined;
  hostName?: string | undefined;
  etcHostname?: string | undefined;
}): string | null {
  const names = [s.envMachine, s.configMachine, s.computerName, s.hostName, s.etcHostname];
  return names.map((n) => n?.trim()).find((n) => n !== undefined && n !== "") ?? null;
}

type SettingsLayer = "user" | "project" | "local" | "flag" | "policy";

/** Everything the session line records, gathered by the wiring. */
export interface SessionFacts {
  /** new-session: the first line under a session id not seen yet, for example after /clear. */
  trigger: "start" | "gate-on" | "gate-off" | "new-session" | "config-change";
  machine: string | null;
  platform?: string;
  hosted?: boolean;
  os: { name: string | null; release: string | null; arch: string | null };
  container: boolean;
  interactive: boolean;
  versions: { claudeCode: string | null; mod: string | null; model: string | null };
  pluginRoot: string | null;
  cwd: string | null;
  root: string | null;
  /** Logged as given; the write queue masks the credentials a remote can hold. */
  repo: unknown;
  mod: {
    base: string;
    configPath: string | null;
    active: string[];
    startProfiles: string[];
    repoProfiles: string[];
  };
  /** Spelled out, not imported: the shape of setup.ts's SourceRead, which this file may not import. */
  settings: Record<SettingsLayer, { value: unknown } | { error: string }>;
}

const PERMISSION_KEYS = ["allow", "ask", "deny", "defaultMode", "additionalDirectories"];

// Only the permission parts and the plugin names: other settings such as `env` can hold secrets.
function permissionsOf(settings: unknown): Fields {
  if (!isPlainObject(settings)) return {};
  const permissions = fieldOf(settings, "permissions");
  const plugins = fieldOf(settings, "enabledPlugins");
  return defined({
    ...Object.fromEntries(PERMISSION_KEYS.map((key) => [key, fieldOf(permissions, key)])),
    plugins: isPlainObject(plugins) ? Object.keys(plugins) : [],
  });
}

/** The fields of a session line: the environment and every permission setting, per layer, in full. */
export function sessionFields(f: SessionFacts): Fields {
  const { settings, ...environment } = f;
  return {
    ...environment,
    permissions: Object.fromEntries(
      Object.entries(settings).map(([layer, read]) => [
        layer,
        "error" in read ? { error: read.error } : permissionsOf(read.value),
      ]),
    ),
  };
}
