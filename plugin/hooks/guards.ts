import { candidatesOf, isRooted, joinPath, normalisePath, PROJECT_FILE_NAME } from "./paths";
import type { NormalPath, Resolved, Unverifiable } from "./paths";
import type { BaseMode, Call, Decision, GuardResult } from "./policy";

/** File name of the mod's decision log inside `logDir`; #9 writes it, the guard denies it. */
export const LOG_FILE_NAME = "mode-gate.log.jsonl";

/** The folders and files the entries hang off, each spelled form first, then its walked realPath. */
export interface GuardContext {
  /** `[0]` is `$.session.root()`. */
  projectDirs: readonly string[];
  /** Where `$.session.root()` lands; a path landing under it is inside the project too. */
  rootRealPath?: string | undefined;
  /** Empty: no home folder. */
  homeDirs: readonly string[];
  /** Empty when the mod has no config path. */
  configFiles: readonly string[];
  logFiles: readonly string[];
}

/** One path field and where its candidates resolved to. */
export interface PathTarget {
  path: string;
  resolved: readonly Resolved[];
}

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

type Base = "project" | "home" | "config" | "log";

/** A protected location: `at` segments under a base, the whole tree below it, or a name inside it. */
interface Entry {
  base: Base;
  at: readonly string[];
  tree?: true;
  name?: RegExp;
  result: GuardResult;
}

const protect = (label: string, reason: string): GuardResult => ({
  kind: "deny",
  message: `${label} is protected: ${reason}`,
});
const approve = (label: string, reason: string): GuardResult => ({
  kind: "ask",
  message: `${label} needs approval: ${reason}`,
});
const segmentsOf = (p: string): string[] => p.toLowerCase().split("/");

const SHELL_PROFILES = [
  ".bashrc",
  ".bash_profile",
  ".profile",
  ".zshrc",
  ".zprofile",
  ".zshenv",
  ".config/fish/config.fish",
];
const TOOL_CONFIGS = [
  "eslint.config.js",
  "vitest.config.ts",
  ".dependency-cruiser.cjs",
  "knip.json",
  "tsconfig.json",
  ".markdownlint-cli2.jsonc",
  ".prettierrc.json",
  ".oxlintrc.json",
  "audit-allowlist.json",
];
const MCP_LAUNCH = "it can launch programs";
const CLAUDE_SETTINGS = protect(".claude/settings*.json", "Claude Code settings can run hooks");
const PROJECT_FILE_ASK = approve(PROJECT_FILE_NAME, "it holds the repo's mode-gate profiles");

const ENTRIES: readonly Entry[] = [
  // The top `.claude` of the project and home folder: fixed locations, so containment reaches them.
  ...(["project", "home"] as const).map((base): Entry => ({
    base,
    at: [".claude"],
    name: /^settings.*\.json$/,
    result: CLAUDE_SETTINGS,
  })),
  {
    base: "home",
    at: segmentsOf(".claude/plugins"),
    tree: true,
    result: protect("~/.claude/plugins/**", "installed plugins run as code"),
  },
  ...SHELL_PROFILES.map((p): Entry => ({
    base: "home",
    at: segmentsOf(p),
    result: protect(`~/${p}`, "the shell runs it at start"),
  })),
  ...["documents/powershell", "documents/windowspowershell"].map((p): Entry => ({
    base: "home",
    at: segmentsOf(p),
    name: /profile.*\.ps1$/,
    result: protect("~/Documents/…/*profile*.ps1", "PowerShell runs it at start"),
  })),
  { base: "config", at: [], result: protect("the mod's config file", "it holds the mod's rules") },
  {
    base: "log",
    at: [],
    result: protect("the mod's log file", "it records the mod's decisions"),
  },
  {
    base: "project",
    at: ["package.json"],
    result: approve("package.json", "npm runs its scripts"),
  },
  {
    base: "project",
    at: ["scripts"],
    tree: true,
    result: approve("scripts/**", "the allowed npm scripts run it"),
  },
  ...TOOL_CONFIGS.map((name): Entry => ({
    base: "project",
    at: segmentsOf(name),
    result: approve(name, "the allowed npm scripts load it"),
  })),
  { base: "project", at: [PROJECT_FILE_NAME], result: PROJECT_FILE_ASK },
  { base: "project", at: [".mcp.json"], result: approve(".mcp.json", MCP_LAUNCH) },
  {
    base: "project",
    at: [],
    name: /^\.mcp\..*\.json$/,
    result: approve(".mcp.*.json", MCP_LAUNCH),
  },
  {
    base: "project",
    at: segmentsOf(".github/workflows"),
    tree: true,
    result: approve(".github/workflows/**", "CI runs it"),
  },
  {
    base: "project",
    at: [".git"],
    tree: true,
    result: approve(".git/**", "git runs hooks from it"),
  },
  { base: "home", at: [".claude.json"], result: approve("~/.claude.json", MCP_LAUNCH) },
];

const CLAUDE_DIR = approve(".claude/", "Claude Code loads skills, agents and instructions from it");
const NPMRC = approve(".npmrc", "npm reads its settings from it");
const CLAUDE_SETTINGS_TAIL = /^\.claude\/settings[^/]*\.json$/;

const isNormal = (p: NormalPath | Unverifiable): p is NormalPath => !("unverifiable" in p);

const startsWith = (segments: readonly string[], prefix: readonly string[]): boolean =>
  prefix.length <= segments.length && prefix.every((seg, i) => segments.at(i) === seg);

function entryHits({ at, tree, name }: Entry, rel: readonly string[]): boolean {
  if (!startsWith(rel, at)) return false;
  const rest = rel.slice(at.length);
  if (name !== undefined) return rest.length === 1 && rest.every((seg) => name.test(seg));
  return tree === true || rest.length === 0;
}

// Any `.claude` folder at any depth: settings directly inside it run hooks, the rest is loaded.
function claudeHit(rel: readonly string[]): GuardResult | undefined {
  if (CLAUDE_SETTINGS_TAIL.test(rel.slice(-2).join("/"))) return CLAUDE_SETTINGS;
  return rel.includes(".claude") ? CLAUDE_DIR : undefined;
}

function hitsUnder(base: Base, rel: readonly string[]): GuardResult[] {
  const hits = ENTRIES.filter((e) => e.base === base && entryHits(e, rel)).map((e) => e.result);
  const claude = base === "project" || base === "home" ? claudeHit(rel) : undefined;
  return claude === undefined ? hits : [...hits, claude];
}

interface BaseDir {
  base: Base;
  dir: NormalPath;
}

function baseDirsOf(ctx: GuardContext, drive: string | undefined): BaseDir[] {
  const groups: [Base, readonly string[]][] = [
    ["project", ctx.projectDirs],
    ["home", ctx.homeDirs],
    ["config", ctx.configFiles],
    ["log", ctx.logFiles],
  ];
  return groups.flatMap(([base, paths]) =>
    paths
      .map((p) => normalisePath(p, drive))
      .filter(isNormal)
      .map((dir) => ({ base, dir })),
  );
}

// A drive-less path like `\x` takes the project's drive.
function driveOf(projectDir: string | undefined): string | undefined {
  if (projectDir === undefined) return undefined;
  const p = normalisePath(projectDir, undefined);
  return isNormal(p) && /^[a-z]:$/.test(p.root) ? p.root : undefined;
}

// A folder that holds an entry's fixed location hits that entry; any-depth rules are not reached.
function containedHits(form: NormalPath, { base, dir }: BaseDir): GuardResult[] {
  return ENTRIES.filter(
    (e) => e.base === base && startsWith([...dir.segments, ...e.at], form.segments),
  ).map((e) => e.result);
}

function hitsOf(form: NormalPath, bases: readonly BaseDir[]): GuardResult[] {
  const sameRoot = bases.filter(({ dir }) => form.root === dir.root);
  const hits = sameRoot
    .filter(({ dir }) => startsWith(form.segments, dir.segments))
    .flatMap(({ base, dir }) => hitsUnder(base, form.segments.slice(dir.segments.length)));
  const contained = sameRoot.flatMap((b) => containedHits(form, b));
  const all = [...hits, ...contained];
  return form.segments.at(-1) === ".npmrc" ? [...all, NPMRC] : all;
}

// deny = 3, cannot verify = 2, ordinary ask = 1.
interface Ranked {
  rank: number;
  hit: PathHit;
}

const ranked = (result: GuardResult, path: string): Ranked => ({
  rank: result.kind === "deny" ? 3 : 1,
  hit: { result, path },
});

const cannotVerify = (path: string, reason: string): Ranked => ({
  rank: 2,
  hit: { result: { kind: "ask", message: `cannot verify ${path}: ${reason}` }, path },
});

const NO_HOME = "no home folder to check a path outside the project";
const SHORT_NAME = "a short 8.3 name it cannot resolve";

const isInside = (form: NormalPath, dir: NormalPath): boolean =>
  form.root === dir.root && startsWith(form.segments, dir.segments);

function isUnder(path: string, dir: string, drive: string | undefined): boolean {
  const dirForm = normalisePath(dir, drive);
  const form = normalisePath(path, drive);
  return isNormal(dirForm) && isNormal(form) && isInside(form, dirForm);
}

// Only the root counts, spelled or where it lands: other project folders must not make a path
// escape. A symlink inside the project can land outside it, where no home entry can be checked.
function reachesOutside(
  path: string,
  resolved: readonly Resolved[],
  ctx: GuardContext,
  drive: string | undefined,
): boolean {
  const [root] = ctx.projectDirs;
  if (root === undefined) return true;
  const roots = ctx.rootRealPath === undefined ? [root] : [root, ctx.rootRealPath];
  const outside = (p: string): boolean => !roots.some((dir) => isUnder(p, dir, drive));
  if (outside(isRooted(path) ? path : joinPath(root, path))) return true;
  return resolved.some((r) => "realPath" in r && outside(r.realPath));
}

interface Scope {
  ctx: GuardContext;
  home: string | undefined;
  drive: string | undefined;
  bases: readonly BaseDir[];
  mode: BaseMode;
}

// Native mode leaves risky files to Claude Code; only denies and the repo's profile file remain.
// Filtered before ranking, so a risky ask cannot win a tie against the `.mode-gate.json` ask.
const keptIn = (mode: BaseMode, result: GuardResult): boolean =>
  mode === "mod" || result.kind === "deny" || result === PROJECT_FILE_ASK;

function rankTarget({ path, resolved }: PathTarget, scope: Scope): Ranked[] {
  const { ctx, home, drive, bases, mode } = scope;
  const hasReal = resolved.some((r) => "realPath" in r);
  const spelled = candidatesOf(path, ctx.projectDirs, home);
  const forms = [
    ...("unverifiable" in spelled ? [spelled] : spelled.map((c) => normalisePath(c, drive))),
    ...resolved.map((r) => ("realPath" in r ? normalisePath(r.realPath, drive) : r)),
  ];
  const results = forms.flatMap((form): Ranked[] => {
    if (!isNormal(form)) return [cannotVerify(path, form.unverifiable)];
    const hits = hitsOf(form, bases)
      .filter((result) => keptIn(mode, result))
      .map((result) => ranked(result, path));
    return form.shortName && !hasReal ? [...hits, cannotVerify(path, SHORT_NAME)] : hits;
  });
  if (home === undefined && reachesOutside(path, resolved, ctx, drive)) {
    results.push(cannotVerify(path, NO_HOME));
  }
  return results;
}

// A home that is missing or not rooted cannot anchor `~` or the home entries.
function usableHome(homeDir: string | undefined): string | undefined {
  return homeDir !== undefined && isRooted(homeDir.trim()) ? homeDir : undefined;
}

/** Checks the path fields of one covered call; returns the strongest hit over all fields, or nothing. */
export function checkPaths(input: {
  targets: readonly PathTarget[];
  /** The ordinary asks for fields that are missing or not strings. */
  asks: readonly PathHit[];
  ctx: GuardContext;
  mode: BaseMode;
}): PathHit | undefined {
  const { ctx, mode } = input;
  const drive = driveOf(ctx.projectDirs[0]);
  const scope: Scope = {
    ctx,
    home: usableHome(ctx.homeDirs[0]),
    drive,
    bases: baseDirsOf(ctx, drive),
    mode,
  };
  const all = [
    ...input.targets.flatMap((target) => rankTarget(target, scope)),
    ...input.asks.map((hit): Ranked => ({ rank: 1, hit })),
  ];
  const best = all.reduce<Ranked | undefined>(
    (b, r) => (b === undefined || r.rank > b.rank ? r : b),
    undefined,
  );
  if (best === undefined) return undefined;
  // In native mode, a path the guard cannot read is refused outright.
  if (best.rank === 2 && mode === "native") {
    return { ...best.hit, result: { ...best.hit.result, kind: "deny" } };
  }
  return best.hit;
}

/** The toast text when the path guard caused a deny, else undefined; never for rule denies or uncovered tools. */
export function toastFor(
  hit: PathHit | undefined,
  guards: readonly GuardResult[],
  d: Decision,
  tool: unknown,
): string | undefined {
  if (hit === undefined || d.source !== "guard" || d.verdict !== "deny") return undefined;
  // With an ask hit, another guard's deny (#8) caused the deny, not the path guard.
  if (hit.result.kind === "ask" && guards.some((g) => g !== hit.result && g.kind === "deny")) {
    return undefined;
  }
  return `mode-gate denied ${String(tool)} on ${hit.path}: ${hit.result.message}`;
}

const WHY = "Bash runs only the commands an allow rule holds";
const WHY_NATIVE = "an active profile's ask rule holds this Bash command";
const FALLBACK = "use a typed tool instead of Bash";
const READ_HINT = "use Read to read files";
const GREP_HINT = "use Grep to search file contents";
const GLOB_HINT = "use Glob to find files";
const GIT_HINT = "use a read-only git tool if one is available";
const DEFAULT_HINTS: readonly (readonly [string, string])[] = [
  ["cat", READ_HINT],
  ["head", READ_HINT],
  ["tail", READ_HINT],
  ["grep", GREP_HINT],
  ["rg", GREP_HINT],
  ["find", GLOB_HINT],
  ["ls", GLOB_HINT],
  ["git status", GIT_HINT],
  ["git diff", GIT_HINT],
  ["git log", GIT_HINT],
  ["git show", GIT_HINT],
];
// A key ends where the command continues with anything but a word character.
const WORD = /[A-Za-z0-9_-]/;

const startsWithKey = (command: string, key: string): boolean =>
  command === key || (command.startsWith(key) && !WORD.test(command.charAt(key.length)));

/** The full redirect text for a Bash command: why Bash stops, then the hint; undefined without a command. */
export function redirectHint(
  command: string | undefined,
  userHints: Readonly<Record<string, string>> = {},
  mode: BaseMode = "mod",
): string | undefined {
  const c = command?.trim();
  if (c === undefined || c === "") return undefined;
  // A Map keeps `__proto__` an ordinary key; a user key overrides a default.
  const hints = new Map([...DEFAULT_HINTS, ...Object.entries(userHints)]);
  let best: readonly [string, string] | undefined;
  for (const [key, text] of hints) {
    if (startsWithKey(c, key) && (best === undefined || key.length > best[0].length)) {
      best = [key, text];
    }
  }
  return `${mode === "native" ? WHY_NATIVE : WHY}. ${best?.[1] ?? FALLBACK}`;
}
