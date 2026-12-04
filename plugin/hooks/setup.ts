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

interface ConfigFile {
  baseline: { allow: string[]; ask: string[]; deny: string[] };
}

interface Plan {
  file: ConfigFile;
  nothingToAdd: boolean;
}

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

function readFailure(settings: SetupInput["settings"]): string | undefined {
  for (const source of CHECKED_SOURCES) {
    // eslint-disable-next-line security/detect-object-injection -- source is one of the fixed CHECKED_SOURCES
    const read = settings[source];
    if ("error" in read) return `/gate-setup cannot read the ${source} settings: ${read.error}`;
  }
  return undefined;
}

// The add plan finds nothing to add until it merges the settings sources into the file.
function buildPlan(setUp: boolean): Plan {
  return { file: { baseline: { allow: [], ask: [], deny: [] } }, nothingToAdd: setUp };
}

const fileTextOf = (file: ConfigFile): string => `${JSON.stringify(file, null, 2)}\n`;

function render(plan: Plan, header: string): string {
  if (plan.nothingToAdd) return `${header}\n${NOTHING_TO_ADD}`;
  return `${header}\n\n${fileTextOf(plan.file)}`;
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
  const failure = readFailure(input.settings);
  if (failure !== undefined) return refusal(failure);
  const path = load.configPath;
  if (args.mode === "write" && load.setUp)
    return refusal(`A config exists at ${path}: run /gate-setup add to merge into it.`);
  if (args.mode === "add" && !load.setUp) return refusal(NOT_SET_UP);
  const plan = buildPlan(load.setUp);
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
