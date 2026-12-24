import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bandText, whyText } from "../plugin/hooks/log-format";

type BandInput = Parameters<typeof bandText>[0];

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

const T0 = Date.parse("2026-10-09T10:15:00.000Z");
const USAGE = "Usage: /gate-why [n]  (n is a positive integer, default 10)";

// A check line as the queue writes it, built from a plain object.
interface CheckOver {
  now?: number;
  session?: string | undefined;
  verdict?: string;
  source?: string;
  rule?: string | null;
  profile?: string | null;
  agent?: string;
  tool?: string | null;
}
const ask = (over: CheckOver = {}): string => {
  const { now = T0, ...rest } = over;
  return JSON.stringify({
    kind: "check",
    time: new Date(now).toISOString(),
    session: "s1",
    tool: "Bash",
    agent: "main",
    verdict: "ask",
    source: "bash-downgrade",
    rule: null,
    profile: null,
    ...rest,
  });
};
const logOf = (lines: readonly string[]): string => lines.map((l) => l + "\n").join("");
const rowsOf = (text: string): string[] => text.split("\n").slice(1);

describe("whyText", () => {
  it("prints the pinned README example", () => {
    const commit = ask({
      verdict: "allow",
      source: "rule",
      rule: "Bash(git commit -m *)",
      profile: "git-write",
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

  const s1 = ask({ agent: "one" });
  const s2 = ask({ session: "s2", agent: "two" });
  const none = ask({ session: undefined, agent: "x" });

  it("shows only this session's entries", () => {
    const text = whyText([logOf([s2, s1, none])], "", "s1");
    expect(text.split("\n")[0]).toBe("Last 1 verdicts (this session):");
    expect(rowsOf(text)).toHaveLength(1);
    expect(text).toContain("agent=one");
    expect(text).not.toContain("agent=two");
    expect(text).not.toContain("agent=x");
  });

  it.each([
    ["no entry of this session", [logOf([s2])]],
    ["a line without a session", [logOf([none])]],
    ["an empty log", [""]],
    ["no texts", []],
    ["empty texts", ["", ""]],
  ])("prints the empty text for %s", (_name, texts) => {
    expect(whyText(texts, "", "s1")).toBe("No verdicts logged in this session.");
  });

  it("prints - for an absent tool, rule and profile", () => {
    const line = ask({ tool: null });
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
    expect(rowsOf(whyText([log, "{oops"], "", "s1"))).toHaveLength(1);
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
