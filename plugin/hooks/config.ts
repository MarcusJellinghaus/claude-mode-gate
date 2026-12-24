import { builtinProfiles } from "./builtin-profiles";
import { driveOf, isAbsolutePath, isUnder, joinPath, PROJECT_FILE_NAME } from "./paths";
import { BASH_METACHARACTERS, decide } from "./policy";
import type { BaseMode, Profile, Rule, RuleSet } from "./policy";

/** Rejection text for a rule other than Bash that carries an argument. */
export const ARG_ON_NON_BASH =
  "Only Bash rules may take an argument. Use the path guards (protected paths) for path-based protection.";
/** Rejection text for a `*` anywhere but at the end of a Bash rule's argument. */
export const STAR_POSITION =
  'Only a trailing " *" or ":*" is supported, a subset of Claude Code\'s rule syntax.';
/** Rejection text for a Bash rule's argument that is empty or has whitespace at its edges. */
export const ARG_WHITESPACE =
  'The argument must not be empty or have whitespace at its edges. Only a trailing " *" or ":*" is supported.';

type ParsedRule = { ok: true; rule: Rule } | { ok: false; message: string };

const EDGE_SPACE = /^\s|\s$/;
const LEADING_SPACE = /^\s/;
const NAME_CHARS = /^[A-Za-z0-9_-]+$/;
const MCP_PREFIX = "mcp__";

const fail = (message: string): ParsedRule => ({ ok: false, message });

// The server ends at the first "__", so it cannot start or end with "_"; the tool is the rest.
function isMcpServer(server: string): boolean {
  return NAME_CHARS.test(server) && !server.startsWith("_") && !server.endsWith("_");
}

function isToolName(name: string): boolean {
  if (name === "*") return true;
  if (!name.startsWith(MCP_PREFIX)) return NAME_CHARS.test(name);
  const rest = name.slice(MCP_PREFIX.length);
  const split = rest.indexOf("__");
  if (split === -1) return isMcpServer(rest);
  return isMcpServer(rest.slice(0, split)) && NAME_CHARS.test(rest.slice(split + 2));
}

function bashRule(kind: "exact" | "prefix", arg: string, raw: string): ParsedRule {
  if (arg.includes("*")) return fail(STAR_POSITION);
  return { ok: true, rule: { tool: "Bash", kind, arg, raw } };
}

function parseBashArg(arg: string, raw: string): ParsedRule {
  if (arg.endsWith(":*")) {
    const body = arg.slice(0, -2);
    if (body === "" || EDGE_SPACE.test(body)) return fail(ARG_WHITESPACE);
    return bashRule("prefix", `${body} `, raw);
  }
  if (arg.endsWith("*")) {
    const body = arg.slice(0, -1);
    if (LEADING_SPACE.test(body)) return fail(ARG_WHITESPACE);
    if (body !== "" && !body.endsWith(" ")) return fail(STAR_POSITION);
    return bashRule("prefix", body, raw);
  }
  if (arg === "" || EDGE_SPACE.test(arg)) return fail(ARG_WHITESPACE);
  return bashRule("exact", arg, raw);
}

/** Turns a permission string such as `Bash(git push:*)` into a rule, or says why it cannot. */
export function parseRule(raw: string): ParsedRule {
  if (EDGE_SPACE.test(raw)) return fail(`Rule "${raw}" has whitespace at its start or end.`);
  const open = raw.indexOf("(");
  const tool = open === -1 ? raw : raw.slice(0, open);
  if (open !== -1 && !raw.endsWith(")")) return fail(`Rule "${raw}" has no closing ")".`);
  if (!isToolName(tool)) return fail(`Rule "${raw}" does not name a valid tool.`);
  if (open === -1) return { ok: true, rule: { tool, kind: "whole", raw } };
  if (tool !== "Bash") return fail(ARG_ON_NON_BASH);
  return parseBashArg(raw.slice(open + 1, -1), raw);
}

type Severity = "error" | "warning";
type Source = "builtin" | "user" | "project" | "env";
/** A config error or warning, with the file it came from and the JSON path it points at. */
export interface Issue {
  severity: Severity;
  source: Source;
  path: string;
  message: string;
}
type IssueSink = (severity: Severity, path: string, message: string) => void;
type ListName = "allow" | "ask" | "deny";
type RuleLists = Pick<RuleSet, ListName>;

interface CheckedFile {
  issues: Issue[];
  base?: BaseMode;
  logDir?: string;
  machine?: string;
  baseline?: RuleSet;
  profiles: Record<string, Profile>;
  redirectHints?: Record<string, string>;
}

/** The keys a config file may have at its top; any other is an error. */
export const TOP_LEVEL_KEYS = [
  "$schema",
  "base",
  "logDir",
  "machine",
  "baseline",
  "profiles",
  "redirectHints",
] as const;
/** The keys the `baseline` object may have. */
export const BASELINE_KEYS = ["allow", "ask", "deny"] as const;
/** The keys a profile object may have. */
export const PROFILE_KEYS = ["description", "delegable", "allow", "ask", "deny"] as const;

const PROFILE_NAME = /^[a-z][a-z0-9-]*$/;
// `all` is the /gate-off keyword, `baseline` its own top-level key, the rest guard the prototype chain.
const RESERVED_NAMES: readonly string[] = ["all", "baseline", "constructor", "prototype"];
// Paths that are neither absolute nor relative to the working folder: `C:logs`, `\logs`, `~/logs`.
const AMBIGUOUS_PATHS = [/^[A-Za-z]:(?![\\/])/, /^\\(?!\\)/, /^~/];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether a profile name is lowercase letters, digits and hyphens, starts with a letter and is not reserved. */
export function isValidProfileName(name: string): boolean {
  return PROFILE_NAME.test(name) && !RESERVED_NAMES.includes(name);
}

/** The error text for a profile name that isValidProfileName rejects, shared with /gate-setup. */
export function profileNameMessage(name: string): string {
  return `Profile name "${name}" must be lowercase letters, digits and hyphens, start with a letter, and not be reserved.`;
}

/** The names of the profiles the mod ships, which a user profile of the same name replaces. */
export const BUILTIN_PROFILE_NAMES: readonly string[] = Object.keys(builtinProfiles);

function checkKeys(
  raw: Record<string, unknown>,
  prefix: string,
  keys: readonly string[],
  issue: IssueSink,
): boolean {
  const unknown = Object.keys(raw).filter((key) => !keys.includes(key));
  for (const key of unknown)
    issue("error", prefix === "" ? key : `${prefix}.${key}`, "unknown key");
  return unknown.length === 0;
}

// Copied by hand from the keys of BuiltinToolInputs in plugin/.claude-plugin/types/claude-code-tools/index.d.ts,
// written by Claude Code 2.1.326. config.ts may not import engine types, so the list is a copy.
const KNOWN_TOOLS: readonly string[] = [
  "Agent",
  "AppifactRepl",
  "Artifact",
  "ArtifactCheck",
  "ArtifactComments",
  "ArtifactData",
  "AskUserQuestion",
  "Bash",
  "ClaudeDesign",
  "CronCreate",
  "CronDelete",
  "CronList",
  "DesignSync",
  "Edit",
  "enable__mcp__claude-in-chrome",
  "enable__mcp__remote-devices__Claude_Browser",
  "enable__mcp__remote-devices__computer",
  "EndConversation",
  "EnterPlanMode",
  "EnterWorktree",
  "ExitPlanMode",
  "ExitWorktree",
  "FetchInboxMessage",
  "GetGoal",
  "GetTask",
  "Glob",
  "Grep",
  "ListAgents",
  "ListConnectors",
  "ListMcpResourcesTool",
  "ListPlugins",
  "ListSkills",
  "LSP",
  "memory_list",
  "memory_read",
  "memory_write",
  "Monitor",
  "NotebookEdit",
  "OfferChromeSetup",
  "PauseGoal",
  "Poll",
  "PowerShell",
  "Projects",
  "propose_skills",
  "PublishPlugin",
  "PushNotification",
  "Read",
  "ReadMcpResourceDirTool",
  "ReadMcpResourceTool",
  "ReadNotifications",
  "ReadWidgetContext",
  "RemoteTrigger",
  "ReportFindings",
  "request_computer",
  "ScheduleWakeup",
  "SearchMcpRegistry",
  "SearchPlugins",
  "SearchSkills",
  "SendFeedback",
  "SendFile",
  "SendMessage",
  "SendToProject",
  "SendToProjectContext",
  "SendUserFile",
  "SendUserMessage",
  "SetGoal",
  "ShareOnboardingGuide",
  "ShowOnboardingRolePicker",
  "Skill",
  "SuggestConnectors",
  "SuggestPluginInstall",
  "SuggestSkills",
  "TaskCreate",
  "TaskGet",
  "TaskList",
  "TaskStop",
  "TaskUpdate",
  "TodoWrite",
  "ToolSearch",
  "WaitForMcpServers",
  "WebFetch",
  "WebSearch",
  "Workflow",
  "WrapUp",
  "Write",
  "Yield",
];

const MAX_SUGGESTION_DISTANCE = 2;
/** Rejection text for an allow of every command or every tool, such as `Bash` or `*`. */
export const OVER_BROAD_ERROR =
  "Over-broad allow: the rule allows every command or every tool. Name what to allow.";
/** Warning text for an allow of a whole MCP server, which still loads. */
export const OVER_BROAD_WARNING =
  "Over-broad allow: the rule allows every tool of the MCP server. Name the tools to allow.";
/** Warning for an allow rule holding a Bash metacharacter: decide never matches such a rule. */
export const METACHARACTER_WARNING =
  "Allow rule contains a shell metacharacter; allow rules never match a command with one, so it has no effect.";

const hasMetacharacter = (rule: Rule): boolean =>
  rule.kind !== "whole" && BASH_METACHARACTERS.some((m) => rule.arg.includes(m));

/** Whether a tool names a whole MCP server: the server ends at the first "__" after the prefix, so a bare one has none. */
export function isBareMcpServer(tool: string): boolean {
  return tool.startsWith(MCP_PREFIX) && !tool.slice(MCP_PREFIX.length).includes("__");
}

function overBroadSeverity(rule: Rule): Severity | undefined {
  if (rule.kind === "whole" && (rule.tool === "*" || rule.tool === "Bash")) return "error";
  if (rule.kind === "prefix" && rule.arg === "") return "error";
  if (rule.kind === "whole" && isBareMcpServer(rule.tool)) return "warning";
  return undefined;
}

// Plain Levenshtein distance, one row at a time. Tool names are ASCII, so code points suffice.
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (const [i, charA] of Array.from(a).entries()) {
    const current = [i + 1];
    for (const [j, charB] of Array.from(b).entries()) {
      const substitution = (previous.at(j) ?? 0) + (charA === charB ? 0 : 1);
      const deletion = (previous.at(j + 1) ?? 0) + 1;
      const insertion = (current.at(j) ?? 0) + 1;
      current.push(Math.min(substitution, deletion, insertion));
    }
    previous = current;
  }
  return previous.at(b.length) ?? 0;
}

function unknownToolMessage(tool: string): string | undefined {
  if (tool === "*" || tool.startsWith(MCP_PREFIX) || KNOWN_TOOLS.includes(tool)) return undefined;
  if (tool === "Task") return "unknown tool `Task`; use `Agent`";
  const ranked = KNOWN_TOOLS.map((name) => ({ name, distance: editDistance(tool, name) }));
  const best = ranked.reduce((a, b) => (b.distance < a.distance ? b : a));
  if (best.distance <= MAX_SUGGESTION_DISTANCE)
    return `unknown tool \`${tool}\`; did you mean \`${best.name}\`?`;
  return `unknown tool \`${tool}\``;
}

function checkEntry(
  entry: unknown,
  path: string,
  list: ListName,
  issue: IssueSink,
): Rule | undefined {
  if (typeof entry !== "string") {
    issue("error", path, "expected a string");
    return undefined;
  }
  const parsed = parseRule(entry);
  if (!parsed.ok) {
    issue("error", path, parsed.message);
    return undefined;
  }
  const unknownTool = unknownToolMessage(parsed.rule.tool);
  if (unknownTool !== undefined) issue("warning", path, unknownTool);
  const severity = list === "allow" ? overBroadSeverity(parsed.rule) : undefined;
  if (severity !== undefined)
    issue(severity, path, severity === "error" ? OVER_BROAD_ERROR : OVER_BROAD_WARNING);
  if (list === "allow" && hasMetacharacter(parsed.rule))
    issue("warning", path, METACHARACTER_WARNING);
  return severity === "error" ? undefined : parsed.rule;
}

function checkList(
  raw: unknown,
  prefix: string,
  list: ListName,
  issue: IssueSink,
): Rule[] | undefined {
  const path = `${prefix}.${list}`;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issue("error", path, "expected an array of strings");
    return undefined;
  }
  const rules = raw.flatMap((entry: unknown, i) => {
    const rule = checkEntry(entry, `${path}[${String(i)}]`, list, issue);
    return rule ? [rule] : [];
  });
  return rules.length === raw.length ? rules : undefined;
}

// The one "same pattern" key: `Bash(git push:*)` and `Bash(git push *)` share it.
function patternKey(rule: Rule): string {
  return `${rule.tool}|${rule.kind}|${rule.kind === "whole" ? "" : rule.arg}`;
}

/** Whether two rules match the same calls, so `Bash(git push:*)` equals `Bash(git push *)`. */
export function samePattern(a: Rule, b: Rule): boolean {
  return patternKey(a) === patternKey(b);
}

/**
 * Whether deny or ask rule P blocks every call allow rule Q would allow. Bash arguments go
 * through decide itself, so the validator and the gate cannot disagree.
 */
export function covers(p: Rule, q: Rule): boolean {
  if (p.kind === "whole") {
    return (
      p.tool === "*" ||
      p.tool === q.tool ||
      (p.tool.startsWith(MCP_PREFIX) && q.tool.startsWith(`${p.tool}__`))
    );
  }
  if (q.kind === "whole") return false;
  const decision = decide({
    call: { toolName: "Bash", input: { command: q.arg } },
    sets: [{ name: "covers", allow: [], ask: [], deny: [p] }],
    guards: [],
    claude: { decision: "allow" },
    mode: "mod",
  });
  return decision.verdict === "deny";
}

const listEntries = (lists: RuleLists): [ListName, Rule[]][] => [
  ["allow", lists.allow],
  ["ask", lists.ask],
  ["deny", lists.deny],
];

function findCover(q: Rule, lists: RuleLists): string | undefined {
  const blocking = [
    ["ask", lists.ask],
    ["deny", lists.deny],
  ] as const;
  for (const [list, rules] of blocking) {
    const j = rules.findIndex((p) => covers(p, q));
    if (j !== -1) return `${list}[${String(j)}]`;
  }
  return undefined;
}

// A pattern in two lists is an error; an allow it concerns gets no covered warning on top.
// Returns false on that error, so the set is left out like any other invalid one.
function checkSetFindings(lists: RuleLists, prefix: string, issue: IssueSink): boolean {
  const first = new Map<string, { list: ListName; at: string }>();
  const inTwoLists = new Set<string>();
  for (const [list, rules] of listEntries(lists)) {
    for (const [i, rule] of rules.entries()) {
      const key = patternKey(rule);
      const at = `${list}[${String(i)}]`;
      const seen = first.get(key);
      if (seen === undefined) {
        first.set(key, { list, at });
        continue;
      }
      const sameList = seen.list === list;
      if (!sameList) inTwoLists.add(key);
      issue(sameList ? "warning" : "error", `${prefix}.${at}`, `duplicate of ${seen.at}`);
    }
  }
  for (const [i, rule] of lists.allow.entries()) {
    if (inTwoLists.has(patternKey(rule))) continue;
    const cover = findCover(rule, lists);
    if (cover !== undefined)
      issue("warning", `${prefix}.allow[${String(i)}]`, `covered by ${cover}`);
  }
  return inTwoLists.size === 0;
}

function checkRuleLists(
  raw: unknown,
  prefix: string,
  keys: readonly string[],
  issue: IssueSink,
): RuleLists | undefined {
  if (!isPlainObject(raw)) {
    issue("error", prefix, "expected an object");
    return undefined;
  }
  const keysOk = checkKeys(raw, prefix, keys, issue);
  const { allow: rawAllow, ask: rawAsk, deny: rawDeny } = raw;
  const allow = checkList(rawAllow, prefix, "allow", issue);
  const ask = checkList(rawAsk, prefix, "ask", issue);
  const deny = checkList(rawDeny, prefix, "deny", issue);
  if (!allow || !ask || !deny) return undefined;
  const lists = { allow, ask, deny };
  const setOk = checkSetFindings(lists, prefix, issue);
  return keysOk && setOk ? lists : undefined;
}

function checkBase(raw: unknown, issue: IssueSink): BaseMode | undefined {
  if (raw === "native" || raw === "mod") return raw;
  issue("error", "base", 'expected "native" or "mod"');
  return undefined;
}

const NATIVE_BASELINE =
  "a native config has no baseline: always-on rules come from a profile started with MODE_GATE_PROFILES";

function checkLogDir(raw: unknown, issue: IssueSink): string | undefined {
  if (typeof raw !== "string" || raw === "") {
    issue("error", "logDir", "expected a non-empty string");
    return undefined;
  }
  if (AMBIGUOUS_PATHS.some((pattern) => pattern.test(raw))) {
    issue("error", "logDir", "expected an absolute path or a path relative to the working folder");
    return undefined;
  }
  return raw;
}

function checkMachine(raw: unknown, issue: IssueSink): string | undefined {
  if (typeof raw === "string" && raw !== "") return raw;
  issue("error", "machine", "expected a non-empty string");
  return undefined;
}

function checkProfile(raw: unknown, name: string, issue: IssueSink): Profile | undefined {
  const prefix = `profiles.${name}`;
  if (!isValidProfileName(name)) {
    issue("error", prefix, profileNameMessage(name));
    return undefined;
  }
  const lists = checkRuleLists(raw, prefix, PROFILE_KEYS, issue);
  if (!isPlainObject(raw)) return undefined;
  const { description, delegable = true } = raw;
  const descriptionOk = typeof description === "string" && description !== "";
  if (!descriptionOk) issue("error", `${prefix}.description`, "expected a non-empty string");
  const delegableOk = typeof delegable === "boolean";
  if (!delegableOk) issue("error", `${prefix}.delegable`, "expected a boolean");
  if (!lists || !descriptionOk || !delegableOk) return undefined;
  return { name, description, delegable, ...lists };
}

function checkProfiles(raw: unknown, issue: IssueSink): Record<string, Profile> {
  if (!isPlainObject(raw)) {
    issue("error", "profiles", "expected an object");
    return {};
  }
  // Names are checked before the insert, and fromEntries defines own keys, so no input reaches the prototype.
  const entries = Object.entries(raw).flatMap(([name, value]) => {
    const profile = checkProfile(value, name, issue);
    return profile ? [[name, profile] as const] : [];
  });
  return Object.fromEntries(entries);
}

// Every problem is a warning: a bad hint only loses its text, it never weakens a decision.
// fromEntries defines own keys, so `__proto__` stays an ordinary key.
function checkRedirectHints(raw: unknown, issue: IssueSink): Record<string, string> | undefined {
  if (!isPlainObject(raw)) {
    issue("warning", "redirectHints", "expected an object of command → hint");
    return undefined;
  }
  const kept = Object.entries(raw).filter((entry): entry is [string, string] => {
    const [key, value] = entry;
    const path = `redirectHints[${JSON.stringify(key)}]`;
    if (key === "" || EDGE_SPACE.test(key)) {
      issue("warning", path, "key must not be empty or have whitespace at its edges");
      return false;
    }
    if (typeof value !== "string" || value === "") {
      issue("warning", path, "expected a non-empty string");
      return false;
    }
    return true;
  });
  return Object.fromEntries(kept);
}

function checkFile(input: unknown, source: Source): CheckedFile {
  const issues: Issue[] = [];
  const issue: IssueSink = (severity, path, message) => {
    issues.push({ severity, source, path, message });
  };
  if (!isPlainObject(input)) {
    issue("error", "", "expected a JSON object");
    return { issues, profiles: {} };
  }
  checkKeys(input, "", TOP_LEVEL_KEYS, issue);
  const { base, logDir, machine, baseline, profiles, redirectHints } = input;
  const result: CheckedFile = { issues, profiles: {} };
  if (base !== undefined) {
    const checked = checkBase(base, issue);
    if (checked !== undefined) result.base = checked;
  }
  if (result.base === "native" && baseline !== undefined)
    issue("error", "baseline", NATIVE_BASELINE);
  if (logDir !== undefined) {
    const checked = checkLogDir(logDir, issue);
    if (checked !== undefined) result.logDir = checked;
  }
  if (machine !== undefined) {
    const checked = checkMachine(machine, issue);
    if (checked !== undefined) result.machine = checked;
  }
  if (baseline !== undefined) {
    const lists = checkRuleLists(baseline, "baseline", BASELINE_KEYS, issue);
    if (lists) result.baseline = { name: "baseline", ...lists };
  }
  if (profiles !== undefined) result.profiles = checkProfiles(profiles, issue);
  if (redirectHints !== undefined) {
    const hints = checkRedirectHints(redirectHints, issue);
    if (hints !== undefined) result.redirectHints = hints;
  }
  return result;
}

/** Lists every error and warning in one parsed config file, without loading it. */
export function validateConfig(input: unknown, source: Source): Issue[] {
  return checkFile(input, source).issues;
}

interface ModeGateEnv {
  MODE_GATE_PROFILES?: string | undefined;
  MODE_GATE_CONFIG?: string | undefined;
  XDG_CONFIG_HOME?: string | undefined;
  HOME?: string | undefined;
  USERPROFILE?: string | undefined;
  MODE_GATE_MACHINE?: string | undefined;
  COMPUTERNAME?: string | undefined;
  HOSTNAME?: string | undefined;
}
type EnvName = keyof ModeGateEnv;
const ENV_NAMES: readonly EnvName[] = [
  "MODE_GATE_PROFILES",
  "MODE_GATE_CONFIG",
  "XDG_CONFIG_HOME",
  "HOME",
  "USERPROFILE",
  "MODE_GATE_MACHINE",
  "COMPUTERNAME",
  "HOSTNAME",
];

/**
 * Drops the variables a repo's settings set, with a warning each. Reads only the eight names, so
 * nothing else in the process environment reaches the config.
 */
export function trustedEnv(
  env: ModeGateEnv,
  untrusted: readonly EnvName[],
): { env: ModeGateEnv; warnings: Issue[] } {
  const trusted: ModeGateEnv = {};
  const warnings: Issue[] = [];
  for (const name of ENV_NAMES) {
    if (untrusted.includes(name)) {
      warnings.push({
        severity: "warning",
        source: "env",
        path: `env.${name}`,
        message: `${name} is set by the repo's settings and is ignored.`,
      });
      continue;
    }
    // eslint-disable-next-line security/detect-object-injection -- name is one of the fixed ENV_NAMES
    const value = env[name];
    // eslint-disable-next-line security/detect-object-injection -- name is one of the fixed ENV_NAMES
    if (value !== undefined && value !== "") trusted[name] = value;
  }
  return { env: trusted, warnings };
}

const isAbsoluteDir = (dir: string | undefined): dir is string =>
  dir !== undefined && isAbsolutePath(dir);
const configIn = (dir: string): string => joinPath(joinPath(dir, "mode-gate"), "config.json");

/**
 * The home folder the loader uses: the first absolute HOME or USERPROFILE of the trusted env, so
 * the guards make the same choice.
 */
export function homeDirOf(env: ModeGateEnv): string | undefined {
  return [env.HOME, env.USERPROFILE].find(isAbsoluteDir);
}

/** Finds the user config file: MODE_GATE_CONFIG, else XDG_CONFIG_HOME, else the home folder. */
export function resolveConfigPath(env: ModeGateEnv): { path: string } | { issue: Issue } {
  const { MODE_GATE_CONFIG: explicit, XDG_CONFIG_HOME: xdg } = env;
  if (explicit !== undefined && explicit !== "") {
    if (isAbsolutePath(explicit)) return { path: explicit };
    return {
      issue: {
        severity: "error",
        source: "env",
        path: "env.MODE_GATE_CONFIG",
        message: "MODE_GATE_CONFIG must be an absolute path.",
      },
    };
  }
  if (isAbsoluteDir(xdg)) return { path: configIn(xdg) };
  const homeDir = homeDirOf(env);
  if (homeDir !== undefined) return { path: configIn(joinPath(homeDir, ".config")) };
  return {
    issue: {
      severity: "error",
      source: "user",
      path: "",
      message: "no home folder: set HOME or USERPROFILE",
    },
  };
}

/**
 * Reads the comma-separated MODE_GATE_PROFILES names to switch on at start. Takes the env filtered
 * by trustedEnv, so a repo-set MODE_GATE_PROFILES arrives as unset.
 */
export function parseStartProfiles(env: ModeGateEnv): { names: string[]; warnings: Issue[] } {
  const value = env.MODE_GATE_PROFILES;
  if (value === undefined) return { names: [], warnings: [] };
  const entries = new Set(
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ""),
  );
  const names: string[] = [];
  const warnings: Issue[] = [];
  for (const entry of entries) {
    if (isValidProfileName(entry)) {
      names.push(entry);
      continue;
    }
    warnings.push({
      severity: "warning",
      source: "env",
      path: "env.MODE_GATE_PROFILES",
      message: `invalid profile name \`${entry}\``,
    });
  }
  return { names, warnings };
}

interface RawRuleLists {
  allow?: string[];
  ask?: string[];
  deny?: string[];
}
interface RawProfile extends RawRuleLists {
  description: string;
  delegable?: boolean;
}

/** The I/O and environment loadConfig works on, injected so the loader stays testable. */
export interface LoadDeps {
  // undefined means the file is missing; a rejection means it could not be read.
  readFile: (path: string) => Promise<string | undefined>;
  env: ModeGateEnv;
  untrustedEnv: readonly EnvName[];
  cwd: string;
  builtins?: Record<string, RawProfile>;
}

/**
 * A loaded or failed config; `setUp` says whether a user file exists, `base` which mode it asks
 * for. Plain JSON throughout: the result is stored in `$.state`.
 */
export type LoadResult =
  | {
      ok: true;
      setUp: boolean;
      base: BaseMode;
      config: {
        baseline: RuleSet;
        profiles: Record<string, Profile>;
        proposals: Record<string, Profile>;
        redirectHints: Record<string, string>;
      };
      configPath?: string;
      logDir: string;
      machine?: string;
      startProfiles: string[];
      warnings: Issue[];
    }
  | {
      ok: false;
      errors: Issue[];
      baseline: RuleSet;
      configPath?: string;
      logDir: string;
      startProfiles: [];
      warnings: Issue[];
    };

interface ResultParts {
  issues: Issue[];
  setUp: boolean;
  base: BaseMode;
  baseline: RuleSet;
  profiles: Record<string, Profile>;
  proposals: Record<string, Profile>;
  redirectHints: Record<string, string>;
  configPath: string | undefined;
  userLogDir: string | undefined;
  machine: string | undefined;
  homeDir: string | undefined;
  cwd: string;
  startNames: string[];
}

const BOM = String.fromCodePoint(0xfeff);

const emptyBaseline = (): RuleSet => ({ name: "baseline", allow: [], ask: [], deny: [] });

async function readJson(
  readFile: LoadDeps["readFile"],
  path: string,
  source: Source,
): Promise<{ value?: unknown; issues: Issue[] }> {
  const fail = (message: string) => ({
    issues: [{ severity: "error" as const, source, path: "", message }],
  });
  let text: string | undefined;
  try {
    text = await readFile(path);
  } catch {
    return fail(`cannot read ${path}`);
  }
  if (text === undefined) return { issues: [] };
  try {
    const value: unknown = JSON.parse(text.startsWith(BOM) ? text.slice(BOM.length) : text);
    return { value, issues: [] };
  } catch {
    return fail(`${path} is not valid JSON`);
  }
}

const unknownProfile = (name: string): Issue => ({
  severity: "warning",
  source: "env",
  path: "env.MODE_GATE_PROFILES",
  message: `unknown profile \`${name}\``,
});

const resolveLogDir = (cwd: string, logDir: string): string =>
  isAbsolutePath(logDir) ? logDir : joinPath(cwd, logDir);

// Without a home folder there is no default: "" tells the writer not to log.
const defaultLogDir = (homeDir: string | undefined): string =>
  homeDir === undefined
    ? ""
    : joinPath(joinPath(joinPath(homeDir, ".claude"), "mode-gate"), "logs");

// The log folder is protected as a whole, so one holding the project or the home folder would lock them.
const tooBroadLogDir: Issue = {
  severity: "warning",
  source: "user",
  path: "logDir",
  message:
    "ignored: the folder contains the project or the home folder; the default folder is used",
};

function isTooBroad(logDir: string, cwd: string, homeDir: string | undefined): boolean {
  const dir = resolveLogDir(cwd, logDir);
  const drive = driveOf(cwd);
  return [cwd, homeDir].some((p) => p !== undefined && isUnder(p, dir, drive));
}

const isError = (i: Issue): boolean => i.severity === "error";

const missingExplicit: Issue = {
  severity: "error",
  source: "env",
  path: "env.MODE_GATE_CONFIG",
  message: "MODE_GATE_CONFIG names a missing file: create the file or unset MODE_GATE_CONFIG.",
};

const nameClash = (name: string): Issue => ({
  severity: "warning",
  source: "project",
  path: `profiles.${name}`,
  message: "ignored: a user or built-in profile has this name",
});

// Native mode can switch repo profiles on, so a repo profile shadowed by a stored one is
// worth a warning; in mod mode proposals are never switched on.
function nameClashes(parts: ResultParts): Issue[] {
  if (parts.base !== "native") return [];
  const clashing = Object.keys(parts.proposals).filter((n) => Object.hasOwn(parts.profiles, n));
  return clashing.map(nameClash);
}

// The one place that shapes a result, so every failure gets the same fail-closed form.
function buildResult(parts: ResultParts): LoadResult {
  const { issues, setUp, base, baseline, profiles, proposals, redirectHints } = parts;
  const { configPath, userLogDir, machine, homeDir, cwd, startNames } = parts;
  const errors = issues.filter(isError);
  const warnings = issues.filter((i) => i.severity === "warning");
  const path = configPath === undefined ? {} : { configPath };
  const logDir = userLogDir === undefined ? defaultLogDir(homeDir) : resolveLogDir(cwd, userLogDir);
  if (errors.length === 0) {
    const startProfiles = startNames.filter((name) => Object.hasOwn(profiles, name));
    const unknown = startNames.filter((name) => !Object.hasOwn(profiles, name));
    return {
      ok: true,
      setUp,
      base,
      config: { baseline, profiles, proposals, redirectHints },
      ...path,
      logDir,
      ...(machine === undefined ? {} : { machine }),
      startProfiles,
      warnings: [...warnings, ...nameClashes(parts), ...unknown.map(unknownProfile)],
    };
  }
  return {
    ok: false,
    errors,
    baseline: emptyBaseline(),
    ...path,
    logDir,
    startProfiles: [],
    warnings,
  };
}

// Settings a cloned repo must not change: the mode, where the log goes and under which machine
// name, what the baseline allows and the hints the user is shown.
const PROJECT_IGNORED_KEYS: readonly string[] = [
  "base",
  "logDir",
  "machine",
  "baseline",
  "redirectHints",
];

const toWarning = (i: Issue): Issue => ({ ...i, severity: "warning" });

const ignoredKey = (key: string): Issue => ({
  severity: "warning",
  source: "project",
  path: key,
  message: "ignored in a project file",
});

function stripIgnoredKeys(value: unknown): { input: unknown; ignored: Issue[] } {
  if (!isPlainObject(value)) return { input: value, ignored: [] };
  const ignored = PROJECT_IGNORED_KEYS.filter((key) => Object.hasOwn(value, key)).map(ignoredKey);
  const kept = Object.entries(value).filter(([key]) => !PROJECT_IGNORED_KEYS.includes(key));
  return { input: Object.fromEntries(kept), ignored };
}

// A project file only proposes profiles, so none of its issues can fail the load.
async function loadProposals(
  readFile: LoadDeps["readFile"],
  cwd: string,
): Promise<{ proposals: Record<string, Profile>; warnings: Issue[] }> {
  const read = await readJson(readFile, joinPath(cwd, PROJECT_FILE_NAME), "project");
  if (read.value === undefined) return { proposals: {}, warnings: read.issues.map(toWarning) };
  const { input, ignored } = stripIgnoredKeys(read.value);
  const checked = checkFile(input, "project");
  return {
    proposals: checked.profiles,
    warnings: [...ignored, ...read.issues, ...checked.issues].map(toWarning),
  };
}

interface Layer {
  set: RuleSet;
  source: Source;
  prefix: string;
}

// Same-layer repeats are left to checkSetFindings, and only equal list types are compared.
function crossLayerFindings(layers: readonly Layer[]): Issue[] {
  const first = new Map<string, { layer: number; path: string }>();
  const warnings: Issue[] = [];
  for (const [n, { set, source, prefix }] of layers.entries()) {
    for (const [list, rules] of listEntries(set)) {
      for (const [i, rule] of rules.entries()) {
        const key = `${list}|${patternKey(rule)}`;
        const path = `${prefix}.${list}[${String(i)}]`;
        const seen = first.get(key);
        if (seen === undefined) first.set(key, { layer: n, path });
        else if (seen.layer !== n)
          warnings.push({
            severity: "warning",
            source,
            path,
            message: `same pattern as ${seen.path}`,
          });
      }
    }
  }
  return warnings;
}

// The baseline in effect, the built-ins no user profile replaces, then the user profiles.
function buildLayers(
  baseline: RuleSet,
  builtins: Record<string, Profile>,
  userProfiles: Record<string, Profile>,
): Layer[] {
  const profileLayer =
    (source: Source) =>
    (set: Profile): Layer => ({ set, source, prefix: `profiles.${set.name}` });
  const kept = Object.values(builtins).filter((p) => !Object.hasOwn(userProfiles, p.name));
  return [
    { set: baseline, source: "user", prefix: "baseline" },
    ...kept.map(profileLayer("builtin")),
    ...Object.values(userProfiles).map(profileLayer("user")),
  ];
}

/** Builds the session's rules from the built-ins, the user file, project proposals and the env. */
export async function loadConfig(deps: LoadDeps): Promise<LoadResult> {
  const { readFile, cwd, builtins = builtinProfiles } = deps;
  const { env, warnings } = trustedEnv(deps.env, deps.untrustedEnv);
  const homeDir = homeDirOf(env);
  const shipped = checkFile({ profiles: builtins }, "builtin");
  const issues = [...warnings, ...shipped.issues];
  const resolved = resolveConfigPath(env);
  const configPath = "path" in resolved ? resolved.path : undefined;
  if ("issue" in resolved) issues.push(resolved.issue);
  let noFile = false;
  let base: BaseMode = "mod";
  let baseline = emptyBaseline();
  let userProfiles: Record<string, Profile> = {};
  let userLogDir: string | undefined;
  let machine: string | undefined;
  let redirectHints: Record<string, string> = {};
  if (configPath !== undefined) {
    const read = await readJson(readFile, configPath, "user");
    issues.push(...read.issues);
    const missing = read.value === undefined && read.issues.length === 0;
    // No file at the default path runs native; an earlier error still fails the load.
    if (missing && env.MODE_GATE_CONFIG !== undefined) issues.push(missingExplicit);
    else if (missing) {
      noFile = true;
      base = "native";
    }
    if (read.value !== undefined) {
      const user = checkFile(read.value, "user");
      issues.push(...user.issues);
      base = user.base ?? "mod";
      baseline = user.baseline ?? emptyBaseline();
      userProfiles = user.profiles;
      // An invalid user file is not trusted with the log folder, the machine name or the hints either.
      if (!user.issues.some(isError)) {
        machine = user.machine;
        if (user.logDir !== undefined && isTooBroad(user.logDir, cwd, homeDir))
          issues.push(tooBroadLogDir);
        else userLogDir = user.logDir;
        redirectHints = user.redirectHints ?? {};
      }
    }
  }
  issues.push(...crossLayerFindings(buildLayers(baseline, shipped.profiles, userProfiles)));
  const project = await loadProposals(readFile, cwd);
  issues.push(...project.warnings);
  const start = parseStartProfiles(env);
  issues.push(...start.warnings);
  return buildResult({
    issues,
    setUp: !noFile,
    base,
    baseline,
    profiles: { ...shipped.profiles, ...userProfiles },
    proposals: project.proposals,
    redirectHints,
    configPath,
    userLogDir,
    machine,
    homeDir,
    cwd,
    startNames: start.names,
  });
}
