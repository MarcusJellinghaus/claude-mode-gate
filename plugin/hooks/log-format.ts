// The band, decision-log and /gate-why texts. Pure: no `$`, no I/O.

import type { Call, Decision, Verdict } from "./policy";

type BandConfig = "unset" | "native" | "failed" | "ok";

/** The band line above the prompt: the rule sets in force, so a forgotten profile stays visible. */
export function bandText(input: {
  config: BandConfig;
  active: readonly string[];
  versionOk: boolean | undefined;
}): string {
  const base = bandBase(input.config, input.active);
  return input.versionOk === true ? base : `${base} (version check failed)`;
}

const withActive = (base: string, active: readonly string[]): string =>
  active.length === 0 ? `mode-gate: ${base}` : `mode-gate: ${base} + ${active.join(", ")}`;

function bandBase(config: BandConfig, active: readonly string[]): string {
  switch (config) {
    case "unset":
      return "mode-gate: config not loaded yet";
    case "failed":
      return "mode-gate: baseline (config invalid)";
    case "native":
      return withActive("native", active);
    case "ok":
      return withActive("baseline", active);
  }
}

/** The /gate-why answer when no user file exists, since nothing writes the log then. */
export const NOT_LOGGED = "Nothing is logged without a user file: /gate-setup write creates one.";

/** One decision-log line as JSON: the verdict and what fired it, never the call's input or Claude Code's rule. */
export function logLine(facts: {
  decision: Pick<Decision, "verdict" | "source" | "rule" | "profile">;
  ceiling: Verdict | undefined;
  call: Call;
  session: string | undefined;
  now: number;
}): string {
  const { decision: d, call, session } = facts;
  // Only the mod's own rule and version decisions name a rule; Claude Code's may hold secrets.
  const named = d.source === "rule" || d.source === "version";
  const entry = {
    time: new Date(facts.now).toISOString(),
    verdict: facts.ceiling === "ask" && d.verdict === "allow" ? "ask" : d.verdict,
    source: d.source,
    rule: named ? (d.rule ?? null) : null,
    profile: named ? (d.profile ?? null) : null,
    agent: call.agentId ?? "main",
    tool: typeof call.toolName === "string" ? call.toolName : null,
    ...(call.toolCallId === undefined ? {} : { toolCallId: call.toolCallId }),
    ...(session === undefined ? {} : { session }),
  };
  return JSON.stringify(entry);
}

/** Appends one line and keeps only the newest maxLines, so the log stays a bounded window. */
export function appendLogLine(existingText: string, line: string, maxLines: number): string {
  const lines = existingText === "" ? [] : existingText.replace(/\n$/, "").split("\n");
  return [...lines, line].slice(-maxLines).join("\n") + "\n";
}

const DEFAULT_WHY = 10;
const WHY_USAGE = "Usage: /gate-why [n]  (n is a positive integer, default 10)";

type WhyEntry = Record<string, unknown> & { time: string; verdict: string; source: string };

// A line that is not a JSON object with string time, verdict and source is skipped.
function entryOf(line: string): WhyEntry | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const e = v as Record<string, unknown>;
  const ok =
    typeof e["time"] === "string" &&
    typeof e["verdict"] === "string" &&
    typeof e["source"] === "string";
  return ok ? (e as WhyEntry) : undefined;
}

// undefined for an invalid argument; an empty one is the default.
function countOf(args: string): number | undefined {
  const t = args.trim();
  if (t === "") return DEFAULT_WHY;
  return /^[1-9]\d*$/.test(t) && Number.isSafeInteger(Number(t)) ? Number(t) : undefined;
}

const shown = (v: unknown): string => (typeof v === "string" ? v : "-");

function whyRow(e: WhyEntry): string {
  return (
    `${e.time} ${e.verdict} ${shown(e["tool"])} source=${e.source} rule=${shown(e["rule"])}` +
    ` profile=${shown(e["profile"])} agent=${shown(e["agent"])}`
  );
}

/**
 * The /gate-why text: the last n entries of this session, or of all sessions when the session
 * id is unknown; malformed lines are skipped and an invalid n falls back to 10 after a usage line.
 */
export function whyText(logText: string, args: string, session: string | undefined): string {
  const n = countOf(args);
  const all = logText.split("\n").flatMap((l) => entryOf(l) ?? []);
  const mine = session === undefined ? all : all.filter((e) => e["session"] === session);
  const last = mine.slice(-(n ?? DEFAULT_WHY));
  const scope = session === undefined ? "all sessions" : "this session";
  const empty =
    session === undefined ? "No verdicts logged yet." : "No verdicts logged in this session.";
  const body =
    last.length === 0
      ? empty
      : [`Last ${String(last.length)} verdicts (${scope}):`, ...last.map(whyRow)].join("\n");
  return n === undefined ? `${WHY_USAGE}\n${body}` : body;
}
