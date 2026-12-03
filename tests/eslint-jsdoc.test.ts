import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, describe, expect, it } from "vitest";

// ESLint start-up takes longer than vitest's default 5 s.
const TIMEOUT = 30_000;

let eslint: ESLint;

beforeAll(() => {
  // Snippets are linted under paths that don't exist on disk, so type-aware parsing is off.
  eslint = new ESLint({
    cwd: process.cwd(),
    ruleFilter: ({ ruleId }) => ruleId.startsWith("jsdoc/"),
    overrideConfig: tseslint.configs.disableTypeChecked,
  });
}, TIMEOUT);

// A rule entry is a bare severity or an array that starts with it.
function severityOf(entry: unknown): unknown {
  return Array.isArray(entry) ? (entry as unknown[])[0] : entry;
}

// Severity of each jsdoc rule in a computed config; ESLint reports severities as numbers.
// Takes unknown: calculateConfigForFile returns Promise<any>, and an `any` argument to a typed
// parameter fails @typescript-eslint/no-unsafe-argument in `npm run lint`.
function jsdocSeverities(config: unknown): unknown[] {
  if (typeof config !== "object" || config === null || !("rules" in config)) return [];
  const { rules } = config;
  if (typeof rules !== "object" || rules === null) return [];
  return Object.entries(rules as Record<string, unknown>)
    .filter(([ruleId]) => ruleId.startsWith("jsdoc/"))
    .map(([, value]) => severityOf(value));
}

// Rule ids reported for a snippet linted as a file under plugin/hooks/. A message without a rule
// (a parse error) is kept, so a snippet that fails to parse cannot pass as clean.
async function reportedRules(snippet: string): Promise<string[]> {
  const [result] = await eslint.lintText(snippet, { filePath: "plugin/hooks/snippet.ts" });
  return (result?.messages ?? []).map(({ ruleId, message }) => ruleId ?? `no rule: ${message}`);
}

describe("jsdoc rule scope", () => {
  it(
    "turns the jsdoc rules on for plugin/hooks",
    async () => {
      const config: unknown = await eslint.calculateConfigForFile("plugin/hooks/x.ts");
      const severities = jsdocSeverities(config);
      expect(severities.length).toBeGreaterThan(0);
      expect(severities.every((severity) => severity === 0 || severity === 2)).toBe(true);
      const { rules } = config as { rules: Record<string, unknown> };
      expect(severityOf(rules["jsdoc/require-jsdoc"])).toBe(2);
    },
    TIMEOUT,
  );

  it.each(["scripts/x.mjs", "tests/x.test.ts", "plugin/tests/x.ts", "plugin/types/index.d.ts"])(
    "leaves the jsdoc rules off for %s",
    async (filePath) => {
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      expect(jsdocSeverities(config).every((severity) => severity === 0)).toBe(true);
    },
    TIMEOUT,
  );
});

const rows: [string, string, string | undefined][] = [
  [
    "function without doc",
    "export function twice(n: number): number { return n * 2; }",
    "jsdoc/require-jsdoc",
  ],
  ["type alias without doc", 'export type Mode = "a" | "b";', "jsdoc/require-jsdoc"],
  ["interface without doc", "export interface Shape { x: number }", "jsdoc/require-jsdoc"],
  ["arrow constant without doc", "export const run = (): number => 1;", "jsdoc/require-jsdoc"],
  ["plain constant without doc", "export const LIMIT = 3;", "jsdoc/require-jsdoc"],
  [
    "empty block above interface",
    "/** */\nexport interface Shape { x: number }",
    "jsdoc/require-description",
  ],
  ["empty block above constant", "/** */\nexport const LIMIT = 3;", "jsdoc/require-description"],
  [
    "empty block",
    "/** */\nexport function twice(n: number): number { return n * 2; }",
    "jsdoc/no-blank-blocks",
  ],
  [
    "PascalCase name restated",
    "/** Gate state. */\nexport interface GateState { active: string[] }",
    "jsdoc/informative-docs",
  ],
  [
    "camelCase name restated",
    "/** Load config. */\nexport function loadConfig(): number { return 1; }",
    "jsdoc/informative-docs",
  ],
  [
    "{type} on @param",
    "/**\n * Doubles a count.\n * @param {number} n The count to double.\n */\nexport function twice(n: number): number { return n * 2; }",
    "jsdoc/no-types",
  ],
  [
    "@type tag",
    '/**\n * Allowed modes.\n * @type {string[]}\n */\nexport const MODES = ["a"];',
    "jsdoc/check-tag-names",
  ],
  [
    "@typedef tag",
    "/**\n * Allowed shapes.\n * @typedef {object} Shape\n */\nexport interface Shape { x: number }",
    "jsdoc/check-tag-names",
  ],
  [
    "@param names a missing parameter",
    "/**\n * Doubles a count.\n * @param m The count to double.\n */\nexport function twice(n: number): number { return n * 2; }",
    "jsdoc/check-param-names",
  ],
  ["non-exported function without doc", "function helper(): number { return 1; }", undefined],
  [
    "documented export without tags",
    "/** Doubles a count for the retry budget. */\nexport function twice(n: number): number { return n * 2; }",
    undefined,
  ],
];

describe("jsdoc rules in plugin/hooks", () => {
  it.each(rows)(
    "%s",
    async (_name, snippet, expected) => {
      const rules = await reportedRules(snippet);
      if (expected === undefined) expect(rules).toEqual([]);
      else expect(rules).toContain(expected);
    },
    TIMEOUT,
  );
});
