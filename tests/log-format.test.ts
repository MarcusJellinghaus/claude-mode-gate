import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appendLogLine, bandText, logLine, NOT_LOGGED, whyText } from "../plugin/hooks/log-format";
import type { Source } from "../plugin/hooks/policy";

type BandInput = Parameters<typeof bandText>[0];
type LogFacts = Parameters<typeof logLine>[0];

const SUFFIX = " (version check failed)";

const bases: [string, Omit<BandInput, "versionOk">, string][] = [
  ["unset", { config: "unset", active: [] }, "mode-gate: config not loaded yet"],
  ["native, no profile", { config: "native", active: [] }, "mode-gate: native"],
  ["native, two profiles", { config: "native", active: ["b", "a"] }, "mode-gate: native + b, a"],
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
    expect(text).not.toContain("native");
  });

  it("gives the native band no setup hint", () => {
    const text = bandText({ config: "native", active: ["git-write"], versionOk: true });
    expect(text).toBe("mode-gate: native + git-write");
    expect(text).not.toContain("/gate-setup");
  });
});

describe("NOT_LOGGED", () => {
  it("points to /gate-setup write", () => {
    expect(NOT_LOGGED).toBe(
      "Nothing is logged without a user file: /gate-setup write creates one.",
    );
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

const BASE_KEYS = ["kind", "time", "verdict", "source", "rule", "profile", "agent", "tool"];

describe("logLine", () => {
  it("writes the verdict and what fired it, never the input", () => {
    const line = logLine(pushDeny);
    expect(line).toBe(
      JSON.stringify({
        kind: "check",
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

const T0 = Date.parse("2026-10-09T10:15:00.000Z");
const USAGE = "Usage: /gate-why [n]  (n is a positive integer, default 10)";
const askLs: LogFacts = {
  decision: { verdict: "ask", source: "bash-downgrade" },
  ceiling: undefined,
  call: { toolName: "Bash", input: {} },
  session: "s1",
  now: T0,
};
const ask = (over: Partial<LogFacts> = {}): string => logLine({ ...askLs, ...over });
const logOf = (lines: readonly string[]): string => lines.map((l) => l + "\n").join("");
const rowsOf = (text: string): string[] => text.split("\n").slice(1);

describe("whyText", () => {
  it("prints the pinned README example", () => {
    const commit = ask({
      decision: {
        verdict: "allow",
        source: "rule",
        rule: "Bash(git commit -m *)",
        profile: "git-write",
      },
      now: T0 + 7000,
    });
    const pinned = readFileSync("tests/fixtures/readme-gate-why.txt", "utf8");
    expect(whyText([logOf([ask(), commit])], "", "s1")).toBe(pinned);
  });

  it("reads several texts in their order", () => {
    const at = (i: number) => ask({ now: T0 + i * 1000 });
    const text = whyText([logOf([at(0), at(1)]), logOf([at(2)])], "", "s1");
    expect(rowsOf(text).map((r) => r.slice(0, 24))).toStrictEqual([
      "2026-10-09T10:15:00.000Z",
      "2026-10-09T10:15:01.000Z",
      "2026-10-09T10:15:02.000Z",
    ]);
  });

  it("takes the last n across texts", () => {
    const at = (i: number) => ask({ now: T0 + i * 1000 });
    const text = whyText([logOf([at(0), at(1)]), logOf([at(2)])], "2", "s1");
    expect(rowsOf(text).map((r) => r.slice(0, 24))).toStrictEqual([
      "2026-10-09T10:15:01.000Z",
      "2026-10-09T10:15:02.000Z",
    ]);
  });

  it("shows only check lines", () => {
    const other = (kind: unknown) =>
      JSON.stringify({ ...(JSON.parse(ask()) as object), kind, agent: `k-${String(kind)}` });
    const noKind = JSON.stringify({ ...(JSON.parse(ask()) as object), kind: undefined });
    const text = whyText([logOf([other("prompted"), other(7), noKind, ask()])], "", "s1");
    expect(text.split("\n")[0]).toBe("Last 1 verdicts (this session):");
    expect(text).not.toContain("agent=k-");
  });

  const s1 = ask({ call: { toolName: "Bash", input: {}, agentId: "one" } });
  const s2 = ask({ session: "s2", call: { toolName: "Bash", input: {}, agentId: "two" } });
  const none = ask({ session: undefined, call: { toolName: "Bash", input: {}, agentId: "x" } });

  it("shows only this session's entries", () => {
    const text = whyText([logOf([s2, s1, none])], "", "s1");
    expect(text.split("\n")[0]).toBe("Last 1 verdicts (this session):");
    expect(rowsOf(text)).toHaveLength(1);
    expect(text).toContain("agent=one");
    expect(text).not.toContain("agent=two");
    expect(text).not.toContain("agent=x");
  });

  it("shows every session when the session is unknown", () => {
    const text = whyText([logOf([s2, s1, none])], "", undefined);
    expect(text.split("\n")[0]).toBe("Last 3 verdicts (all sessions):");
    expect(rowsOf(text)).toHaveLength(3);
  });

  it.each([
    ["no entry of this session", [logOf([s2])], "s1", "No verdicts logged in this session."],
    ["an empty log", [""], undefined, "No verdicts logged yet."],
    ["no texts", [], "s1", "No verdicts logged in this session."],
    ["empty texts", ["", ""], "s1", "No verdicts logged in this session."],
  ])("prints the empty text for %s", (_name, texts, session, text) => {
    expect(whyText(texts, "", session)).toBe(text);
  });

  it("prints - for an absent tool, rule and profile", () => {
    const line = ask({ call: { toolName: 42, input: {} } });
    expect(JSON.parse(line)).toMatchObject({ tool: null, rule: null });
    expect(rowsOf(whyText([logOf([line])], "", "s1"))).toEqual([
      "2026-10-09T10:15:00.000Z ask - source=bash-downgrade rule=- profile=- agent=main",
    ]);
  });

  it("skips malformed lines", () => {
    const log = logOf([
      "{oops",
      "[]",
      "42",
      "",
      s1,
      '{"kind":"check","time":1,"verdict":"ask","source":"x"}',
    ]);
    expect(rowsOf(whyText([log, "{oops"], "", undefined))).toHaveLength(1);
  });

  const twelve = [logOf(Array.from({ length: 12 }, (_, i) => ask({ now: T0 + i * 1000 })))];

  it.each([
    ["", 10],
    ["3", 3],
    ["  3  ", 3],
  ])("shows the last n entries for %j", (args, n) => {
    const text = whyText(twelve, args, "s1");
    expect(text.split("\n")[0]).toBe(`Last ${String(n)} verdicts (this session):`);
    expect(rowsOf(text)).toHaveLength(n);
    expect(
      text.endsWith(
        "2026-10-09T10:15:11.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main",
      ),
    ).toBe(true);
  });

  it.each(["0", "-3", "abc", "05", "9007199254740993", "1 2"])(
    "prints the usage line and the default 10 for %j",
    (args) => {
      const [usage, header, ...rows] = whyText(twelve, args, "s1").split("\n");
      expect(usage).toBe(USAGE);
      expect(header).toBe("Last 10 verdicts (this session):");
      expect(rows).toHaveLength(10);
    },
  );
});
