import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BASH_METACHARACTERS } from "../plugin/hooks/policy";
import { findDocProblems } from "../scripts/check-docs.mjs";

// Which doc shows which fixture; later moves edit only this list and the two files below.
const EXAMPLES: readonly (readonly [file: string, fixture: string])[] = [
  ["README.md", "gate-status-native"],
  ["docs/guide/commands.md", "gate-on"],
  ["docs/guide/commands.md", "gate-off"],
  ["docs/guide/commands.md", "gate-status"],
  ["docs/guide/commands.md", "gate-why"],
  ["docs/guide/commands.md", "gate-explain-bash"],
  ["docs/guide/commands.md", "gate-explain-json"],
  ["docs/guide/commands.md", "gate-explain-agent"],
];
const SCRIPTS_FILE = "SECURITY.md";
const METACHARACTERS_FILE = "docs/guide/configuration.md";

/** A doc file's text with CR removed. */
function doc(file: string): string {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- file comes from the fixed EXAMPLES list and file constants
  return readFileSync(file, "utf8").replaceAll("\r", "");
}

/** The text between `<!-- name -->` and `<!-- /name -->` in `file`; throws naming the file when a marker is missing. */
function between(file: string, name: string): string {
  const text = doc(file);
  const i = text.indexOf(`<!-- ${name} -->`);
  const j = text.indexOf(`<!-- /${name} -->`);
  if (i < 0 || j < i) throw new Error(`${file} has no ${name} block`);
  return text.slice(i, j);
}

function readmeScripts(): string[] {
  return [...between(SCRIPTS_FILE, "readme-scripts").matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? "");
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
  const rows = between(METACHARACTERS_FILE, "readme-metacharacters")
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

describe("docs examples", () => {
  it.each(EXAMPLES)("%s shows the %s fixture", (file, name) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- name comes from the fixed EXAMPLES list
    const fixture = readFileSync(`tests/fixtures/readme-${name}.txt`, "utf8");
    expect(doc(file)).toContain("```text\n" + fixture + "\n```");
  });

  it("the docs list the example baseline's npm run scripts", () => {
    expect(readmeScripts()).toEqual(exampleScripts());
  });

  it("the docs' metacharacter table matches BASH_METACHARACTERS", () => {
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
