# Step 10 — `redirectHints` config key

## LLM prompt

Read `pr_info/steps/summary.md` (decision 7) and this file. Implement step 10 only, test first in `tests/config-hints.test.ts`. `LoadResult`, `plugin/types/index.d.ts`, the schema and `TOP_LEVEL_KEYS` change in this one commit (`tests/commands-types.test.ts` and `tests/config-schema.test.ts` pin them together). Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(config): user redirect hints for Bash`.

## WHERE

- `plugin/hooks/config.ts`, `plugin/types/index.d.ts`, `mode-gate.schema.json`, `examples/config.json`
- Tests: new `tests/config-hints.test.ts`; update `tests/config-not-set-up.test.ts`, `tests/commands-fixtures.ts` and every other test that compares a whole `config` object (add `redirectHints: {}`)
- `README.md` (config key line), `CHANGELOG.md`

## WHAT

```ts
export const TOP_LEVEL_KEYS = [
  "$schema",
  "logDir",
  "baseline",
  "profiles",
  "redirectHints",
] as const;
// LoadResult, both ok: true branches:
config: {
  baseline: RuleSet;
  profiles: Record<string, Profile>;
  proposals: Record<string, Profile>;
  redirectHints: Record<string, string>;
}
```

`ModeGateConfig` in `plugin/types/index.d.ts` gets `redirectHints: Record<string, string>`.

## HOW

- `checkFile` reads `redirectHints` through a new `checkRedirectHints(raw, issue)`; `CheckedFile` gets `redirectHints?: Record<string, string>`.
- Every problem is a **warning** and the entry (or the whole value) is dropped; the rest loads: value not a plain object; key empty or with leading/trailing whitespace (`EDGE_SPACE`); value not a non-empty string. Issue path: `redirectHints` for the whole value, `redirectHints[${JSON.stringify(key)}]` for an entry.
- Built with `Object.fromEntries` over `Object.entries(raw)` (no `obj[key] =`), so `__proto__` stays an ordinary key.
- `loadConfig` takes the user file's hints (only from a file without errors, like `logDir`) into `buildResult`; `notSetUp` uses `{}`; the `ok: false` branch has no `config`, so no hints.
- `PROJECT_IGNORED_KEYS` gains `redirectHints` (the existing "ignored in a project file" warning).
- Schema: `"redirectHints": { "description": "Bash command prefix → hint shown when the mod asks or denies that command.", "type": "object", "propertyNames": { "minLength": 1, "pattern": "^\\S(.*\\S)?$" }, "additionalProperties": { "type": "string", "minLength": 1 } }`.
- `examples/config.json`: `"redirectHints"` for this repo: `cat`, `head`, `tail` → `use mcp__mcp-workspace__read_file`; `grep`, `rg`, `find`, `ls` → `use mcp__mcp-workspace__search_files or list_directory`; `git status`, `git diff`, `git log`, `git show` → `use the read-only mcp__mcp-workspace__git tool`. `tests/example-config.test.ts` must stay green (valid, no warnings).

## ALGORITHM

```text
if !isPlainObject(raw) -> warning("redirectHints", "expected an object of command → hint"); return undefined
kept = entries(raw).filter(([k, v]) =>
  k === "" || EDGE_SPACE.test(k) ? warn(k, "key must not be empty or have whitespace at its edges") :
  typeof v !== "string" || v === "" ? warn(k, "expected a non-empty string") : true)
return Object.fromEntries(kept)
```

## DATA

`config.redirectHints: Record<string, string>` (`{}` when absent).

## Tests (first)

Valid hints load into `config.redirectHints`; each invalid form (not an object, empty key, key with leading or trailing whitespace, a non-string and an empty value) gives one warning, is dropped, the rest loads (`ok: true`) and `checkReport` lists it; a user file with an error (`ok: false`) carries no hints; `redirectHints` in a project `.mode-gate.json` gives the "ignored in a project file" warning and no proposal effect; a key `__proto__` is kept as an own key; not set up → `{}`. Schema keys and `TOP_LEVEL_KEYS` agree; `tests/commands-types.test.ts` passes.
