# Step 3: the `base` key and the merged load result

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 3 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

The user file accepts `"base": "native" | "mod"` (default mod). Any other value is an error; a `baseline` key in a native file is an error; both fail closed into mod mode as every load error does. `base` in a project `.mode-gate.json` is ignored with a warning. `LoadResult` carries `base` and has one success variant. Nothing reads `base` yet (step 4 adds `modeOf`), so decisions do not change.

## WHERE

- `plugin/hooks/config.ts`
- `mode-gate.schema.json`
- `plugin/types/index.d.ts` (`ModeGateLoadResult`)
- Tests: new `tests/config-native.test.ts`; `tests/config-not-set-up.test.ts` (expected shape gains `base: "native"`), `tests/config-schema.test.ts` (keys equal), `tests/commands-fixtures.ts` (`okResult` gets `base: "mod"`, `notSetUpResult` gets `base: "native"`), `tests/fixtures/setup/inputs.ts` and any literal `LoadResult` in tests, `plugin/tests/gate.test.ts` `setUp` checks if they narrow on the old variants.

## WHAT

```ts
// config.ts
export const TOP_LEVEL_KEYS = [
  "$schema",
  "base",
  "logDir",
  "baseline",
  "profiles",
  "redirectHints",
] as const;

interface CheckedFile {
  issues: Issue[];
  base?: BaseMode;
  logDir?: string;
  baseline?: RuleSet;
  profiles: Record<string, Profile>;
  redirectHints?: Record<string, string>;
}

export type LoadResult =
  | {
      ok: true;
      setUp: boolean;
      base: BaseMode;
      config: {
        baseline: RuleSet;
        profiles: Record<string, Profile>;
        proposals: Record<string, Profile>;
        redirectHints: Record<string, string>;
      };
      configPath?: string;
      logDir: string;
      startProfiles: string[];
      warnings: Issue[];
    }
  | {
      ok: false;
      errors: Issue[];
      baseline: RuleSet;
      configPath?: string;
      logDir: string;
      startProfiles: [];
      warnings: Issue[];
    };
```

- `checkBase(raw, issue)`: `"native"` or `"mod"` exactly, else error at path `base`, message `expected "native" or "mod"`.
- In `checkFile`: when `base === "native"` and `baseline !== undefined` → error at path `baseline`, message `a native config has no baseline: always-on rules come from a profile started with MODE_GATE_PROFILES`.
- `PROJECT_IGNORED_KEYS` gains `"base"`.
- `notSetUp(...)` returns `setUp: false, base: "native"` (content unchanged in this step).
- `ResultParts` gains `base: BaseMode`; `loadConfig` passes the checked file's `base` (`"mod"` when absent), and `buildResult` sets `base` from it.

## HOW

- `import type { BaseMode, Profile, Rule, RuleSet } from "./policy"`.
- `index.d.ts`: same merged shape with `base: "native" | "mod"`; `tests/commands-types.test.ts` must still pass unchanged.
- `mode-gate.schema.json`: `"base": { "description": "...", "enum": ["native", "mod"] }`; the existing schema test keeps the property names equal to `TOP_LEVEL_KEYS`.
- Existing code that narrows on `result.setUp` (`setup.ts`, `commands.ts`) still compiles with the merged variant; fix any narrowing that relied on two variants.

## ALGORITHM

```text
checkFile: checkKeys; base = checkBase(input.base) if present
if base == native and input.baseline present: error "baseline"
...existing checks...
buildResult(ok): base = user.base ?? "mod"
loadProposals: strip "base" with an "ignored in a project file" warning
```

## DATA

- `{"base": "native"}` → `{ ok: true, setUp: true, base: "native", ... }`.
- No `base` → `base: "mod"`.
- No file → `{ ok: true, setUp: false, base: "native", ... }`.

## Tests (write first, `tests/config-native.test.ts`)

- No file → `base: "native"`, `setUp: false`.
- `"base": "native"` → native; `"base": "mod"` → mod; no `base` → mod.
- `"base": "Native"`, `1`, `null` → failed load (`ok: false`, empty baseline).
- `"base": "native"` with `baseline` → failed load; `validateConfig` reports the same error.
- `base` in `.mode-gate.json` → warning `ignored in a project file`, load ok.
- A JSON round-trip keeps the result.

## Checks and commit

`npm run format`, `npm run check`. CHANGELOG: one line, "The user config takes `base`: `native` or `mod` (the default); any other value, or a `baseline` in a native config, is a config error." The native behaviour itself lands in step 5. README: document the `base` key in the config section.

Commit: `feat(config): add the base key`
