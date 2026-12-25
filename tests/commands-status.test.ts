import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { statusText, withConfig } from "../plugin/hooks/commands";
import type { GateState } from "../plugin/hooks/commands";
import { loadConfig } from "../plugin/hooks/config";
import type { Issue, LoadResult } from "../plugin/hooks/config";
import { failedResult, gitWrite, notSetUpResult, okResult } from "./commands-fixtures";
import { fakeDeps, USER_CONFIG } from "./config-fixtures";

const PATH = "/home/me/.config/mode-gate/config.json";
const BASELINE = "Baseline: 3 allow, 1 ask, 1 deny rules";
const LOADED = `Config: ${PATH} (loaded)`;
const NO_WARNINGS = "Warnings: none";
const NATIVE_BASE = "Base: native (Claude Code's own permissions; no baseline)";
const EMPTY = { name: "baseline", allow: [], ask: [], deny: [] };

const config = okResult({
  profiles: {
    "git-write": gitWrite,
    review: { ...gitWrite, name: "review", description: "Review only" },
  },
});

const nativeFile = okResult({ base: "native", baseline: EMPTY });

const LOG = "/repo/logs/tool-calls-2026-10-09-s1.jsonl";
const LOG_ON = `Log: on, ${LOG}`;

const status = (
  active: string[] = [],
  result: LoadResult = config,
  extra: Partial<GateState> = {},
  log = LOG,
): string => statusText(withConfig({ active, started: true, ...extra }, result), log);

// Every /gate-status text ends with the Log line; while writes succeed it is LOG_ON.
const text = (...parts: string[]): string => [...parts, LOG_ON].join("\n");

const broken: Issue = { severity: "error", source: "user", path: "", message: "invalid JSON" };
const badRule: Issue = {
  severity: "error",
  source: "user",
  path: "profiles.x.allow[0]",
  message: "unknown tool",
};

describe("statusText: active profiles", () => {
  it("prints the pinned /gate-status output", () => {
    const pinned = readFileSync("tests/fixtures/readme-gate-status.txt", "utf8");
    const log = "/home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl";
    expect(status(["git-write"], okResult(), {}, log)).toBe(pinned);
  });

  it("prints the pinned native /gate-status output", () => {
    const pinned = readFileSync("tests/fixtures/readme-gate-status-native.txt", "utf8");
    const log = "/home/me/.claude/mode-gate/logs/tool-calls-2026-10-09-s1.jsonl";
    expect(status([], notSetUpResult(), {}, log)).toBe(pinned);
  });

  it("lists several active profiles in switch-on order", () => {
    expect(status(["review", "git-write"])).toBe(
      text(
        BASELINE,
        "Active profiles: review (Review only), git-write (Commit and push with git)",
        LOADED,
        NO_WARNINGS,
      ),
    );
  });

  it("says none when nothing is active", () => {
    expect(status()).toBe(text(BASELINE, "Active profiles: none", LOADED, NO_WARNINGS));
  });

  it.each(["old", "constructor", "__proto__"])("shows %s as not defined", (name) => {
    expect(status([name])).toBe(
      text(BASELINE, `Active profiles: ${name} (not defined)`, LOADED, NO_WARNINGS),
    );
  });
});

describe("statusText: config state", () => {
  it("shows a failed config with its errors", () => {
    const failed = failedResult({ errors: [broken, badRule], configPath: PATH });
    expect(status(["git-write"], failed)).toBe(
      text(
        "Baseline: empty (config failed)",
        "Active profiles: git-write (not defined)",
        `Config: ${PATH} (failed)`,
        "Error: user: invalid JSON",
        "Error: user profiles.x.allow[0]: unknown tool",
        NO_WARNINGS,
      ),
    );
  });

  it("shows an unknown path when the failed config has none", () => {
    const failed = failedResult({ errors: [broken] });
    expect(status([], failed)).toBe(
      text(
        "Baseline: empty (config failed)",
        "Active profiles: none",
        "Config: unknown path (failed)",
        "Error: user: invalid JSON",
        NO_WARNINGS,
      ),
    );
  });

  it("shows native mode without a user file", () => {
    expect(status([], notSetUpResult())).toBe(
      text(
        NATIVE_BASE,
        "Active profiles: none",
        `Config: ${PATH} (no file, native mode)`,
        NO_WARNINGS,
      ),
    );
  });

  it("shows native mode for a native user file", () => {
    expect(status(["git-write"], nativeFile)).toBe(
      text(
        NATIVE_BASE,
        "Active profiles: git-write (Commit and push with git)",
        `Config: ${PATH} (loaded, native mode)`,
        NO_WARNINGS,
      ),
    );
  });

  it("keeps the baseline line for a mod user file", () => {
    expect(status([], config)).toBe(text(BASELINE, "Active profiles: none", LOADED, NO_WARNINGS));
  });
});

describe("statusText: warnings", () => {
  const rows: [string, Issue, string][] = [
    [
      "a warning with a path",
      { severity: "warning", source: "project", path: "profiles.x", message: "is a proposal" },
      "Warning: project profiles.x: is a proposal",
    ],
    [
      "a file-level warning",
      { severity: "warning", source: "user", path: "", message: "file has a BOM" },
      "Warning: user: file has a BOM",
    ],
    [
      "an unknown MODE_GATE_PROFILES name",
      {
        severity: "warning",
        source: "env",
        path: "env.MODE_GATE_PROFILES",
        message: "unknown profile `nope`",
      },
      "Warning: env env.MODE_GATE_PROFILES: unknown profile `nope`",
    ],
  ];

  it.each(rows)("renders %s", (_name, issue, expected) => {
    expect(status([], okResult({ warnings: [issue] }))).toBe(
      text(BASELINE, "Active profiles: none", LOADED, expected),
    );
  });

  it("shows the repo profile name clash of a stored native load", async () => {
    const project = JSON.stringify({ profiles: { "git-write": { description: "d" } } });
    const user = JSON.stringify({ base: "native" });
    const result = await loadConfig(
      fakeDeps({ [USER_CONFIG]: user, "/repo/.mode-gate.json": project }),
    );
    expect(status([], result).split("\n")).toContain(
      "Warning: project profiles.git-write: ignored: a user or built-in profile has this name",
    );
  });

  it("lists warnings after the errors of a failed config", () => {
    const warning = rows[0]?.[1];
    if (warning === undefined) throw new Error("missing row");
    const failed = failedResult({ errors: [broken], warnings: [warning], configPath: PATH });
    expect(status([], failed)).toBe(
      text(
        "Baseline: empty (config failed)",
        "Active profiles: none",
        `Config: ${PATH} (failed)`,
        "Error: user: invalid JSON",
        "Warning: project profiles.x: is a proposal",
      ),
    );
  });
});

describe("statusText: the Log line", () => {
  const lastLine = (output: string): string | undefined => output.split("\n").at(-1);

  it("shows the log as on with its path while writes succeed", () => {
    expect(lastLine(status([], config, {}, "/logs/tool-calls.jsonl"))).toBe(
      "Log: on, /logs/tool-calls.jsonl",
    );
  });

  it("shows the reason and the path while writes fail", () => {
    expect(lastLine(status([], config, { logFailing: "disk full" }))).toBe(
      `Log: failing (disk full), ${LOG}`,
    );
  });

  it("shows the folder when the caller passes it", () => {
    expect(lastLine(status([], config, {}, "/repo/logs"))).toBe("Log: on, /repo/logs");
  });

  it.each([
    ["writes succeed", {}],
    ["a reason is stored", { logFailing: "disk full" }],
  ])("shows no home folder without a log folder, even when %s", (_name, extra) => {
    const noHome: LoadResult = { ...config, logDir: "" };
    expect(lastLine(status([], noHome, extra, ""))).toBe("Log: failing (no home folder)");
  });

  it("keeps the other lines before it", () => {
    const output = status([], config, { logFailing: "disk full" });
    expect(output.split("\n")).toStrictEqual([
      BASELINE,
      "Active profiles: none",
      LOADED,
      NO_WARNINGS,
      `Log: failing (disk full), ${LOG}`,
    ]);
  });
});
