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
/** Masks obvious secrets in one string: Authorization headers, *_TOKEN=, *_KEY=, *SECRET*=, *PASSWORD*= values and URL credentials. */
export function maskText(text: string): string;
/** Masks every string inside a JSON value, and the whole value under a secret-named key (keys kept), so no logged field can be missed. */
export function maskDeep(value: unknown): unknown;
/** A value cut to max characters, noting its full length; shorter strings come back unchanged. */
export function cutText(text: string, max: number): string | { cut: string; length: number };
```

## HOW

- Pure: no `$`, no I/O, no imports needed in this step.
- Masking is our own function, never `$.session.redact`.
- Step 3 masks a whole command before cutting it, and a slow regex would block the mod's hooks, so the
  regexes must stay linear on any input. The three patterns below were probed on every `maskText` case
  under TESTS and pass `npm run lint`; take them as they are. The `security` lint
  rule does not catch a quadratic pattern, the run-time test does.
- Known gaps (add to the design's list):
  - a quote ends an `Authorization` value, so the later parts of a `Digest` header stay readable;
  - text glued to a quoted secret (`API_KEY="abc"def`) stays readable after the mask;
  - a value that itself starts with `***` counts as masked already;
  - secrets passed as separate words, such as `--password x` or `curl -u user:pass`, are not masked;
  - URL credentials with an unescaped `/`, `?`, `#`, quote or space in them stay readable;
  - a URL user name with a secret word (`https://x-access-token:abc@host/r`) is masked to the end of the
    URL, so the host is lost too (the strict side).

## ALGORITHM

```text
SECRET_NAME = /(token|key|secret|password|passwd|authorization)/i   (tested against a key name)
maskText: replace AUTHORIZATION with "$1***", then SECRET_VALUE with "$1***",
          then URL_CREDENTIALS with "$1***@"
```

```ts
const AUTHORIZATION = /(authorization\\?["']?\s*[:=]\s*\\?["']?)(?:[^\r\n"'\\]|\\(?!["']))+/gi;
const SECRET_VALUE =
  /(?<![\w.-])(?=[\w.-]*(?:token|key|secret|password|passwd))([\w.-]+\\?["']?\s*[:=]\s*)(?:\*{3}|\\"(?:[^"\\]|\\\\\\"|\\(?!"))*(?:\\")?|\\'(?:[^'\\]|\\(?!'))*(?:\\')?|"(?:[^"\\]|\\[\s\S])*\\?"?|'[^']*'?|[^\s"',}]+)/gi;
const URL_CREDENTIALS = /(:\/\/)[^\s/?#"']+@/g;
```

- The lookbehind starts a match only at the start of a name, and the lookahead looks for the secret word
  once. That keeps the scan linear.
- The value is, in this order: an existing mask (so a second pass changes nothing), an escaped quoted
  string (`\"…\"`, `\'…\'`, as in JSON inside a shell argument), a double-quoted string with escapes, a
  single-quoted string (a shell knows no escape in it), a bare word.
- A quote that never closes masks to the end of the text.
- `URL_CREDENTIALS` masks everything between `://` and the last `@` before the path, query or fragment.
  It runs last: run first, it would turn `tcp://h;Password=p@ss` into `tcp://***@ss` and leave the end of
  the password readable.

```text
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
  - an unclosed quote or a trailing backslash, each must come out masked (negative tests):
    `API_KEY="abc def`, `API_KEY='abc def`, `{"password":"abc def`, `{\"password\":\"abc def`,
    `API_KEY="abc\`, `API_KEY=abc\`, `Authorization: Bearer x\`;
  - escaped quotes, as raw text, with the exact result (negative tests):

    | Text                                              | Result                                       |
    | ------------------------------------------------- | -------------------------------------------- |
    | `API_KEY="a\"b" npm test && ls`                   | `API_KEY=*** npm test && ls`                 |
    | `{"password":"a\"b","x":1}`                       | `{"password":***,"x":1}`                     |
    | `curl -d "{\"password\":\"hunter2\"}" u`          | `curl -d "{\"password\":***}" u`             |
    | `{\"password\":\"a\\\"b\",\"x\":1}`               | `{\"password\":***,\"x\":1}`                 |
    | `{\'password\':\'a b\'} x`                        | `{\'password\':***} x`                       |
    | `{\"Authorization\":\"Bearer x\",\"a\":1}`        | `{\"Authorization\":\"***\",\"a\":1}`        |
    | `bash -c "curl -H \"Authorization: Bearer x\" u"` | `bash -c "curl -H \"Authorization: ***\" u"` |

  - URL credentials, as raw text, with the exact result (negative tests):

    | Text                                                | Result                                             |
    | --------------------------------------------------- | -------------------------------------------------- |
    | `https://user:abc@github.com/o/r.git`               | `https://***@github.com/o/r.git`                   |
    | `https://abc@github.com/o/r.git`                    | `https://***@github.com/o/r.git`                   |
    | `https://u:p@ss@h/x`                                | `https://***@h/x`                                  |
    | `ssh://git@github.com/o/r.git`                      | `ssh://***@github.com/o/r.git`                     |
    | `git clone https://user:abc@h/o/r.git dir && ls`    | `git clone https://***@h/o/r.git dir && ls`        |
    | `a https://u:p@h/x b https://h/y c http://t@k/z`    | `a https://***@h/x b https://h/y c http://***@k/z` |
    | `{"remote":"https://u:p@h/r","m":"a@b"}`            | `{"remote":"https://***@h/r","m":"a@b"}`           |
    | `API_KEY=abc git clone https://u:p@h/r`             | `API_KEY=*** git clone https://***@h/r`            |
    | `REPO_TOKEN=https://u:p@h/r ls`                     | `REPO_TOKEN=*** ls`                                |
    | `https://x-access-token:abc@github.com/o/r.git`     | `https://x-access-token:***`                       |
    | `https://api_key:a,b@h/r`                           | `https://***@h/r`                                  |
    | `tcp://h;Password=p@ss`                             | `tcp://h;Password=***`                             |
    | `curl -H "Authorization: Bearer x" https://u:p@h/r` | `curl -H "Authorization: ***" https://***@h/r`     |

  - no URL credentials, each must stay unchanged: `https://github.com/o/r.git`, `https://h:8080/x`,
    `https://h/@scope/pkg@1.2.3`, `https://h/x?mail=a@b.c`, `https://h?mail=a@b.c`, `https://h#a@b`,
    `git@github.com:o/r.git`;
  - the text after a secret stays: `API_KEY=x npm test && ls` -> `API_KEY=*** npm test && ls`,
    `API_KEY="x"; ls` -> `API_KEY=***; ls`, `A_TOKEN=x B_KEY='y z' run` -> `A_TOKEN=*** B_KEY=*** run`,
    `Authorization: Bearer x` with `ls -la` on the next line keeps that line;
  - every case above, masked twice, gives the same text as masked once (step 3 masks before cutting, the
    queue masks again);
  - run time: each hostile input, filled to 100,000 characters, is masked in under 1 second. The inputs
    are repeated `key-`, `a.`, `"`, `\`, spaces and `authorization `, `key` and then spaces, and `key="`,
    `key=\"` and `authorization:` each followed by backslashes, repeated `://`, `://a` and `://a@`, and
    `://` followed by one long run of `a`, of `:` or of `key:`. The probe took at most 2 ms per input,
    so the limit leaves a slow CI runner ample room; a pattern that splits the name at every `key` took
    1.7 s on 4,000 characters. Compare no timings with each other, since that is flaky;
  - the field names the line builders use (`kind`, `time`, `session`, `tool`, `toolCallId`, `agent`,
    `verdict`, `rule`, `profile`, `promptId`, `permissions`) do not match the secret-name pattern, so
    `maskDeep` keeps their values;
  - `cutText` at, below and above the limit.
- `tests/repo-structure.test.ts`: purity of `log-lines.ts`.
- Integration: none.
