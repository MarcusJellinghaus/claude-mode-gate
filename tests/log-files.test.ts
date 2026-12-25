import { describe, expect, it } from "vitest";
import {
  MAX_PART_BYTES,
  currentPart,
  logFileName,
  packLines,
  parseLogFileName,
  sessionFiles,
} from "../plugin/hooks/log-format";

const DAY = "2026-10-09";

describe("logFileName", () => {
  it.each([
    [1, "tool-calls-2026-10-09-s1.jsonl"],
    [2, "tool-calls-2026-10-09-s1-2.jsonl"],
    [10, "tool-calls-2026-10-09-s1-10.jsonl"],
  ])("names part %i", (part, name) => {
    expect(logFileName(DAY, "s1", part)).toBe(name);
  });

  it("keeps a session id that contains -", () => {
    expect(logFileName(DAY, "a-b-c", 3)).toBe("tool-calls-2026-10-09-a-b-c-3.jsonl");
  });
});

describe("parseLogFileName", () => {
  it.each([
    ["tool-calls-2026-10-09-s1.jsonl", "s1", 1],
    ["tool-calls-2026-10-09-s1-2.jsonl", "s1", 2],
    ["tool-calls-2026-10-09-s1-10.jsonl", "s1", 10],
    ["tool-calls-2026-10-09-a-b.jsonl", "a-b", 1],
    ["tool-calls-2026-10-09-a-b-7.jsonl", "a-b", 7],
  ])("reads %s", (name, session, part) => {
    expect(parseLogFileName(name, session)).toStrictEqual({ day: DAY, part });
  });

  it.each([
    ["another session", "tool-calls-2026-10-09-s2.jsonl", "s1"],
    ["a session that starts like this one", "tool-calls-2026-10-09-s1x.jsonl", "s1"],
    ["a longer session id", "tool-calls-2026-10-09-a-b.jsonl", "a"],
    ["the old log", "mode-gate.log.jsonl", "s1"],
    ["part 1 spelled out", "tool-calls-2026-10-09-s1-1.jsonl", "s1"],
    ["part 0", "tool-calls-2026-10-09-s1-0.jsonl", "s1"],
    ["a leading zero", "tool-calls-2026-10-09-s1-01.jsonl", "s1"],
    ["a part that is no number", "tool-calls-2026-10-09-s1-x.jsonl", "s1"],
    ["an empty part", "tool-calls-2026-10-09-s1-.jsonl", "s1"],
    ["no .jsonl", "tool-calls-2026-10-09-s1", "s1"],
    ["no .jsonl after a part", "tool-calls-2026-10-09-s1-2", "s1"],
    ["another prefix", "tool-call-2026-10-09-s1.jsonl", "s1"],
    ["no - after the day", "tool-calls-2026-10-09_s1.jsonl", "s1"],
  ])("rejects %s", (_name, name, session) => {
    expect(parseLogFileName(name, session)).toBeUndefined();
  });

  it("treats regex characters in the session id literally", () => {
    expect(parseLogFileName("tool-calls-2026-10-09-sXb.jsonl", "s.b")).toBeUndefined();
    expect(parseLogFileName("tool-calls-2026-10-09-s.b.jsonl", "s.b")).toStrictEqual({
      day: DAY,
      part: 1,
    });
  });
});

describe("sessionFiles", () => {
  it("orders by day, then by part number, and drops other names", () => {
    const names = [
      "tool-calls-2026-10-10-s1.jsonl",
      "tool-calls-2026-10-09-s1-10.jsonl",
      "mode-gate.log.jsonl",
      "tool-calls-2026-10-09-s1-2.jsonl",
      "tool-calls-2026-10-09-s2.jsonl",
      "tool-calls-2026-10-09-s1.jsonl",
    ];
    expect(sessionFiles(names, "s1")).toStrictEqual([
      "tool-calls-2026-10-09-s1.jsonl",
      "tool-calls-2026-10-09-s1-2.jsonl",
      "tool-calls-2026-10-09-s1-10.jsonl",
      "tool-calls-2026-10-10-s1.jsonl",
    ]);
  });

  it("is empty without files of this session", () => {
    expect(sessionFiles(["tool-calls-2026-10-09-s2.jsonl"], "s1")).toStrictEqual([]);
  });
});

describe("currentPart", () => {
  it.each([
    ["no file", [], 1],
    ["one part", ["tool-calls-2026-10-09-s1.jsonl"], 1],
    [
      "several parts",
      [
        "tool-calls-2026-10-09-s1-10.jsonl",
        "tool-calls-2026-10-09-s1.jsonl",
        "tool-calls-2026-10-09-s1-2.jsonl",
      ],
      10,
    ],
    [
      "parts of other days and sessions only",
      ["tool-calls-2026-10-08-s1-5.jsonl", "tool-calls-2026-10-09-s2-4.jsonl"],
      1,
    ],
    [
      "parts of this day beside other days",
      ["tool-calls-2026-10-08-s1-5.jsonl", "tool-calls-2026-10-09-s1-2.jsonl"],
      2,
    ],
  ])("is right with %s", (_name, names, part) => {
    expect(currentPart(names, "s1", DAY)).toBe(part);
  });
});

describe("packLines", () => {
  it("adds every line that fits", () => {
    expect(packLines("a\n", ["b", "c"], 100)).toStrictEqual({ text: "a\nb\nc\n", rest: [] });
  });

  it("starts an empty part", () => {
    expect(packLines("", ["b"], 100)).toStrictEqual({ text: "b\n", rest: [] });
  });

  it("moves the lines past the limit into rest, in order", () => {
    expect(packLines("aa\n", ["bb", "cc", "d"], 7)).toStrictEqual({
      text: "aa\nbb\n",
      rest: ["cc", "d"],
    });
  });

  it("stops at the first line that does not fit, even if a later one would", () => {
    expect(packLines("", ["a", "bbbb", "c"], 4)).toStrictEqual({
      text: "a\n",
      rest: ["bbbb", "c"],
    });
  });

  it("puts an oversized line into an empty part", () => {
    expect(packLines("", ["x".repeat(20), "y"], 5)).toStrictEqual({
      text: "x".repeat(20) + "\n",
      rest: ["y"],
    });
  });

  it("does not add an oversized line to a part with text", () => {
    expect(packLines("a\n", ["x".repeat(20)], 5)).toStrictEqual({
      text: "a\n",
      rest: ["x".repeat(20)],
    });
  });

  it("is 1 MiB", () => {
    expect(MAX_PART_BYTES).toBe(1024 * 1024);
  });

  // "ä" is 2 bytes in UTF-8 but 1 UTF-16 unit, so a length count would be off.
  const existing = "ä".repeat(MAX_PART_BYTES / 2 - 2) + "\n"; // MAX - 3 bytes

  it("fills a part exactly to the byte limit with multi-byte characters", () => {
    const { text, rest } = packLines(existing, ["é", "z"], MAX_PART_BYTES);
    expect(new TextEncoder().encode(text).length).toBe(MAX_PART_BYTES);
    expect(rest).toStrictEqual(["z"]);
  });

  it("counts bytes, not characters, at the limit", () => {
    const { rest } = packLines(existing, ["ää"], MAX_PART_BYTES);
    expect(rest).toStrictEqual(["ää"]);
  });
});
