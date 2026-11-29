import { describe, expect, it } from "vitest";
import { checkReport } from "../plugin/hooks/commands";
import type { Issue, LoadResult } from "../plugin/hooks/config";
import { failedResult, gitWrite, notSetUpResult, okResult } from "./commands-fixtures";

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

// A not-set-up result whose config carries proposals: the report must not show them.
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
    "a config that is not set up",
    notSetUpResult(),
    `Config: ${PATH} (not set up — run /gate-setup)`,
    0,
  ],
  [
    "a config that is not set up, with warnings and proposals data",
    notSetUpWithProposals(),
    text(`Config: ${PATH} (not set up — run /gate-setup)`, "Warning: user: file has a BOM"),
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
