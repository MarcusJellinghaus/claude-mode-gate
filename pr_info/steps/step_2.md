# Step 2: `log-lines.ts` — masking and cutting

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) only. Follow
TDD: write `tests/log-lines-mask.test.ts` first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-lines.ts` (new, pure).
- `.dependency-cruiser.cjs`: rule `log-lines-imports-only-paths-and-policy` (may import only
  `paths.ts` and `policy.ts`; nothing imports `register.ts` stays as is).
- `tests/repo-structure.test.ts`: purity test (no `$.state|store|ui|on`, no `claude-code` import).
- `vitest.config.ts`: add `plugin/hooks/log-lines.ts` to `coverage.include`.
- `.claude/CLAUDE.md` Commands table: append `log-lines.ts` to the file list in the `test:coverage`
  row.
- `.claude/CLAUDE.md` "Architecture rules" and `docs/design.md` "Code structure": one entry each.

## WHAT

```ts
/** The text that stands in for a masked secret. */
export const MASK = "***";
/** Masks obvious secrets in one string: Authorization headers and *_TOKEN=, *_KEY=, *SECRET*=, *PASSWORD*= values. */
export function maskText(text: string): string;
/** Masks every string inside a JSON value (keys kept), so no logged field can be missed. */
export function maskDeep(value: unknown): unknown;
/** A value cut to max characters, noting its full length; shorter strings come back unchanged. */
export function cutText(text: string, max: number): string | { cut: string; length: number };
```

## HOW

- Pure: no `$`, no I/O, no imports needed in this step.
- Masking is our own function, never `$.session.redact`.
- The `security` lint rules apply: keep the regexes linear (no nested quantifiers).

## ALGORITHM

```text
maskText: replace /(authorization\s*[:=]\s*)[^\r\n"']+/gi with "$1***"
          replace /(\b[\w.-]*(token|key|secret|password|passwd)[\w.-]*\s*=\s*)("[^"]*"|'[^']*'|[^\s"']+)/gi with "$1***"
maskDeep: string -> maskText; array -> map maskDeep; plain object -> same keys, maskDeep each value; else as is
cutText:  text.length <= max -> text; else { cut: text.slice(0, max), length: text.length }
```

## DATA

`maskDeep` returns a new value of the same shape. `cutText` returns the string or
`{ cut, length }`.

## TESTS

- `tests/log-lines-mask.test.ts`, table-driven:
  - masked: `Authorization: Bearer abc`, `curl -H "authorization: token x"`, `GITHUB_TOKEN=abc`,
    `API_KEY='a b'`, `DB_PASSWORD="x"`, `MY_SECRET=1`, lower case;
  - negative cases (must stay unchanged): `git push`, `keyboard`, `Bash(npm run test:*)`, `tokens.md`;
  - nested arrays and objects in `maskDeep`, non-strings kept;
  - `cutText` at, below and above the limit.
- `tests/repo-structure.test.ts`: purity of `log-lines.ts`.
- Integration: none.
