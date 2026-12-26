import { describe, expect, it } from "vitest";
import { capturedResult } from "../scripts/claude.mjs";
import { findValidateProblems } from "../scripts/plugin-validate.mjs";

// Short pieces of the real `claude plugin validate plugin --strict` output.
const HEADER = "Validating plugin manifest: C:\\repo\\plugin\\.claude-plugin\\plugin.json";
const versionWarning = (count = 1) =>
  [
    `⚠ Found ${String(count)} warning${count === 1 ? "" : "s"}:`,
    "",
    '  ❯ version: No version specified. Consider adding a version following semver (e.g., "1.0.0")',
  ].join("\n");
const INFO = "\n  ❯ types ./types/index.d.ts declares state: mode-gate.gate";
const DIRECTORY = [
  "",
  "Plugin directory checks for C:\\repo\\plugin. The plugin directory is the catalog that plugins are submitted to; this is a subset of what it runs.",
  "",
  "⚠ Found 1 plugin directory warning:",
  "",
  "  ❯ .claude-plugin/plugin.json icon: No icon (ICON_MISSING). No icon found in the plugin.",
  "",
  "These plugin directory checks do not change the result below.",
  "",
  "✘ Validation failed (--strict treats warnings as errors)",
].join("\n");
/** The same output as a console without Unicode prints it (the validator's fallback symbols). */
const fallback = (output: string) =>
  output.replaceAll("⚠", "‼").replaceAll("✘", "×").replaceAll("❯", ">");
const UNEXPECTED = [
  "unexpected validator output: only the missing-version warning may fail --strict",
];

describe("findValidateProblems", () => {
  it.each([
    { name: "exit 0 passes", code: 0, output: `${HEADER}\n\n✔ Validation passed`, expected: [] },
    { name: "the version warning alone passes", code: 1, output: versionWarning(), expected: [] },
    {
      name: "unmarked lines before the directory section are ignored",
      code: 1,
      output: `${HEADER}\n\n${versionWarning()}\n${INFO}\n\nProvides:\n\n  ❯ modules: hooks/register.ts`,
      expected: [],
    },
    {
      name: "the icon warning inside the directory section is not counted",
      code: 1,
      output: `${HEADER}\n\n${versionWarning()}\n${INFO}\n${DIRECTORY}`,
      expected: [],
    },
    {
      name: "the version warning in fallback symbols passes",
      code: 1,
      output: fallback(`${HEADER}\n\n${versionWarning()}\n${INFO}\n${DIRECTORY}`),
      expected: [],
    },
    {
      name: "another counted warning in fallback symbols fails",
      code: 1,
      output: fallback(`${versionWarning(2)}\n  ❯ description: Description is short\n${INFO}`),
      expected: UNEXPECTED,
    },
    {
      name: "an error in fallback symbols fails",
      code: 1,
      output: fallback(`✘ Found 1 error:\n\n  ❯ name: Required\n\n${versionWarning()}`),
      expected: UNEXPECTED,
    },
    {
      name: "another counted warning fails",
      code: 1,
      output: `${versionWarning(2)}\n  ❯ description: Description is short\n${INFO}`,
      expected: UNEXPECTED,
    },
    {
      name: "an error fails",
      code: 1,
      output: `${HEADER}\n\n✘ Found 1 error:\n\n  ❯ version: Invalid input: expected string, received number\n${INFO}\n${DIRECTORY}`,
      expected: UNEXPECTED,
    },
    {
      name: "an error next to the version warning fails",
      code: 1,
      output: `✘ Found 1 error:\n\n  ❯ name: Required\n\n${versionWarning()}`,
      expected: UNEXPECTED,
    },
    {
      name: "unrecognised output fails",
      code: 1,
      output: "something went wrong",
      expected: UNEXPECTED,
    },
    {
      name: "a header count above the warnings read fails",
      code: 1,
      output: `${HEADER}\n\n${versionWarning(2)}\n${INFO}\n${DIRECTORY}`,
      expected: UNEXPECTED,
    },
    {
      name: "a warning header without a count fails",
      code: 1,
      output: versionWarning().replace("Found 1 warning:", "Warnings:"),
      expected: UNEXPECTED,
    },
    {
      name: "a warning that is not the version warning fails",
      code: 1,
      output: "⚠ Found 1 warning:\n\n  ❯ description: Description is short",
      expected: UNEXPECTED,
    },
    {
      name: "the version text without the warning marker fails",
      code: 1,
      output: "  ❯ version: No version specified.",
      expected: UNEXPECTED,
    },
    {
      name: "the version warning only inside the directory section fails",
      code: 1,
      output: `${HEADER}\n${DIRECTORY}\n${versionWarning()}`,
      expected: UNEXPECTED,
    },
    {
      name: "an exit code other than 0 or 1 fails",
      code: 2,
      output: versionWarning(),
      expected: ["claude plugin validate exited 2"],
    },
  ])("$name", ({ code, output, expected }) => {
    expect(findValidateProblems(code, output)).toEqual(expected);
  });
});

describe("a captured run", () => {
  const run = (status: number | null, signal: NodeJS.Signals | null = null) =>
    capturedResult({ status, signal, stdout: versionWarning(), stderr: "" });

  it("with exit 1 and the version warning alone passes", () => {
    const { code, output } = run(1);
    expect(findValidateProblems(code, output)).toEqual([]);
  });

  it("ended by a signal fails, even with the version warning alone", () => {
    const { code, output } = run(null, "SIGTERM");
    expect(findValidateProblems(code, output)).not.toEqual([]);
  });

  it("with an error and no status fails", () => {
    const result = { status: null, signal: null, stdout: "", stderr: "", error: new Error("x") };
    const { code, output } = capturedResult(result);
    expect(findValidateProblems(code, output)).not.toEqual([]);
  });
});
