// Runs `claude plugin validate plugin --strict` and accepts one warning: plugin.json has no
// version on purpose, so the commit SHA becomes the version and every push is an update.
// Anything else the validator counts, or output it doesn't recognise, fails (stop on doubt).
import { fileURLToPath } from "node:url";
import { captureClaude } from "./claude.mjs";

/** The line that opens the plugin-directory section, which `--strict` does not count. */
const DIRECTORY_SECTION = "Plugin directory checks";
// Each marker with the fallback the validator prints on a console without Unicode (Windows).
const WARNING_HEADER = ["⚠", "‼"];
const ERROR_HEADER = ["✘", "×"];
const ITEM = ["❯", ">"];
const VERSION_WARNING = "No version specified";
const WARNING_COUNT = /Found (\d+) warnings?:/;

/**
 * @param {string} output
 * @returns {string[]} the trimmed lines before the plugin-directory section
 */
function countedLines(output) {
  const lines = output.split(/\r?\n/).map((line) => line.trim());
  const end = lines.findIndex((line) => line.startsWith(DIRECTORY_SECTION));
  return end === -1 ? lines : lines.slice(0, end);
}

/**
 * @param {string} line
 * @param {string[]} markers
 * @returns {boolean}
 */
function startsWithAny(line, markers) {
  return markers.some((marker) => line.startsWith(marker));
}

/**
 * A warning is an item under a warning header, up to the blank line after the items; other items,
 * such as the hooks report, carry no verdict. Each group keeps the count its header states, so a
 * warning the parser missed shows as a mismatch; a header without a count states NaN.
 * @param {string[]} lines
 * @returns {{ errors: string[], groups: { stated: number, items: string[] }[] }}
 */
function markedLines(lines) {
  const errors = lines.filter((line) => startsWithAny(line, ERROR_HEADER));
  /** @type {{ stated: number, items: string[] }[]} */
  const groups = [];
  /** @type {{ stated: number, items: string[] } | undefined} */
  let group;
  for (const line of lines) {
    if (startsWithAny(line, WARNING_HEADER)) {
      const stated = WARNING_COUNT.exec(line)?.[1];
      group = { stated: stated === undefined ? NaN : Number(stated), items: [] };
      groups.push(group);
    } else if (line === "" && group !== undefined && group.items.length > 0) {
      group = undefined;
    } else if (group !== undefined && startsWithAny(line, ITEM)) {
      group.items.push(line);
    }
  }
  return { errors, groups };
}

/**
 * @param {number} exitCode
 * @param {string} output stdout followed by stderr
 * @returns {string[]} the problems; empty means pass
 */
export function findValidateProblems(exitCode, output) {
  if (exitCode === 0) return [];
  if (exitCode !== 1) return [`claude plugin validate exited ${String(exitCode)}`];
  const { errors, groups } = markedLines(countedLines(output));
  const warnings = groups.flatMap((group) => group.items);
  const countsAgree = groups.every((group) => group.items.length === group.stated);
  const onlyVersion =
    errors.length === 0 &&
    countsAgree &&
    warnings.length === 1 &&
    warnings[0]?.includes(VERSION_WARNING);
  return onlyVersion
    ? []
    : ["unexpected validator output: only the missing-version warning may fail --strict"];
}

/** @returns {number} */
function main() {
  const { code, output } = captureClaude(["plugin", "validate", "plugin", "--strict"]);
  process.stdout.write(output);
  const problems = findValidateProblems(code, output);
  if (problems.length > 0) {
    console.error(problems.map((p) => `plugin:validate: ${p}`).join("\n"));
    return 1;
  }
  console.log("plugin:validate: ok");
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
