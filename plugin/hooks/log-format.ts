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
    kind: "check",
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

/** A session file past this many UTF-8 bytes continues in the next part. */
export const MAX_PART_BYTES = 1024 * 1024;

const PREFIX = "tool-calls-";
const DAY_LENGTH = "YYYY-MM-DD".length;
const EXT = ".jsonl";

/** `tool-calls-<day>-<session>.jsonl` for part 1, `…-<session>-<part>.jsonl` after; day is YYYY-MM-DD (UTC). */
export function logFileName(day: string, session: string, part: number): string {
  const suffix = part === 1 ? "" : `-${String(part)}`;
  return `${PREFIX}${day}-${session}${suffix}${EXT}`;
}

// Parsed by fixed parts, never by a regex built from the session id.
function partOf(rest: string, session: string): number | undefined {
  if (rest === session + EXT) return 1;
  if (!rest.startsWith(`${session}-`) || !rest.endsWith(EXT)) return undefined;
  const n = rest.slice(session.length + 1, -EXT.length);
  const part = Number(n);
  return /^[1-9]\d*$/.test(n) && Number.isSafeInteger(part) && part >= 2 ? part : undefined;
}

/** The day and part of one of this session's file names; undefined for any other name. */
export function parseLogFileName(
  name: string,
  session: string,
): { day: string; part: number } | undefined {
  const dayEnd = PREFIX.length + DAY_LENGTH;
  if (!name.startsWith(PREFIX) || name.charAt(dayEnd) !== "-") return undefined;
  const part = partOf(name.slice(dayEnd + 1), session);
  return part === undefined ? undefined : { day: name.slice(PREFIX.length, dayEnd), part };
}

/** This session's file names, oldest first: by day, then by part number (not by name). */
export function sessionFiles(names: readonly string[], session: string): string[] {
  const parsed = names.flatMap((name) => {
    const p = parseLogFileName(name, session);
    return p === undefined ? [] : [{ name, ...p }];
  });
  parsed.sort((a, b) => (a.day === b.day ? a.part - b.part : a.day < b.day ? -1 : 1));
  return parsed.map((p) => p.name);
}

/** The newest part of one day for this session, 1 when none exists yet. */
export function currentPart(names: readonly string[], session: string, day: string): number {
  const parts = names.flatMap((name) => {
    const p = parseLogFileName(name, session);
    return p?.day === day ? [p.part] : [];
  });
  return Math.max(1, ...parts);
}

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/**
 * Splits queued lines into those that fit the current part and the rest, by UTF-8 byte length.
 * A line too large for any part still goes into an empty one, so the writer always moves on.
 */
export function packLines(
  existing: string,
  lines: readonly string[],
  maxBytes: number,
): { text: string; rest: string[] } {
  let text = existing;
  let size = bytesOf(existing);
  for (const [i, line] of lines.entries()) {
    const add = bytesOf(line) + 1;
    if (size > 0 && size + add > maxBytes) return { text, rest: lines.slice(i) };
    text += line + "\n";
    size += add;
  }
  return { text, rest: [] };
}

const DEFAULT_WHY = 10;
const WHY_USAGE = "Usage: /gate-why [n]  (n is a positive integer, default 10)";

type WhyEntry = Record<string, unknown> & { time: string; verdict: string; source: string };

// A line that is not a check line with string time, verdict and source is skipped.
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
    e["kind"] === "check" &&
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
 * The /gate-why text: the last n check lines of this session, from its files in order, or of all
 * sessions when the session id is unknown; other and malformed lines are skipped, and an invalid
 * n falls back to 10 after a usage line.
 */
export function whyText(
  texts: readonly string[],
  args: string,
  session: string | undefined,
): string {
  const n = countOf(args);
  const all = texts.flatMap((t) => t.split("\n")).flatMap((l) => entryOf(l) ?? []);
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
