import { describe, expect, it } from "vitest";
import { checkReport, statusText, withConfig } from "../plugin/hooks/commands";
import { loadConfig, METACHARACTER_WARNING } from "../plugin/hooks/config";
import type { Issue, LoadResult } from "../plugin/hooks/config";
import { failedResult, gitWrite, notSetUpResult, okResult } from "./commands-fixtures";
import { fakeDeps, USER_CONFIG } from "./config-fixtures";

const PATH = "/home/me/.config/mode-gate/config.json";

const text = (...parts: string[]): string => parts.join("\n");

const warning: Issue = {
  severity: "warning",
  source: "project",
  path: "profiles.x",
  message: "is a proposal",
};
const fileWarning: Issue = {
  severity: "warning",
  source: "user",
  path: "",
  message: "file has a BOM",
};
const broken: Issue = { severity: "error", source: "user", path: "", message: "invalid JSON" };
const badRule: Issue = {
  severity: "error",
  source: "user",
  path: "profiles.x.allow[0]",
  message: "unknown tool",
};

const review = { ...gitWrite, name: "review" };

// A failed result whose object still carries proposals: the report must not show them.
const failedWithProposals = (): LoadResult => {
  const withData = {
    ...failedResult({ errors: [broken, badRule], warnings: [warning], configPath: PATH }),
    proposals: { review },
  };
  return withData;
};

// A result without a user file whose config carries proposals: the report shows them.
const notSetUpWithProposals = (): LoadResult => {
  const base = notSetUpResult({ warnings: [fileWarning] });
  if (!base.ok) throw new Error("expected an ok result");
  return { ...base, config: { ...base.config, proposals: { review } } };
};

const rows: [string, LoadResult, string, number][] = [
  ["a valid config", okResult(), text(`Config: ${PATH} (valid)`, "Warnings: none"), 0],
  [
    "a valid config with proposals",
    okResult({ proposals: { review, other: { ...gitWrite, name: "other" } } }),
    text(`Config: ${PATH} (valid)`, "Warnings: none", "Proposals: review, other"),
    0,
  ],
  [
    "a valid config with warnings only",
    okResult({ warnings: [warning, fileWarning] }),
    text(
      `Config: ${PATH} (valid)`,
      "Warning: project profiles.x: is a proposal",
      "Warning: user: file has a BOM",
    ),
    0,
  ],
  [
    "an invalid config",
    failedWithProposals(),
    text(
      `Config: ${PATH} (failed)`,
      "Error: user: invalid JSON",
      "Error: user profiles.x.allow[0]: unknown tool",
      "Warning: project profiles.x: is a proposal",
    ),
    1,
  ],
  [
    "an invalid config without a path",
    failedResult({ errors: [broken] }),
    text("Config: unknown path (failed)", "Error: user: invalid JSON"),
    1,
  ],
  [
    "no user file",
    notSetUpResult(),
    text(`Config: ${PATH} (no file, native mode)`, "Warnings: none"),
    0,
  ],
  [
    "no user file, with warnings and proposals",
    notSetUpWithProposals(),
    text(
      `Config: ${PATH} (no file, native mode)`,
      "Warning: user: file has a BOM",
      "Repo profiles (switch on with /gate-on): review",
    ),
    0,
  ],
  [
    "a native user file",
    okResult({ base: "native", proposals: { review } }),
    text(
      `Config: ${PATH} (valid, native mode)`,
      "Warnings: none",
      "Repo profiles (switch on with /gate-on): review",
    ),
    0,
  ],
  [
    "a native user file with a clashing repo profile",
    okResult({ base: "native", proposals: { "git-write": gitWrite, review } }),
    text(
      `Config: ${PATH} (valid, native mode)`,
      "Warnings: none",
      "Repo profiles (switch on with /gate-on): review",
    ),
    0,
  ],
  [
    "a mod user file with a clashing proposal",
    okResult({ proposals: { "git-write": gitWrite, review } }),
    text(`Config: ${PATH} (valid)`, "Warnings: none", "Proposals: git-write, review"),
    0,
  ],
];

describe("checkReport", () => {
  it.each(rows)("reports %s", (_name, result, expected, exitCode) => {
    expect(checkReport(result)).toEqual({ text: expected, exitCode });
  });

  it.each(rows)("gives %s a whole exit code in 0-255", (_name, result) => {
    const { exitCode } = checkReport(result);
    expect(Number.isInteger(exitCode)).toBe(true);
    expect(exitCode).toBeGreaterThanOrEqual(0);
    expect(exitCode).toBeLessThanOrEqual(255);
  });
});

describe("the repo profile name clash in the reports", () => {
  const project = JSON.stringify({
    profiles: { "git-write": { description: "d" }, review: { description: "d" } },
  });
  const line =
    "Warning: project profiles.git-write: ignored: a user or built-in profile has this name";

  it("shows in /gate-check for a native load, without the clashing repo profile", async () => {
    const user = JSON.stringify({ base: "native" });
    const result = await loadConfig(
      fakeDeps({ [USER_CONFIG]: user, "/repo/.mode-gate.json": project }),
    );
    const check = checkReport(result).text.split("\n");
    expect(check).toContain(line);
    expect(check).toContain("Repo profiles (switch on with /gate-on): review");
  });
});

describe("the metacharacter warning in the reports", () => {
  const chained = { description: "d", allow: ["Bash(npm test && x)"] };

  it("shows in /gate-check and /gate-status for a user file", async () => {
    const user = JSON.stringify({ baseline: { allow: ["Bash(npm test && x)"] } });
    const result = await loadConfig(fakeDeps({ [USER_CONFIG]: user }));
    const line = `Warning: user baseline.allow[0]: ${METACHARACTER_WARNING}`;
    expect(checkReport(result).text.split("\n")).toContain(line);
    const status = statusText(withConfig({ active: [], started: true }, result), result.logDir);
    expect(status.split("\n")).toContain(line);
  });

  it("is among the proposal warnings for .mode-gate.json", async () => {
    const project = JSON.stringify({ profiles: { p: chained } });
    const result = await loadConfig(
      fakeDeps({ [USER_CONFIG]: "{}", "/repo/.mode-gate.json": project }),
    );
    expect(result.warnings).toContainEqual({
      severity: "warning",
      source: "project",
      path: "profiles.p.allow[0]",
      message: METACHARACTER_WARNING,
    });
  });
});
