// Fail-closed guard: every gating hook registered in plugin/hooks/register.ts must have a .catch handler.
// Gating events are those that can allow or deny a call (see docs/design/security-model.md, "Failure").
// A registration is a call to the `on` parameter of `register`: on(event, matcher?, hook).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const GATING_EVENTS = ["tool.call", "tool.check", "command.run", "agent.spawn"];
const REGISTRATION = /(?<![\w$.])on\(\s*["']([\w.]+)["']/g;

/**
 * Returns the index just after the parenthesis that closes the call opened at openIndex.
 * The count does not skip strings or comments, so an unbalanced parenthesis inside a string
 * or comment in a hook body would break it. The test on the real register.ts guards this.
 * @param {string} source
 * @param {number} openIndex
 * @returns {number}
 */
function callEnd(source, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source.charAt(i);
    if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i + 1;
  }
  return source.length;
}

/**
 * The catch-all command.run (no matcher) is exempt: it decides nothing, and in the engine its
 * .catch would answer in place of the gate-* hooks' own, which nest inside it.
 * @param {string} source
 * @param {RegExpExecArray} m
 * @returns {boolean}
 */
function isCatchAllCommand(source, m) {
  return m[1] === "command.run" && !/^\s*,\s*\{/.test(source.slice(m.index + m[0].length));
}

/**
 * Each gating registration must be followed directly by .catch( after its closing parenthesis.
 * @param {string} source
 * @returns {{ scanned: number, uncaught: string[] }}
 */
export function findUncaught(source) {
  const matches = [...source.matchAll(REGISTRATION)];
  const uncaught = matches
    .filter((m) => {
      const event = m[1] ?? "";
      if (!GATING_EVENTS.includes(event) || isCatchAllCommand(source, m)) return false;
      const end = callEnd(source, m.index + m[0].indexOf("("));
      return !/^\s*\.catch\(/.test(source.slice(end));
    })
    .map((m) => m[1] ?? "");
  return { scanned: matches.length, uncaught };
}

/**
 * @param {string} source
 * @returns {{ code: number, lines: string[] }}
 */
export function run(source) {
  const { scanned, uncaught } = findUncaught(source);
  if (scanned === 0) return { code: 1, lines: ["check:catch: no registrations found"] };
  if (uncaught.length > 0) {
    return {
      code: 1,
      lines: uncaught.map((event) => `check:catch: hook for "${event}" has no .catch handler`),
    };
  }
  return { code: 0, lines: [`check:catch: ok (${String(scanned)} registrations scanned)`] };
}

/** @returns {number} */
function main() {
  const { code, lines } = run(readFileSync("plugin/hooks/register.ts", "utf8"));
  const print = code === 0 ? console.log : console.error;
  print(lines.join("\n"));
  return code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
