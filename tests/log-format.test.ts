import { describe, expect, it } from "vitest";
import { appendLogLine, bandText, logLine } from "../plugin/hooks/log-format";
import type { Source } from "../plugin/hooks/policy";

type BandInput = Parameters<typeof bandText>[0];
type LogFacts = Parameters<typeof logLine>[0];

const SUFFIX = " (version check failed)";

const bases: [string, Omit<BandInput, "versionOk">, string][] = [
  ["unset", { config: "unset", active: [] }, "mode-gate: config not loaded yet"],
  ["not set up", { config: "notSetUp", active: [] }, "mode-gate: not set up — run /gate-setup"],
  ["failed", { config: "failed", active: [] }, "mode-gate: baseline (config invalid)"],
  ["ok, no profile", { config: "ok", active: [] }, "mode-gate: baseline"],
  ["ok, one profile", { config: "ok", active: ["git-write"] }, "mode-gate: baseline + git-write"],
  ["ok, two profiles", { config: "ok", active: ["b", "a"] }, "mode-gate: baseline + b, a"],
];

describe("bandText", () => {
  it.each(bases)("draws %s with the version check passed", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: true })).toBe(text);
  });

  it.each(bases)("adds the suffix to %s when versionOk is false", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: false })).toBe(text + SUFFIX);
  });

  it.each(bases)("adds the suffix to %s when versionOk is undefined", (_name, input, text) => {
    expect(bandText({ ...input, versionOk: undefined })).toBe(text + SUFFIX);
  });

  it("keeps the unset text neutral", () => {
    const text = bandText({ config: "unset", active: [], versionOk: true });
    expect(text).not.toContain("baseline");
    expect(text).not.toContain("(config invalid)");
    expect(text).not.toContain("not set up");
  });
});

const SECRET = "FAKE-SECRET-123";

const pushDeny: LogFacts = {
  decision: {
    verdict: "deny",
    source: "rule",
    rule: "Bash(git push *)",
    profile: "git-write",
  },
  ceiling: undefined,
  call: { toolName: "Bash", input: { command: "git push origin main" } },
  session: undefined,
  now: 0,
};

const facts = (over: Partial<LogFacts> = {}): LogFacts => ({ ...pushDeny, ...over });

const parsed = (line: string): Record<string, unknown> =>
  JSON.parse(line) as Record<string, unknown>;

const BASE_KEYS = ["time", "verdict", "source", "rule", "profile", "agent", "tool"];

describe("logLine", () => {
  it("writes the verdict and what fired it, never the input", () => {
    const line = logLine(pushDeny);
    expect(line).toBe(
      JSON.stringify({
        time: "1970-01-01T00:00:00.000Z",
        verdict: "deny",
        source: "rule",
        rule: "Bash(git push *)",
        profile: "git-write",
        agent: "main",
        tool: "Bash",
      }),
    );
    expect(line).not.toContain("git push origin");
  });

  const sources: [Source, boolean][] = [
    ["rule", true],
    ["version", true],
    ["guard", false],
    ["bash-downgrade", false],
    ["subagent-bash", false],
    ["malformed", false],
    ["ceiling", false],
    ["claude-code", false],
  ];

  it.each(sources)("logs source %s with named rule and profile: %s", (source, named) => {
    const rule = `Bash(curl -H "Authorization: Bearer ${SECRET}" *)`;
    const line = logLine(facts({ decision: { verdict: "deny", source, rule, profile: "p" } }));
    const entry = parsed(line);
    expect(entry["source"]).toBe(source);
    expect(entry["rule"]).toBe(named ? rule : null);
    expect(entry["profile"]).toBe(named ? "p" : null);
    if (!named) expect(line).not.toContain(SECRET);
  });

  it("logs null rule and profile for a named source without them", () => {
    const entry = parsed(logLine(facts({ decision: { verdict: "ask", source: "version" } })));
    expect(entry["rule"]).toBeNull();
    expect(entry["profile"]).toBeNull();
  });

  it("has exactly the base keys without toolCallId and session", () => {
    expect(Object.keys(parsed(logLine(pushDeny)))).toStrictEqual(BASE_KEYS);
  });

  it("adds toolCallId and session when given", () => {
    const line = logLine(facts({ call: { ...pushDeny.call, toolCallId: "t1" }, session: "s1" }));
    expect(Object.keys(parsed(line))).toStrictEqual([...BASE_KEYS, "toolCallId", "session"]);
    expect(parsed(line)["toolCallId"]).toBe("t1");
    expect(parsed(line)["session"]).toBe("s1");
  });

  it("names the agent, else main", () => {
    expect(parsed(logLine(pushDeny))["agent"]).toBe("main");
    const line = logLine(facts({ call: { ...pushDeny.call, agentId: "a7" } }));
    expect(parsed(line)["agent"]).toBe("a7");
  });

  it("logs a null tool when toolName is not a string", () => {
    const line = logLine(facts({ call: { toolName: 42, input: {} } }));
    expect(parsed(line)["tool"]).toBeNull();
  });

  it("never writes a secret from the input", () => {
    const line = logLine(
      facts({ call: { toolName: "Bash", input: { command: `curl -H ${SECRET}` } } }),
    );
    expect(line).not.toContain(SECRET);
  });

  const ceilings: [LogFacts["ceiling"], "allow" | "deny", string][] = [
    ["ask", "allow", "ask"],
    ["ask", "deny", "deny"],
    [undefined, "allow", "allow"],
  ];

  it.each(ceilings)("under ceiling %s logs %s as %s", (ceiling, verdict, logged) => {
    const line = logLine(facts({ ceiling, decision: { ...pushDeny.decision, verdict } }));
    expect(parsed(line)["verdict"]).toBe(logged);
  });
});

describe("appendLogLine", () => {
  const rows: [string, string, string][] = [
    ["empty text", "", "n\n"],
    ["one line", "a\n", "a\nn\n"],
    ["text without a trailing newline", "a", "a\nn\n"],
    ["exactly maxLines", "a\nb\nc\n", "b\nc\nn\n"],
    ["one less than maxLines", "a\nb\n", "a\nb\nn\n"],
    ["a malformed old line", "{oops\nb\n", "{oops\nb\nn\n"],
  ];

  it.each(rows)("appends to %s", (_name, existing, expected) => {
    expect(appendLogLine(existing, "n", 3)).toBe(expected);
  });
});
