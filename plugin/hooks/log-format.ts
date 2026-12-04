// The band, decision-log and /gate-why texts. Pure: no `$`, no I/O.

import type { Call, Decision, Verdict } from "./policy";

/** The band line above the prompt: the rule sets in force, so a forgotten profile stays visible. */
export function bandText(input: {
  config: "unset" | "notSetUp" | "failed" | "ok";
  active: readonly string[];
  versionOk: boolean | undefined;
}): string {
  const base = bandBase(input.config, input.active);
  return input.versionOk === true ? base : `${base} (version check failed)`;
}

function bandBase(
  config: "unset" | "notSetUp" | "failed" | "ok",
  active: readonly string[],
): string {
  switch (config) {
    case "unset":
      return "mode-gate: config not loaded yet";
    case "notSetUp":
      return "mode-gate: not set up — run /gate-setup";
    case "failed":
      return "mode-gate: baseline (config invalid)";
    case "ok":
      return active.length === 0
        ? "mode-gate: baseline"
        : `mode-gate: baseline + ${active.join(", ")}`;
  }
}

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
