# Step 1: `scripts/claude-version.mjs`, the repo-side version check

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) only. Follow `.claude/CLAUDE.md`: MCP tools for files and git, TDD (write `tests/claude-version.test.ts` first and see it fail), then the script. Run `npm run format`, then `npm run check`, and commit with `git_commit` and explicit `paths`. One commit.

## WHERE

- New: `scripts/claude-version.mjs` (JSDoc-typed ESM, like `scripts/lay-types.mjs`)
- New: `tests/claude-version.test.ts`

## WHAT

```js
/** @param {string | undefined} text @returns {[number, number, number] | undefined} */
export function parseVersion(text)

/** True when `version` parses and its core is at or above `floor`'s. @param {string} version @param {string} floor @returns {boolean} */
export function atLeast(version, floor)

/** The floor in an `engines` value: ">=X.Y.Z" exactly, else undefined. @param {unknown} engines @returns {string | undefined} */
export function floorOf(engines)

/** `floor` and `pin` are undefined when plugin.json or package.json could not be read or holds none. @param {string | undefined} have @param {string | undefined} floor @param {string | undefined} pin @returns {{ message: string | undefined, pause: boolean }} */
export function launcherVerdict(have, floor, pin)

/** @returns {number} 0 = no pause, 1 = pause */
function main()
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
```

## HOW

- `main` reads `plugin/.claude-plugin/plugin.json` and `package.json` with `readFileSync` + `JSON.parse` inside try/catch (a failed read gives `undefined`).
- The pin comes from `pinnedVersion` imported from `./lay-types.mjs` (reuse, no new reader).
- The installed version is `process.argv[2]`; `""` or absent means not found.
- Output goes to stdout with `console.log` (the launcher test reads stdout). The pause line itself stays in the launchers (Step 3).
- `scripts/*.mjs` is already a knip entry; nothing to register.

## ALGORITHM

```text
parseVersion: m = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(text ?? ""); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined
atLeast: a = parseVersion(version); b = parseVersion(floor); if !a or !b → false; compare a,b element by element; first difference decides; equal → true
floorOf: engines must be a non-null object; v = engines["claude-code"]; v must be a string matching /^>=(\d+\.\d+\.\d+)$/ → return group 1, else undefined
launcherVerdict: if floor undefined or pin undefined or parseVersion(pin) undefined → { UNREADABLE message, pause: true }
  if !have → { NOT_FOUND message, pause: true }
  if !atLeast(have, floor) → { UNSUPPORTED message, pause: true }
  if atLeast(have, pin) and have's core != pin's core → { NEWER note, pause: false }   (i.e. strictly above the pin)
  else → { message: undefined, pause: false }
main: floor = floorOf(plugin?.engines); pin = pinnedVersion(pkg ?? {}); v = launcherVerdict(argv[2], floor, pin); if v.message print it; return v.pause ? 1 : 0
  (main holds no decision: every outcome, the unreadable one included, comes from launcherVerdict and its table)
```

"Strictly above the pin" can be written as `!atLeast(pin, have)`.

## DATA

Messages (exact text; Step 3's launcher tests match them):

- NOT_FOUND: `WARNING: Claude Code not found. mode-gate needs ${floor} or newer. Fix: claude install ${pin}`
- UNSUPPORTED (below the floor or unparsable): `WARNING: Claude Code ${have} is not supported: mode-gate needs ${floor} or newer. Fix: claude install ${pin}`
- NEWER: `Note: Claude Code ${have} is newer than ${pin}, the version mode-gate is tested on.`
- UNREADABLE: `WARNING: cannot read the supported Claude Code versions from plugin.json and package.json.`

## Tests (`tests/claude-version.test.ts`, table-driven with `it.each`)

- `parseVersion`: `2.1.326` → `[2,1,326]`; `2.1.326-dev` and `2.1.326-dev.20260920.t101500.sha1a2b3c4` → `[2,1,326]`; `2.1`, `abc`, `2.1.326x`, `""`, `undefined` → `undefined`.
- `atLeast`: equal true; patch/minor/major above true; below false; numeric not lexicographic (`2.1.1000` ≥ `2.1.326` true, `2.1.99` ≥ `2.1.100` false); `-dev` compares by core; unparsable version false.
- `floorOf`: `{ "claude-code": ">=2.1.326" }` → `2.1.326`; `undefined`, `null`, `{}`, a number value, `>= 2.1.326`, `>=2.1`, `<2.1.326`, `>=2.1.326 <3.0.0`, `>=2.1.326 || >=3.0.0`, `2.1.326` → `undefined`.
- `launcherVerdict` with floor `2.1.326`, pin `2.1.332`: `undefined` and `""` → NOT_FOUND, pause; `2.1.300` and `abc` → UNSUPPORTED, pause; `2.1.326`, `2.1.330`, `2.1.332` → no message, no pause; `2.1.333` → NEWER, no pause. UNREADABLE rows (any `have`, e.g. `2.1.330`): floor `undefined` (plugin.json unreadable or no valid `engines`), pin `undefined` (package.json unreadable or no pin), pin `abc` (unparsable) → UNREADABLE, pause.

## Docs

None in this step: the script is not wired yet (Step 3 adds the CHANGELOG line).

## Commit

`feat(scripts): add claude-version.mjs to compare a Claude Code version with the floor and the pin`
Paths: `scripts/claude-version.mjs`, `tests/claude-version.test.ts`.
