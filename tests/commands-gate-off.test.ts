import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gateOff, withConfig } from "../plugin/hooks/commands";
import type { LoadResult } from "../plugin/hooks/config";
import {
  failedResult,
  gitWrite,
  notSetUpResult,
  okResult,
  refusedKinds,
} from "./commands-fixtures";

const USAGE = "Usage: /gate-off <profile>... | all";
const NOTHING = "Nothing switched off.";
const NOT_SET_UP = "Nothing is active (native mode, no user file).";

const config = okResult({
  profiles: {
    "git-write": gitWrite,
    review: { ...gitWrite, name: "review" },
    docs: { ...gitWrite, name: "docs" },
  },
});

const gate = (active: string[] = [], result: LoadResult = config) =>
  withConfig({ active, started: true }, result);

const off = (args: string, active: string[] = [], result: LoadResult = config) =>
  gateOff(gate(active, result), args, "composer");

const text = (...parts: string[]): string => parts.join("\n");

describe("gateOff: switching off", () => {
  it("prints the pinned /gate-off git-write output", () => {
    const pinned = readFileSync("tests/fixtures/readme-gate-off.txt", "utf8");
    const outcome = gateOff(gate(["git-write"], okResult()), "git-write", "composer");
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(pinned);
  });

  it("keeps the rest in switch-on order", () => {
    const outcome = off("git-write", ["review", "git-write", "docs"]);
    expect(outcome.gate.active).toStrictEqual(["review", "docs"]);
    expect(outcome.message).toBe(text("Switched off: git-write", "Active: review, docs"));
  });

  it("switches several off at once", () => {
    const outcome = off("docs review", ["review", "git-write", "docs"]);
    expect(outcome.gate.active).toStrictEqual(["git-write"]);
    expect(outcome.message).toBe(text("Switched off: docs, review", "Active: git-write"));
  });

  it("reports a known inactive name after the switched off ones", () => {
    const outcome = off("git-write review", ["review"]);
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(
      text("Switched off: review", "Not active: git-write", "Active: none"),
    );
  });

  it("is no error when only inactive names are given", () => {
    const outcome = off("git-write", ["review"]);
    expect(outcome.gate.active).toStrictEqual(["review"]);
    expect(outcome.message).toBe(text("Not active: git-write", "Active: review"));
  });

  it("switches off an active name the current config does not define", () => {
    const outcome = off("old", ["old", "review"]);
    expect(outcome.gate.active).toStrictEqual(["review"]);
    expect(outcome.message).toBe(text("Switched off: old", "Active: review"));
  });

  it("switches off active names after a failed config", () => {
    const failed = failedResult({
      errors: [{ severity: "error", source: "user", path: "", message: "broken" }],
    });
    const outcome = off("git-write", ["git-write"], failed);
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(text("Switched off: git-write", "Active: none"));
  });

  it("switches off active names when not set up", () => {
    const outcome = off("git-write", ["git-write"], notSetUpResult());
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(text("Switched off: git-write", "Active: none"));
  });

  it("keeps the rest of the gate", () => {
    const before = { ...gate(["review", "git-write"]), headless: false, logFailing: "disk full" };
    const outcome = gateOff(before, "review", "composer");
    expect(outcome.gate).toStrictEqual({ ...before, active: ["git-write"] });
  });
});

describe("gateOff: all", () => {
  it("clears every active profile", () => {
    const outcome = off("all", ["review", "git-write"]);
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(text("Switched off: review, git-write", "Active: none"));
  });

  it("says when nothing was active", () => {
    const outcome = off("all");
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toBe(text("Nothing was active", "Active: none"));
  });

  it.each(["all x", "x all", "all git-write"])("treats %j as a usage error", (args) => {
    const before = gate(["review"]);
    const outcome = gateOff(before, args, "composer");
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(text(USAGE, "Active: review"));
  });
});

describe("gateOff: errors change nothing", () => {
  const rows: [string, string, string[]][] = [
    ["an unknown name", "nope", ["Unknown: nope"]],
    ["constructor", "constructor", ["Unknown: constructor"]],
    ["__proto__", "__proto__", ["Unknown: __proto__"]],
    ["toString", "toString", ["Unknown: toString"]],
    ["baseline", "baseline", ["Unknown: baseline"]],
    ["an active name plus an unknown one", "review nope", ["Unknown: nope"]],
    ["several unknown names", "a git-write b", ["Unknown: a, b"]],
  ];

  it.each(rows)("reports %s", (_name, args, expected) => {
    const before = gate(["review"]);
    const outcome = gateOff(before, args, "composer");
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(text(...expected, "Active: review", NOTHING));
  });

  it("treats a defined name as unknown after a failed config", () => {
    const failed = failedResult({
      errors: [{ severity: "error", source: "user", path: "", message: "broken" }],
    });
    const before = gate([], failed);
    const outcome = gateOff(before, "git-write", "composer");
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(text("Unknown: git-write", "Active: none", NOTHING));
  });

  it.each(["", "   "])("prints usage and the active names for %j", (args) => {
    const before = gate(["review", "git-write"]);
    const outcome = gateOff(before, args, "composer");
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(text(USAGE, "Active: review, git-write"));
  });

  it("prints usage with none active", () => {
    expect(off("").message).toBe(text(USAGE, "Active: none"));
  });

  it.each(["", "git-write", "all"])(
    "says nothing is active without a user file, for %j",
    (args) => {
      const before = gate([], notSetUpResult());
      const outcome = gateOff(before, args, "composer");
      expect(outcome.gate).toBe(before);
      expect(outcome.message).toBe(NOT_SET_UP);
    },
  );
});

describe("gateOff: the origin check", () => {
  it.each(["composer", "bridge", "sdk"])("allows %s", (kind) => {
    const outcome = gateOff(gate(["review"]), "review", kind);
    expect(outcome.gate.active).toStrictEqual([]);
  });

  it.each(refusedKinds)("refuses %s", (kind) => {
    const before = gate(["review"]);
    const outcome = gateOff(before, "review", kind);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      `Not switched: /gate-off works only from the prompt (origin ${kind}). Nothing changed.`,
    );
  });

  it("refuses sdk in a headless run", () => {
    const before = withConfig({ active: ["review"], started: true, headless: true }, config);
    const outcome = gateOff(before, "review", "sdk");
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      "Not switched: /gate-off works only from the prompt (headless run). Nothing changed.",
    );
  });

  it("refuses before it reads the config", () => {
    const before = gate([], notSetUpResult());
    expect(gateOff(before, "", "channel").message).toBe(
      "Not switched: /gate-off works only from the prompt (origin channel). Nothing changed.",
    );
  });
});
