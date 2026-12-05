import { describe, expect, it } from "vitest";
import {
  failureText,
  modeOf,
  notSetUp,
  replaceConfig,
  reset,
  start,
  withConfig,
  withLogFailing,
} from "../plugin/hooks/commands";
import type { LoadResult } from "../plugin/hooks/config";
import type { BaseMode } from "../plugin/hooks/policy";
import {
  failedResult,
  fullGate,
  gitWrite,
  nativeGate,
  notSetUpResult,
  okResult,
} from "./commands-fixtures";

const failed = failedResult({
  errors: [{ severity: "error", source: "user", path: "", message: "broken" }],
});

const withStart = okResult({ startProfiles: ["git-write"] });

describe("start: the first start", () => {
  it.each([true, false])("sets exactly config, active, started and headless %s", (headless) => {
    const config = okResult();
    const gate = start(undefined, config, headless);
    expect(gate).toStrictEqual({ config, active: [], started: true, headless });
    expect(Object.keys(gate).sort()).toStrictEqual(["active", "config", "headless", "started"]);
  });

  it.each([true, false])("sets versionOk %s when given", (versionOk) => {
    const config = okResult();
    const gate = start(undefined, config, false, versionOk);
    expect(gate).toStrictEqual({ config, active: [], started: true, headless: false, versionOk });
    expect(Object.keys(gate).sort()).toStrictEqual([
      "active",
      "config",
      "headless",
      "started",
      "versionOk",
    ]);
  });

  it("sets only headless after a rejected load", () => {
    expect(start(undefined, undefined, true)).toStrictEqual({
      active: [],
      started: false,
      headless: true,
    });
  });

  it("sets headless and versionOk after a rejected load", () => {
    expect(start(undefined, undefined, true, false)).toStrictEqual({
      active: [],
      started: false,
      headless: true,
      versionOk: false,
    });
  });

  const completing: [string, LoadResult][] = [
    ["a failed load", failed],
    ["a not-set-up load", notSetUpResult()],
  ];

  it.each(completing)("completes with %s", (_name, config) => {
    const gate = start(undefined, config, false);
    expect(gate.started).toBe(true);
    expect(gate.config).toBe(config);
  });

  it("completes a lazily loaded gate and replaces its config", () => {
    const lazy = withConfig(undefined, failed);
    const config = okResult();
    expect(start(lazy, config, true)).toStrictEqual({
      config,
      active: [],
      started: true,
      headless: true,
    });
  });

  it("switches the start profiles on, as a copy", () => {
    const gate = start(undefined, withStart, false);
    expect(gate).toStrictEqual({
      config: withStart,
      active: ["git-write"],
      started: true,
      headless: false,
    });
    expect(gate.active).not.toBe(withStart.startProfiles);
  });

  it("switches the start profiles of a no-file load on", () => {
    const config = notSetUpResult({
      profiles: { "git-write": gitWrite },
      startProfiles: ["git-write"],
    });
    expect(start(undefined, config, false).active).toStrictEqual(["git-write"]);
  });

  it("switches the start profiles on for a lazily loaded gate", () => {
    const lazy = withConfig(undefined, okResult());
    expect(lazy.started).toBe(false);
    expect(start(lazy, withStart, true).active).toStrictEqual(["git-write"]);
  });
});

describe("start: a hot reload", () => {
  it("keeps the active list, even with start profiles", () => {
    const before = fullGate({ active: [] });
    expect(start(before, withStart, false)).toStrictEqual(before);
  });

  it("keeps the state and the old config, and updates headless", () => {
    const before = fullGate({ headless: false });
    const after = start(before, okResult({ profiles: {} }), true);
    expect(after).toStrictEqual({ ...before, headless: true });
    expect(after.config).toBe(before.config);
  });

  it("updates headless after a rejected reload", () => {
    const before = fullGate({ headless: true });
    expect(start(before, undefined, false)).toStrictEqual({ ...before, headless: false });
  });

  it("updates versionOk when given and keeps the rest", () => {
    const before = fullGate({ versionOk: false });
    expect(start(before, okResult(), true, true)).toStrictEqual({
      ...before,
      headless: true,
      versionOk: true,
    });
  });

  it("keeps versionOk when the start gives none", () => {
    const before = fullGate({ versionOk: true });
    expect(start(before, undefined, true)).toStrictEqual({ ...before, headless: true });
  });
});

describe("reset", () => {
  it("keeps only logFailing and headless from a full state", () => {
    const gate = reset(fullGate({ logFailing: true, headless: true }));
    expect(gate).toStrictEqual({ active: [], started: true, logFailing: true, headless: true });
    expect(Object.keys(gate).sort()).toStrictEqual(["active", "headless", "logFailing", "started"]);
  });

  it("keeps false values", () => {
    expect(reset(fullGate({ logFailing: false, headless: false }))).toStrictEqual({
      active: [],
      started: true,
      logFailing: false,
      headless: false,
    });
  });

  it.each([true, false])("keeps versionOk %s", (versionOk) => {
    const gate = reset(fullGate({ logFailing: true, headless: true, versionOk }));
    expect(gate).toStrictEqual({
      active: [],
      started: true,
      logFailing: true,
      headless: true,
      versionOk,
    });
    expect(Object.keys(gate).sort()).toStrictEqual([
      "active",
      "headless",
      "logFailing",
      "started",
      "versionOk",
    ]);
  });

  it("starts a fresh state from undefined", () => {
    const gate = reset(undefined);
    expect(gate).toStrictEqual({ active: [], started: true });
    expect(Object.keys(gate).sort()).toStrictEqual(["active", "started"]);
  });

  it("starts a fresh state from one that was never started", () => {
    expect(reset({ active: ["git-write"], started: false })).toStrictEqual({
      active: [],
      started: true,
    });
  });
});

describe("withConfig", () => {
  it("sets the config on an absent gate and leaves it unstarted", () => {
    const config = okResult();
    const gate = withConfig(undefined, config);
    expect(gate).toStrictEqual({ active: [], started: false, config });
    expect(Object.keys(gate)).not.toContain("headless");
  });

  it("sets the config on a gate without one and keeps the rest", () => {
    const config = okResult();
    const before = { active: ["git-write"], started: true, headless: true };
    expect(withConfig(before, config)).toStrictEqual({ ...before, config });
  });

  it("never overwrites a stored config", () => {
    const stored = okResult({ profiles: { "git-write": gitWrite } });
    const before = fullGate({ config: stored });
    const gate = withConfig(before, failed);
    expect(gate.config).toBe(stored);
    expect(gate).toStrictEqual(before);
  });

  it("returns a loaded gate as the same object, so the writer can skip it", () => {
    const before = fullGate({ config: okResult() });
    expect(withConfig(before, failed)).toBe(before);
  });

  it.each([true, false])("never changes started %s", (started) => {
    expect(withConfig({ active: [], started }, okResult()).started).toBe(started);
  });
});

describe("replaceConfig", () => {
  it("sets the config on an absent gate and leaves it unstarted", () => {
    const config = okResult();
    expect(replaceConfig(undefined, config)).toStrictEqual({ active: [], started: false, config });
  });

  it("replaces a stored not-set-up config and keeps every other key", () => {
    const before = fullGate({ config: notSetUpResult(), headless: true, versionOk: true });
    const config = okResult({ profiles: { "git-write": gitWrite } });
    const gate = replaceConfig(before, config);
    expect(gate).toStrictEqual({ ...before, config });
    expect(gate.config).toBe(config);
  });

  it("returns a new object even for the same config, so the writer stores it", () => {
    const config = okResult();
    const before = fullGate({ config });
    const gate = replaceConfig(before, config);
    expect(gate).not.toBe(before);
    expect(gate).toStrictEqual(before);
  });

  it("drops the repo-profile snapshots and their active names, keeping other names", () => {
    const before = nativeGate({ active: ["git-write", "repo-push"], headless: false });
    const config = okResult();
    const gate = replaceConfig(before, config);
    expect(gate).toStrictEqual({ active: ["git-write"], started: true, headless: false, config });
    expect("repoProfiles" in gate).toBe(false);
  });
});

describe("withLogFailing", () => {
  it("clearing a gate without the flag returns the same object", () => {
    const before = { active: ["git-write"], started: true };
    expect(withLogFailing(before, false)).toBe(before);
  });

  it("clearing a gate flagged false returns the same object", () => {
    const before = fullGate({ logFailing: false });
    expect(withLogFailing(before, false)).toBe(before);
  });

  it("clears a set flag to false", () => {
    const before = fullGate({ logFailing: true });
    expect(withLogFailing(before, false)).toStrictEqual({ ...before, logFailing: false });
  });

  it("sets the flag on an unflagged gate", () => {
    const before = fullGate({ logFailing: false });
    expect(withLogFailing(before, true)).toStrictEqual({ ...before, logFailing: true });
  });

  it("returns a gate already flagged as the same object", () => {
    const before = fullGate({ logFailing: true });
    expect(withLogFailing(before, true)).toBe(before);
  });

  it("starts from a fresh state when there is no gate", () => {
    expect(withLogFailing(undefined, true)).toStrictEqual({
      active: [],
      started: false,
      logFailing: true,
    });
  });

  it("keeps the flag through reset", () => {
    expect(reset(withLogFailing(fullGate({ logFailing: false }), true)).logFailing).toBe(true);
  });
});

describe("notSetUp", () => {
  const rows: [string, LoadResult, boolean][] = [
    ["a not-set-up load", notSetUpResult(), true],
    ["an ok load", okResult(), false],
    ["a failed load", failed, false],
  ];

  it.each(rows)("reads %s as %s", (_name, result, expected) => {
    expect(notSetUp(result)).toBe(expected);
  });
});

describe("modeOf", () => {
  const nativeFile = { ...okResult(), base: "native" } as LoadResult;
  // A config stored before the base key existed.
  const stale = Object.fromEntries(
    Object.entries(okResult()).filter(([key]) => key !== "base"),
  ) as unknown as LoadResult;
  const rows: [string, LoadResult, BaseMode][] = [
    ["a native ok load", nativeFile, "native"],
    ["a no-file load", notSetUpResult(), "native"],
    ["a mod ok load", okResult(), "mod"],
    ["a failed load", failed, "mod"],
    ["an ok load stored without base", stale, "mod"],
  ];

  it.each(rows)("reads %s as %s", (_name, result, expected) => {
    expect(modeOf(result)).toBe(expected);
  });
});

describe("headless", () => {
  it("is set by start only", () => {
    expect(Object.keys(reset(undefined))).not.toContain("headless");
    expect(Object.keys(withConfig(undefined, okResult()))).not.toContain("headless");
  });
});

describe("failureText", () => {
  it("names the command and says nothing changed", () => {
    expect(failureText("gate-on")).toBe("mode-gate: /gate-on failed, nothing changed.");
  });
});
