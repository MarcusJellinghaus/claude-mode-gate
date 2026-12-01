# Step 1: `check:catch` matches the real `on(event, matcher?, hook)` shape

See `pr_info/steps/summary.md` and issue #14, section "`check:catch` (first commit)". This must be the first commit, so the tool hooks are checked from their own first commit onwards.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_1.md`). Implement only this step, test first: rewrite `tests/check-gating-catch.test.ts` for the `on(` registration shape, watch the new rows fail, then change `scripts/check-gating-catch.mjs` until they pass. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `fix(scripts): check:catch matches on(event, matcher?, hook) registrations`.

## WHERE

- `scripts/check-gating-catch.mjs` (modify)
- `tests/check-gating-catch.test.ts` (rewrite the rows)

## WHAT

```js
const GATING_EVENTS = ["tool.call", "tool.check", "command.run", "agent.spawn"];
const REGISTRATION = /(?<![\w$.])on\(\s*["']([\w.]+)["']/g;

/** @param {string} source  @returns {{ scanned: number, uncaught: string[] }} */
export function findUncaught(source)

/** @param {string} source  @returns {{ code: number, lines: string[] }} */
export function run(source)

function main()   // not exported: reads plugin/hooks/register.ts, prints run()'s lines, returns code
```

Keep the existing JSDoc typing (no `.d.mts`).

## HOW

- `findUncaught` uses a small helper, `callEnd(source, openIndex)`. It returns the index just after the parenthesis that closes the `on(` call.
- Write a comment on `callEnd`: the count does not skip strings or comments, so an unbalanced parenthesis inside a string or comment in a hook body would break it. The real `register.ts` row guards this.
- `main()` keeps the main guard (`process.argv[1] === fileURLToPath(import.meta.url)`) and calls `process.exit(main())`.

## ALGORITHM

```text
for each REGISTRATION match m (event, index of "on(")
  end = callEnd(source, index of "(")        // depth counter over "(" and ")"
  rest = source.slice(end)
  caught = /^\s*\.catch\(/.test(rest)
  if event in GATING_EVENTS and not caught -> uncaught.push(event)
run: scanned === 0 -> code 1, "check:catch: no registrations found"; uncaught -> code 1, one line each; else code 0, "check:catch: ok (N registrations scanned)"
```

## DATA

- `findUncaught` returns `{ scanned, uncaught }`, where `scanned` counts every matched registration, gating or not.
- `run` returns `{ code: 0 | 1, lines: string[] }`.

## Tests (`tests/check-gating-catch.test.ts`)

- `on("tool.call", h)` without `.catch` is reported; with `.catch(…)` it passes.
- `on("command.run", { command: "x" }, h)` is matched (counted, and reported when uncaught).
- `on("agent.spawn", h)` without `.catch` is reported.
- `on("session.start", h)` without `.catch` is counted and not reported. `prompt.submit` is no longer a gating event.
- `$.on("tool.call", h)` and `addon("tool.call", h)` are not counted.
- `.catch(` after spaces or a line break counts (`)\n  .catch(`).
- An inner `.catch(` inside the hook body does not satisfy the rule, for example `on("tool.call", async () => { await p.catch(() => 1); })` with no outer `.catch`.
- Single quotes are matched.
- Uncaught hooks are reported in order.
- The old row that accepted `.catch (deny)` (a space before the parenthesis) is removed.
- `run("export const x = 1;")` returns a non-zero `code`.
- One row reads the real `plugin/hooks/register.ts` (with `readFileSync`, plus an eslint-disable comment naming `security/detect-non-literal-fs-filename` and a reason, as in `tests/repo-structure.test.ts`). It expects `run(source).code === 0` and `findUncaught(source).scanned > 0`.

## Done when

`npm run check:catch` prints ok with a non-zero count on the real `register.ts`, and `npm run check` passes.
