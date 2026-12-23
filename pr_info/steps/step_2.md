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
- `.claude/CLAUDE.md` "Architecture rules", `docs/architecture/architecture.md` (Modules and Rules) and
  `docs/design.md` "Code structure": one entry each for `log-lines.ts`.

## WHAT

```ts
/** The text that stands in for a masked secret. */
export const MASK = "***";
/** Masks obvious secrets in one string: Authorization headers and *_TOKEN=, *_KEY=, *SECRET*=, *PASSWORD*= values. */
export function maskText(text: string): string;
/** Masks every string inside a JSON value, and the whole value under a secret-named key (keys kept), so no logged field can be missed. */
export function maskDeep(value: unknown): unknown;
/** A value cut to max characters, noting its full length; shorter strings come back unchanged. */
export function cutText(text: string, max: number): string | { cut: string; length: number };
```

## HOW

- Pure: no `$`, no I/O, no imports needed in this step.
- Masking is our own function, never `$.session.redact`.
- The `security` lint rules apply: keep the regexes linear (no nested quantifiers).
- Known gap (add to the design's list): in shell text, an escaped quote inside a quoted secret
  (`API_KEY="a\"b"`) ends the match early, so the rest of that value stays readable.

## ALGORITHM

```text
SECRET_NAME = /(token|key|secret|password|passwd|authorization)/i   (tested against a key name)
maskText: replace /(authorization"?\s*[:=]\s*"?)[^\r\n"']+/gi with "$1***"
            (a quoted key as in JSON text: "Authorization":"Bearer x" -> "Authorization":"***")
          replace /(\b[\w.-]*(token|key|secret|password|passwd)[\w.-]*"?\s*[:=]\s*)("[^"]*("|$)|'[^']*('|$)|[^\s"',}]+)/gi with "$1***"
            (also a JSON key: "api_key":"abc" -> "api_key":***; "=" alone as before for shell text;
             a quote that never closes masks to the end of the text)
maskDeep: string -> maskText; array -> map maskDeep;
          plain object -> same keys; a value whose key matches SECRET_NAME -> MASK (whatever its type),
                          else maskDeep(value);
          else as is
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
  - secrets by key name, each must come out masked (negative tests: the raw secret is absent):
    `maskDeep({ token: "abc" })`, `maskDeep({ api_key: "…" })`, a headers object
    `maskDeep({ headers: { Authorization: "Bearer x" } })`, a non-string value under a secret key
    (`{ password: 1234 }`), and the JSON text step 3 makes for a non-string MCP argument
    (`maskText('{"Authorization":"Bearer x","api_key":"abc"}')`);
  - an unclosed quote, each must come out masked (negative tests): `API_KEY="abc def`,
    `API_KEY='abc def`, `{"password":"abc def`;
  - masking twice gives the same text as masking once (step 3 masks before cutting, the queue masks
    again);
  - the field names the line builders use (`kind`, `time`, `session`, `tool`, `toolCallId`, `agent`,
    `verdict`, `rule`, `profile`, `promptId`, `permissions`) do not match the secret-name pattern, so
    `maskDeep` keeps their values;
  - `cutText` at, below and above the limit.
- `tests/repo-structure.test.ts`: purity of `log-lines.ts`.
- Integration: none.
