import { BUILTIN_PROFILE_NAMES, isValidProfileName, profileNameMessage } from "./config";
import type { Issue, LoadResult } from "./config";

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

interface Plan {
  file: ConfigFile;
  leftOut: LeftOut[];
  nothingToAdd: boolean;
}

// raw is the rule as written in the settings, text the rule the config gets.
interface Entry {
  raw: string;
  text: string;
  source: SourceName;
}

interface LeftOut {
  raw: string;
  source: string;
  reason: string;
}

interface Collected {
  baselineAllows: Entry[];
  profileAllows: Entry[];
  leftOut: LeftOut[];
}

type CheckedSource = (typeof CHECKED_SOURCES)[number];

const USAGE = "Usage: /gate-setup [write|add] [name]";
const PROMPT_ONLY =
  "/gate-setup write and add run only from the prompt; the preview runs from anywhere.";
const LOAD_FAILED = "/gate-setup cannot run: the config failed to load.";
const WORKAROUND =
  "To create it: unset MODE_GATE_CONFIG, run /gate-setup write (it writes the default path), then move the file to the MODE_GATE_CONFIG path.";
const NOT_SET_UP = "No config yet: not set up — run /gate-setup write.";
const NOTHING_TO_ADD = "Nothing to add to the config.";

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

function ruleList(source: SourceName, list: string, value: unknown, leftOut: LeftOut[]): Entry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    leftOut.push({ raw: list, source, reason: "not a list" });
    return [];
  }
  const entries: Entry[] = [];
  for (const raw of value as unknown[]) {
    if (typeof raw === "string") entries.push({ raw, text: raw, source });
    else leftOut.push({ raw: JSON.stringify(raw), source, reason: "not a string" });
  }
  return entries;
}

function permissionLists(
  source: SourceName,
  value: unknown,
): { allow: Entry[]; ask: Entry[]; leftOut: LeftOut[] } {
  const leftOut: LeftOut[] = [];
  const perms = isPlainObject(value) ? value["permissions"] : undefined;
  if (perms === undefined) return { allow: [], ask: [], leftOut };
  if (!isPlainObject(perms)) {
    leftOut.push({ raw: "permissions", source, reason: "not an object" });
    return { allow: [], ask: [], leftOut };
  }
  const allow = ruleList(source, "allow", perms["allow"], leftOut);
  const ask = ruleList(source, "ask", perms["ask"], leftOut);
  return { allow, ask, leftOut };
}

// User and policy rules apply everywhere, so they go into the baseline; project and local rules belong to this repo.
function collect(values: [CheckedSource, unknown][]): Collected {
  const collected: Collected = { baselineAllows: [], profileAllows: [], leftOut: [] };
  for (const [source, value] of values) {
    const lists = permissionLists(source, value);
    const target =
      source === "user" || source === "policy" ? collected.baselineAllows : collected.profileAllows;
    target.push(...lists.allow);
    collected.leftOut.push(...lists.leftOut);
  }
  return collected;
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

// The add plan finds nothing to add until it merges the settings sources into the file.
function buildPlan(setUp: boolean, collected: Collected, name: string): Plan {
  const file: ConfigFile = {
    baseline: { allow: collected.baselineAllows.map((e) => e.text), ask: [], deny: [] },
  };
  if (collected.profileAllows.length > 0) {
    const profile: ProfileFile = {
      description: `Rules from ${name}'s Claude Code settings`,
      delegable: true,
      allow: collected.profileAllows.map((e) => e.text),
    };
    // fromEntries, so the name never resolves through the prototype chain.
    file.profiles = Object.fromEntries([[name, profile]]);
  }
  return { file, leftOut: collected.leftOut, nothingToAdd: setUp };
}

const fileTextOf = (file: ConfigFile): string => `${JSON.stringify(file, null, 2)}\n`;

function leftOutLines(leftOut: readonly LeftOut[]): string[] {
  if (leftOut.length === 0) return [];
  return ["", "Left out:", ...leftOut.map((l) => `- ${l.raw} (${l.source}): ${l.reason}`)];
}

function render(plan: Plan, header: string): string {
  if (plan.nothingToAdd) return `${header}\n${NOTHING_TO_ADD}`;
  return [header, ...leftOutLines(plan.leftOut), "", fileTextOf(plan.file)].join("\n");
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
  if (args.mode === "write" && load.setUp)
    return refusal(`A config exists at ${path}: run /gate-setup add to merge into it.`);
  if (args.mode === "add" && !load.setUp) return refusal(NOT_SET_UP);
  const named = profileName(input.root, args.name);
  if ("refusal" in named) return refusal(named.refusal);
  const plan = buildPlan(load.setUp, collect(values), named.name);
  if (args.mode === "add" && plan.nothingToAdd) return refusal(NOTHING_TO_ADD);
  if (args.mode === "preview")
    return {
      text: render(plan, `Preview, nothing written: ${path}`),
      exitCode: 0,
      isTextDisplayOnly: true,
    };
  const text = fileTextOf(plan.file);
  return {
    text: render(plan, `Wrote ${path}`),
    exitCode: 0,
    isTextDisplayOnly: true,
    write: { path, text },
  };
}
