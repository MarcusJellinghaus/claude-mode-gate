import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BASH_METACHARACTERS } from "../plugin/hooks/policy";
import { findDocProblems } from "../scripts/check-docs.mjs";

const readme = readFileSync("README.md", "utf8").replaceAll("\r", "");

const EXAMPLES: readonly string[] = [
  "gate-on",
  "gate-off",
  "gate-status",
  "gate-why",
  "gate-explain-bash",
  "gate-explain-json",
  "gate-explain-agent",
];

/** The text between `<!-- name -->` and `<!-- /name -->`; throws when a marker is missing. */
function between(text: string, name: string): string {
  const i = text.indexOf(`<!-- ${name} -->`);
  const j = text.indexOf(`<!-- /${name} -->`);
  if (i < 0 || j < i) throw new Error(`README has no ${name} block`);
  return text.slice(i, j);
}

function readmeScripts(): string[] {
  return [...between(readme, "readme-scripts").matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? "");
}

function exampleScripts(): string[] {
  const config = JSON.parse(readFileSync("examples/config.json", "utf8")) as {
    baseline: { allow: string[] };
  };
  return config.baseline.allow
    .filter((r) => r.startsWith("Bash(npm run "))
    .map((r) => r.slice(5, -1));
}

function tableCharacters(): string[] {
  const rows = between(readme, "readme-metacharacters")
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2);
  return rows.map((row) => {
    // A `|` escaped as `\|` belongs to the cell, so only unescaped pipes split.
    const cell = (row.split(/(?<!\\)\|/)[1] ?? "").trim();
    if (cell === "newline") return "\n";
    return cell.replaceAll("\\|", "|").replace(/^`+ ?/, "").replace(/ ?`+$/, "");
  });
}

describe("README examples", () => {
  it.each(EXAMPLES)("README shows the %s fixture", (name) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- name comes from the fixed EXAMPLES list
    const fixture = readFileSync(`tests/fixtures/readme-${name}.txt`, "utf8");
    expect(readme).toContain("```text\n" + fixture + "\n```");
  });

  it("README lists the example baseline's npm run scripts", () => {
    expect(readmeScripts()).toEqual(exampleScripts());
  });

  it("README's metacharacter table matches BASH_METACHARACTERS", () => {
    expect(tableCharacters()).toEqual([...BASH_METACHARACTERS]);
  });

  it("docs pass the release check", () => {
    expect(
      findDocProblems({
        exists: existsSync,
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from check-docs' fixed list of required docs
        read: (f) => readFileSync(f, "utf8"),
        release: true,
      }),
    ).toEqual([]);
  });
});
