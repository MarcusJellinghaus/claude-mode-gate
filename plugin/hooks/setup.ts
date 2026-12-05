import {
  BUILTIN_PROFILE_NAMES,
  isBareMcpServer,
  isValidProfileName,
  parseRule,
  profileNameMessage,
  samePattern,
  validateConfig,
} from "./config";
import type { Issue, LoadResult } from "./config";
import type { Rule } from "./policy";

type SourceName = "user" | "policy" | "project" | "local" | "flag";
type Mode = "preview" | "write" | "add";

/** One settings source as register.ts read it: the settings object, or why the read failed. */
export type SourceRead = { value: unknown } | { error: string };

/** Everything /gate-setup decides on, read by register.ts so runSetup stays pure. */
export interface SetupInput {
  args: string;
  originKind: string;
  load: LoadResult;
  fileText: string | undefined;
  settings: Record<SourceName, SourceRead>;
  root: string;
}

/** What /gate-setup shows and, when it acts, the file register.ts writes. */
export interface SetupResult {
  text: string;
  exitCode: number;
  isTextDisplayOnly: true;
  write?: { path: string; text: string };
}

interface ProfileFile {
  description: string;
  delegable: true;
  allow: string[];
}

interface ConfigFile {
  baseline: { allow: string[]; ask: string[]; deny: string[] };
  profiles?: Record<string, ProfileFile>;
}

// changes lists what add does to an existing file; the write plan shows its whole new file instead.
// profile holds the allows of the profile the plan writes, empty when it writes none.
interface Plan {
  file: unknown;
  profile: Rule[];
  changes: string[];
  leftOut: LeftOut[];
  notes: string[];
  nothingToAdd: boolean;
}

// raw is the rule as written in the settings, text the rule the config gets.
interface Entry {
  raw: string;
  text: string;
  source: SourceName;
}

interface Checked {
  entry: Entry;
  rule: Rule;
}

// A rule already in the config file, or one from the settings: both have a text and a pattern.
interface Known {
  entry: { raw: string };
  rule: Rule;
}

// baselineAllow marks a user or policy allow: only write imports those, so add does not list them.
interface LeftOut {
  raw: string;
  source: string;
  reason: string;
  baselineAllow?: true;
}

// Asks are already expanded to their families; the inexpressible ones wait for the narrowing check.
interface Collected {
  baselineAllows: Checked[];
  profileAllows: Checked[];
  asks: Checked[];
  inexpressibleAsks: Entry[];
  leftOut: LeftOut[];
  notes: string[];
}

type CheckedSource = (typeof CHECKED_SOURCES)[number];

/** Shown when the file was written but the reload into the session failed. */
export const RELOAD_FAILED = "mode-gate: file written, reload failed: run /clear or /gate-status";

const USAGE = "Usage: /gate-setup [write|add] [name]";
const PROMPT_ONLY =
  "/gate-setup write and add run only from the prompt; the preview runs from anywhere.";
const LOAD_FAILED = "/gate-setup cannot run: the config failed to load.";
const WORKAROUND =
  "To create it: unset MODE_GATE_CONFIG, run /gate-setup write (it writes the default path), then move the file to the MODE_GATE_CONFIG path.";
const NOT_SET_UP = "No config yet (native mode): run /gate-setup write to create one.";
const SWITCH_TO_BASELINE =
  "Writing this file switches mode-gate from native mode to baseline mode in every repo: Bash that no baseline or active-profile rule allows will ask.";
// A native file has no baseline to merge into, so add and its preview would write a mixed file.
const nativeFile = (path: string): string =>
  `${path} sets "base": "native", which has no baseline. To switch, remove "base": "native", then run /gate-setup add.`;
const NOTHING_TO_ADD = "Nothing to add to the config.";
const BUG = "/gate-setup bug: built config is invalid, nothing written.";
const NO_FILE_TEXT =
  "/gate-setup bug: the config is set up but its text was not read, nothing written.";
const FORMATTING_NOTE =
  "add rewrites the file as JSON with two-space indentation: its own formatting (indentation, CRLF, BOM) is not kept, and duplicate JSON keys collapse to the last one.";
const BOM = String.fromCodePoint(0xfeff);
const WARNINGS_HEADING = "Validator warnings for the whole file (existing ones included):";
const FLAG_SKIPPED = "flag settings could not be read and were skipped.";
const FLAG_NOT_IMPORTED =
  "The --settings (flag) rules are not imported. A run that relies on --settings Bash allows needs a profile started with MODE_GATE_PROFILES.";
const MANAGED_ONLY =
  "Only the policy (managed) rules were imported: the policy settings set allowManagedPermissionRulesOnly, so Claude Code ignores every other source's rules.";
const EXAMPLES_URL =
  "https://github.com/MarcusJellinghaus/claude-mode-gate/blob/main/examples/config.json";
const LEFT_OUT_MEANING =
  "A left-out Bash rule asks (denied in subagents and headless runs); a left-out rule for another tool keeps Claude Code's own verdict.";
const ASK_GAPS =
  "Claude Code asks added after setup and `flag` asks are not imported, so a mod allow can override them. Plugin-supplied permission rules are not imported. Another mod can rewrite what `settings.read` returns; this preview and the written output are the defence.";
const LOCAL_SETTINGS =
  'Most everyday allows ("don\'t ask again") are saved in local settings, so they land in the project profile.';
const NO_BASH_ALLOW = "No Bash allow in the baseline: every Bash call will ask.";
const WORKSPACE_PREFIX = "mcp__mcp-workspace__";
const FLAG_LISTS: readonly string[] = ["allow", "ask", "deny"];
const MCP_SERVER_WILDCARD = /^mcp__.+__\*$/;

// Claude Code applies a whole-tool Edit or Read ask to the whole family; the gate matches tools one by one.
const FAMILIES: readonly (readonly string[])[] = [
  ["Edit", "Write", "NotebookEdit"],
  ["Read", "Grep", "Glob"],
];

// Writes change what the gate allows, so only a person at the prompt may start them.
const PROMPT_ORIGINS: readonly string[] = ["composer", "bridge"];
// A failed flag read only loses a note, so it is not checked here.
const CHECKED_SOURCES = ["user", "policy", "project", "local"] as const;

function parseArgs(args: string): { mode: Mode; name?: string } | "usage" {
  const [first, name, ...rest] = args.split(/\s+/).filter((token) => token !== "");
  if (first === undefined) return { mode: "preview" };
  if (rest.length > 0 || (first !== "write" && first !== "add")) return "usage";
  return name === undefined ? { mode: first } : { mode: first, name };
}

function refusal(text: string): SetupResult {
  return { text, exitCode: 1, isTextDisplayOnly: true };
}

function issueLine(issue: Issue): string {
  const where = issue.path === "" ? issue.source : `${issue.source} ${issue.path}`;
  return `Error: ${where}: ${issue.message}`;
}

function loadFailedText(errors: readonly Issue[]): string {
  const workaround = errors.some((e) => e.path === "env.MODE_GATE_CONFIG") ? [WORKAROUND] : [];
  return [LOAD_FAILED, ...errors.map(issueLine), ...workaround].join("\n");
}

// The settings values in source order, or the text of the first failed read.
function readSources(settings: SetupInput["settings"]): [CheckedSource, unknown][] | string {
  const values: [CheckedSource, unknown][] = [];
  for (const source of CHECKED_SOURCES) {
    // eslint-disable-next-line security/detect-object-injection -- source is one of the fixed CHECKED_SOURCES
    const read = settings[source];
    if ("error" in read) return `/gate-setup cannot read the ${source} settings: ${read.error}`;
    values.push([source, read.value]);
  }
  return values;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Claude Code spellings the config writes differently: `Task` is `Agent`, and `mcp__s__*` is the bare server.
function mapRule(raw: string): string {
  if (raw === "Task") return "Agent";
  if (raw.startsWith("Task(")) return `Agent${raw.slice(4)}`;
  if (MCP_SERVER_WILDCARD.test(raw)) return raw.slice(0, -3);
  return raw;
}

// Validates the rule alone, so the validator's own messages say why it is left out.
function checkRule(entry: Entry, list: "allow" | "ask"): { rule: Rule } | { leftOut: LeftOut } {
  const lists = list === "allow" ? { allow: [entry.text] } : { ask: [entry.text] };
  const errors = validateConfig({ baseline: lists }, "user").filter((i) => i.severity === "error");
  const parsed = parseRule(entry.text);
  if (errors.length > 0 || !parsed.ok) {
    const reason = errors.map((e) => e.message).join("; ");
    return { leftOut: { raw: entry.raw, source: entry.source, reason } };
  }
  return { rule: parsed.rule };
}

function ruleList(source: SourceName, list: string, value: unknown, leftOut: LeftOut[]): Entry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    leftOut.push({ raw: list, source, reason: "not a list" });
    return [];
  }
  const entries: Entry[] = [];
  for (const raw of value as unknown[]) {
    if (typeof raw === "string") entries.push({ raw, text: mapRule(raw), source });
    else leftOut.push({ raw: JSON.stringify(raw), source, reason: "not a string" });
  }
  return entries;
}

function permissionLists(
  source: SourceName,
  value: unknown,
): { allow: Entry[]; ask: Entry[]; leftOut: LeftOut[]; allowLeftOut: LeftOut[] } {
  const leftOut: LeftOut[] = [];
  const allowLeftOut: LeftOut[] = [];
  const perms = isPlainObject(value) ? value["permissions"] : undefined;
  if (perms === undefined) return { allow: [], ask: [], leftOut, allowLeftOut };
  if (!isPlainObject(perms)) {
    leftOut.push({ raw: "permissions", source, reason: "not an object" });
    return { allow: [], ask: [], leftOut, allowLeftOut };
  }
  const allow = ruleList(source, "allow", perms["allow"], allowLeftOut);
  const ask = ruleList(source, "ask", perms["ask"], leftOut);
  return { allow, ask, leftOut, allowLeftOut };
}

// Claude Code then ignores the rules of every other source, so the config must too.
function isManagedOnly(policy: unknown): boolean {
  if (!isPlainObject(policy)) return false;
  const perms = policy["permissions"];
  return (
    policy["allowManagedPermissionRulesOnly"] === true ||
    (isPlainObject(perms) && perms["allowManagedPermissionRulesOnly"] === true)
  );
}

// Flag rules last only for one run, so they are never imported; the note says what that means.
function flagNotes(flag: SourceRead): string[] {
  if ("error" in flag) return [FLAG_SKIPPED];
  const perms = isPlainObject(flag.value) ? flag.value["permissions"] : undefined;
  const hasRules =
    isPlainObject(perms) &&
    Object.entries(perms).some(
      ([key, list]) => FLAG_LISTS.includes(key) && Array.isArray(list) && list.length > 0,
    );
  return hasRules ? [FLAG_NOT_IMPORTED] : [];
}

// Each family member becomes its own whole-tool ask, listed under the ask as written.
function expandAsk(ask: Checked): Checked[] {
  const family = FAMILIES.find(
    (members) => ask.rule.kind === "whole" && members[0] === ask.rule.tool,
  );
  if (family === undefined) return [ask];
  return family.map((tool) => ({
    entry: { ...ask.entry, text: tool },
    rule: { tool, kind: "whole", raw: tool },
  }));
}

// User and policy rules apply everywhere, so their allows go into the baseline; project and local allows belong to this repo.
function collectSource(collected: Collected, source: CheckedSource, value: unknown): void {
  const lists = permissionLists(source, value);
  const toBaseline = source === "user" || source === "policy";
  const allows = toBaseline ? collected.baselineAllows : collected.profileAllows;
  const allowLeftOut = (l: LeftOut): LeftOut => (toBaseline ? { ...l, baselineAllow: true } : l);
  collected.leftOut.push(...lists.leftOut, ...lists.allowLeftOut.map(allowLeftOut));
  for (const entry of lists.allow) {
    const checked = checkRule(entry, "allow");
    if ("leftOut" in checked) collected.leftOut.push(allowLeftOut(checked.leftOut));
    else allows.push({ entry, rule: checked.rule });
  }
  for (const entry of lists.ask) {
    const checked = checkRule(entry, "ask");
    if ("leftOut" in checked) {
      collected.leftOut.push(checked.leftOut);
      collected.inexpressibleAsks.push(entry);
    } else collected.asks.push(...expandAsk({ entry, rule: checked.rule }));
  }
}

function collect(values: [CheckedSource, unknown][], flag: SourceRead): Collected {
  const managedOnly = values.some(([source, value]) => source === "policy" && isManagedOnly(value));
  const read = managedOnly ? values.filter(([source]) => source === "policy") : values;
  const notes = [...(managedOnly ? [MANAGED_ONLY] : []), ...flagNotes(flag)];
  const collected: Collected = {
    baselineAllows: [],
    profileAllows: [],
    asks: [],
    inexpressibleAsks: [],
    leftOut: [],
    notes,
  };
  for (const [source, value] of read) collectSource(collected, source, value);
  return collected;
}

// The first spelling of a pattern wins, and a pattern already in seen is not repeated.
function keepFirst(entries: readonly Checked[], seen: readonly Rule[]): Checked[] {
  const kept: Checked[] = [];
  for (const checked of entries) {
    const known = [...seen, ...kept.map((k) => k.rule)];
    if (!known.some((rule) => samePattern(rule, checked.rule))) kept.push(checked);
  }
  return kept;
}

// A pattern in both allow and ask is a config error, and Claude Code lets the ask win.
function withoutAsked(allows: Checked[], asks: readonly Known[], leftOut: LeftOut[]): Checked[] {
  return allows.filter(({ entry, rule }) => {
    const ask = asks.find((a) => samePattern(a.rule, rule));
    if (ask === undefined) return true;
    const reason = `same pattern as ask ${ask.entry.raw}; the ask wins`;
    leftOut.push({ raw: entry.raw, source: entry.source, reason });
    return false;
  });
}

function family(tool: string): readonly string[] {
  return FAMILIES.find((members) => members.includes(tool)) ?? [tool];
}

// An ask the config cannot express still asks in Claude Code, so an allow of the same tool, or a
// Bash allow that may match the same commands, would let through what Claude Code asks for.
function narrows(ask: string, allow: Rule): boolean {
  const open = ask.indexOf("(");
  const tool = open < 0 ? ask : ask.slice(0, open);
  // A bare server allow also covers every tool under it; the family check covers the server itself.
  const sameServer = isBareMcpServer(allow.tool) && tool.startsWith(`${allow.tool}__`);
  if (!family(tool).includes(allow.tool) && !sameServer) return false;
  if (tool !== "Bash") return true;
  const head = open < 0 ? "" : (ask.slice(open + 1, -1).split("*")[0] ?? "");
  const allowArg = allow.kind === "whole" ? "" : allow.arg;
  return head.startsWith(allowArg) || allowArg.startsWith(head);
}

function withoutNarrowed(allows: Checked[], asks: readonly Entry[], leftOut: LeftOut[]): Checked[] {
  return allows.filter(({ entry, rule }) => {
    const ask = asks.find((a) => narrows(a.text, rule));
    if (ask === undefined) return true;
    const reason = `narrowed by the ask \`${ask.raw}\`, which mode-gate cannot express`;
    leftOut.push({ raw: entry.raw, source: entry.source, reason });
    return false;
  });
}

function isBroadAsk(rule: Rule): boolean {
  if (rule.kind !== "whole") return rule.kind === "prefix" && rule.arg === "";
  return rule.tool === "*" || rule.tool === "Bash" || isBareMcpServer(rule.tool);
}

// A repo's broad ask moves into the baseline, so it now asks everywhere, not only in this repo.
function broadAskNotes(asks: readonly Checked[]): string[] {
  return asks
    .filter(
      (a) => (a.entry.source === "project" || a.entry.source === "local") && isBroadAsk(a.rule),
    )
    .map(
      (a) =>
        `${a.entry.raw} (${a.entry.source}) asks in every repo: every ask goes into the baseline, and headless runs deny it.`,
    );
}

// "" for a filesystem root such as `/` or `C:\`.
function folderName(root: string): string {
  const trimmed = root.replace(/[\\/]+$/, "");
  const last = trimmed.slice(Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\")) + 1);
  return /^[A-Za-z]:$/.test(last) ? "" : last;
}

function profileName(
  root: string,
  explicit: string | undefined,
): { name: string } | { refusal: string } {
  if (explicit !== undefined) {
    if (!isValidProfileName(explicit)) return { refusal: profileNameMessage(explicit) };
    if (BUILTIN_PROFILE_NAMES.includes(explicit))
      return { refusal: `Profile name "${explicit}" is a built-in profile name.` };
    return { name: explicit };
  }
  const name = folderName(root)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-");
  if (name === "") return { name: "project" };
  if (!isValidProfileName(name) || BUILTIN_PROFILE_NAMES.includes(name))
    return { name: `project-${name}` };
  return { name };
}

const texts = (list: readonly Checked[]): string[] => list.map((c) => c.entry.text);

function profileFile(name: string, allows: readonly Checked[]): ProfileFile {
  return {
    description: `Rules from ${name}'s Claude Code settings`,
    delegable: true,
    allow: texts(allows),
  };
}

function planWrite(collected: Collected, name: string): Plan {
  const leftOut = [...collected.leftOut];
  const asks = keepFirst(collected.asks, []);
  const filtered = (allows: Checked[]): Checked[] =>
    withoutNarrowed(withoutAsked(allows, asks, leftOut), collected.inexpressibleAsks, leftOut);
  const baseAllows = filtered(keepFirst(collected.baselineAllows, []));
  const seen = baseAllows.map((c) => c.rule);
  const profileAllows = filtered(keepFirst(collected.profileAllows, seen));
  const file: ConfigFile = {
    baseline: { allow: texts(baseAllows), ask: texts(asks), deny: [] },
  };
  // fromEntries, so the name never resolves through the prototype chain.
  if (profileAllows.length > 0)
    file.profiles = Object.fromEntries([[name, profileFile(name, profileAllows)]]);
  const notes = [...collected.notes, ...broadAskNotes(asks)];
  const profile = profileAllows.map((c) => c.rule);
  return { file, profile, changes: [], leftOut, notes, nothingToAdd: false };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

// The file loaded, so every rule in it parses; the check only narrows the type.
function existing(list: readonly string[]): Known[] {
  return list.flatMap((raw) => {
    const parsed = parseRule(raw);
    return parsed.ok ? [{ entry: { raw }, rule: parsed.rule }] : [];
  });
}

// An existing allow stays, since add never drops what the user wrote, but it still lets through what Claude Code asks for.
function narrowedWarnings(allows: readonly Known[], asks: readonly Entry[]): string[] {
  return allows.flatMap(({ entry, rule }) => {
    const ask = asks.find((a) => narrows(a.text, rule));
    return ask === undefined
      ? []
      : [
          `Warning: existing allow ${entry.raw} is narrowed by ${ask.raw}, which mode-gate cannot express.`,
        ];
  });
}

// Works on the file text, not the loaded config, so every key the user wrote survives.
function planAdd(collected: Collected, name: string, fileText: string): Plan {
  const parsed: unknown = JSON.parse(
    fileText.startsWith(BOM) ? fileText.slice(BOM.length) : fileText,
  );
  const old = isPlainObject(parsed) ? parsed : {};
  const base = isPlainObject(old["baseline"]) ? old["baseline"] : {};
  const profiles = isPlainObject(old["profiles"]) ? old["profiles"] : {};
  const oldAsks = existing(stringList(base["ask"]));
  const oldAllows = existing(stringList(base["allow"]));
  // An ask the file denies is dropped: the deny already wins.
  const denies = existing(stringList(base["deny"]));
  const newAsks = keepFirst(
    collected.asks,
    [...oldAsks, ...denies].map((k) => k.rule),
  );
  const isAsked = (k: Known): boolean => newAsks.some((a) => samePattern(a.rule, k.rule));
  const removed = oldAllows.filter(isAsked).map((k) => k.entry.raw);
  const kept = oldAllows.filter((k) => !isAsked(k));
  // add never imports user or policy allows, so listing them as left out would suggest the others were.
  const leftOut = collected.leftOut.filter((l) => l.baselineAllow !== true);
  const skipped = Object.hasOwn(profiles, name);
  const profileAllows = skipped
    ? []
    : withoutNarrowed(
        withoutAsked(
          keepFirst(
            collected.profileAllows,
            kept.map((k) => k.rule),
          ),
          [...oldAsks, ...newAsks],
          leftOut,
        ),
        collected.inexpressibleAsks,
        leftOut,
      );
  const file: Record<string, unknown> = { ...old };
  if (newAsks.length > 0) {
    const baseline: Record<string, unknown> = {
      ...base,
      ask: [...stringList(base["ask"]), ...texts(newAsks)],
    };
    if (removed.length > 0)
      baseline["allow"] = stringList(base["allow"]).filter((raw) => !removed.includes(raw));
    file["baseline"] = baseline;
  }
  if (profileAllows.length > 0)
    file["profiles"] = Object.fromEntries([
      ...Object.entries(profiles),
      [name, profileFile(name, profileAllows)],
    ]);
  const changes = [
    ...newAsks.map((a) => `Add to baseline.ask: ${a.entry.text}`),
    ...profileAllows.map((a) => `Add to profiles.${name}.allow: ${a.entry.text}`),
    ...removed.map(
      (raw) => `Removed from baseline.allow: ${raw} (an imported ask has the same pattern)`,
    ),
    ...(skipped ? [`Profile ${name} exists and is skipped.`] : []),
    ...narrowedWarnings(kept, collected.inexpressibleAsks),
  ];
  const notes = [...collected.notes, ...broadAskNotes(newAsks)];
  const nothingToAdd = newAsks.length === 0 && profileAllows.length === 0;
  const profile = profileAllows.map((c) => c.rule);
  return { file, profile, changes, leftOut, notes, nothingToAdd };
}

// While set up, add works on the text loadConfig read; without it, add would rebuild the file.
function buildPlan(
  setUp: boolean,
  fileText: string | undefined,
  collected: Collected,
  name: string,
): Plan | undefined {
  if (!setUp) return planWrite(collected, name);
  return fileText === undefined ? undefined : planAdd(collected, name, fileText);
}

// Each rule passed alone, so an error here is a bug; the warnings cover rules only the whole file shows.
function secondPass(file: unknown): { errors: Issue[]; warnings: Issue[] } {
  const issues = validateConfig(file, "user");
  return {
    errors: issues.filter((i) => i.severity === "error"),
    warnings: issues.filter((i) => i.severity === "warning"),
  };
}

const fileTextOf = (file: unknown): string => `${JSON.stringify(file, null, 2)}\n`;

const isBash = (rule: Rule): boolean => rule.tool === "Bash";

// The baseline allows of the file the plan ends with, the existing ones included for add.
function baselineAllowsOf(file: unknown): Rule[] {
  const base = isPlainObject(file) ? file["baseline"] : undefined;
  return existing(stringList(isPlainObject(base) ? base["allow"] : undefined)).map((k) => k.rule);
}

// An unbound subagent gets no profile allow, and its Bash calls without an allow are denied.
function profileNotes(profile: readonly Rule[], name: string): string[] {
  if (profile.length === 0) return [];
  const start = [
    `Headless runs (mcp-coder, Jenkins): MODE_GATE_PROFILES=${name}`,
    `This repo's Bash allows ask until /gate-on ${name} in each session.`,
  ];
  if (!profile.some(isBash)) return start;
  return [
    ...start,
    `A subagent starts unbound and gets no profile allow, so its Bash calls this profile allows are denied: move the allows subagents need to the baseline, or assign the profile with the first prompt line "mode-gate-profiles: ${name}".`,
  ];
}

function usesWorkspace(c: Collected): boolean {
  return [...c.baselineAllows, ...c.profileAllows, ...c.asks].some((k) =>
    k.entry.text.startsWith(WORKSPACE_PREFIX),
  );
}

// The same notes for the preview, write and add, so the preview says what the write will.
function notes(
  plan: Plan,
  c: Collected,
  ctx: { path: string; name: string; mode: "write" | "add" },
): string[] {
  const issues = usesWorkspace(c)
    ? [
        `The \`issues\` profile in ${EXAMPLES_URL} allows the mcp-workspace tools that write GitHub issues and pull requests.`,
      ]
    : [];
  return [
    `Config file: ${ctx.path}`,
    LEFT_OUT_MEANING,
    `Examples of profiles: ${EXAMPLES_URL}`,
    ASK_GAPS,
    LOCAL_SETTINGS,
    ...profileNotes(plan.profile, ctx.name),
    ...(baselineAllowsOf(plan.file).some(isBash) ? [] : [NO_BASH_ALLOW]),
    ...issues,
    ...plan.notes,
    ...(ctx.mode === "add" ? [FORMATTING_NOTE] : []),
    // Only a missing file gets here for write: a native file was refused.
    ...(ctx.mode === "write" ? [SWITCH_TO_BASELINE] : []),
  ];
}

function section(title: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : ["", title, ...lines];
}

// showFile is false only for the preview of add, which never prints the existing file.
function render(plan: Plan, header: string, showFile: boolean, warnings: readonly Issue[]): string {
  const changes = section(
    "Changes:",
    plan.changes.map((c) => `- ${c}`),
  );
  const leftOut = section(
    "Left out:",
    plan.leftOut.map((l) => `- ${l.raw} (${l.source}): ${l.reason}`),
  );
  const noteLines = section(
    "Notes:",
    plan.notes.map((n) => `- ${n}`),
  );
  // Still lists what was left out and why, since that is often the reason nothing is left.
  if (plan.nothingToAdd)
    return [header, ...changes, ...leftOut, ...noteLines, "", NOTHING_TO_ADD].join("\n");
  return [
    header,
    ...changes,
    ...leftOut,
    ...(showFile ? ["", fileTextOf(plan.file).trimEnd()] : []),
    ...noteLines,
    ...section(
      WARNINGS_HEADING,
      warnings.map((w) => `- ${w.path}: ${w.message}`),
    ),
    "",
  ].join("\n");
}

/** Decides /gate-setup: a preview, a write or an add, or a refusal. Pure, so register.ts only does the I/O. */
export function runSetup(input: SetupInput): SetupResult {
  const { load } = input;
  const args = parseArgs(input.args);
  if (args === "usage") return refusal(USAGE);
  if (args.mode !== "preview" && !PROMPT_ORIGINS.includes(input.originKind))
    return refusal(PROMPT_ONLY);
  // configPath is missing only with a load error; the second test narrows the type.
  if (!load.ok || load.configPath === undefined)
    return refusal(loadFailedText(load.ok ? [] : load.errors));
  const values = readSources(input.settings);
  if (typeof values === "string") return refusal(values);
  const path = load.configPath;
  if (load.setUp && load.base === "native") return refusal(nativeFile(path));
  if (args.mode === "write" && load.setUp)
    return refusal(`A config exists at ${path}: run /gate-setup add to merge into it.`);
  if (args.mode === "add" && !load.setUp) return refusal(NOT_SET_UP);
  const named = profileName(input.root, args.name);
  if ("refusal" in named) return refusal(named.refusal);
  const collected = collect(values, input.settings.flag);
  const built = buildPlan(load.setUp, input.fileText, collected, named.name);
  if (built === undefined) return refusal(NO_FILE_TEXT);
  const ctx = { path, name: named.name, mode: load.setUp ? "add" : "write" } as const;
  const plan = { ...built, notes: notes(built, collected, ctx) };
  if (args.mode === "add" && plan.nothingToAdd) return refusal(NOTHING_TO_ADD);
  const { errors, warnings } = secondPass(plan.file);
  if (errors.length > 0) return refusal([BUG, ...errors.map(issueLine)].join("\n"));
  if (args.mode === "preview")
    return {
      text: render(plan, `Preview, nothing written: ${path}`, !load.setUp, warnings),
      exitCode: 0,
      isTextDisplayOnly: true,
    };
  const text = fileTextOf(plan.file);
  return {
    text: render(plan, `Wrote ${path}`, true, warnings),
    exitCode: 0,
    isTextDisplayOnly: true,
    write: { path, text },
  };
}
