# Step 4 — `homeDirOf` in `config.ts`

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 4 only, test first in `tests/config-paths.test.ts`. No behaviour change for the loader. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `refactor(config): export homeDirOf for the guards`.

## WHERE

`plugin/hooks/config.ts`, `tests/config-paths.test.ts`

## WHAT

```ts
/** The home folder the loader uses: the first absolute HOME or USERPROFILE of the trusted env, so the guards make the same choice. */
export function homeDirOf(env: ModeGateEnv): string | undefined;
```

`ModeGateEnv` stays unexported: callers pass `trustedEnv(...).env` straight in.

## HOW

`resolveConfigPath` replaces its inline `[home, profile].find(isAbsoluteDir)` with `homeDirOf(env)`.

## ALGORITHM

```text
return [env.HOME, env.USERPROFILE].find(isAbsoluteDir)
```

## DATA

`string | undefined`.

## Tests (first)

`homeDirOf` rows: HOME wins; empty or relative HOME falls through to USERPROFILE; both relative → `undefined`; nothing set → `undefined`; a HOME withheld by `trustedEnv` (untrusted) is not returned (`homeDirOf(trustedEnv({ HOME: "/evil" }, ["HOME"]).env)` → `undefined`). Existing `resolveConfigPath` rows stay green.
