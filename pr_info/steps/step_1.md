# Step 1: doc comments on every export in `plugin/hooks/`

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_1.md` exactly. Add a short `/** */` doc comment to every exported declaration in `plugin/hooks/*.ts`, and convert existing `//` comments rather than duplicating them. Change only comments: no code, imports or exports. Run `npm run format`, then `npm run check`, then make one commit with `git_commit` and explicit `paths`.

## Precondition

`node_modules/eslint-plugin-jsdoc/package.json` exists. Check it with `list_directory("node_modules/eslint-plugin-jsdoc")`. If it is missing, write one line to `pr_info/.blocked.txt` and stop.

## TDD note

This step changes comments only and has no behaviour to test. Step 2's lint rules are the test. They come after this step so that commit lands green.

## WHERE

Doc comments only, in these files:

- `plugin/hooks/policy.ts` (16 exports)
- `plugin/hooks/commands.ts` (17)
- `plugin/hooks/config.ts` (18)
- `plugin/hooks/gate.ts` (10)
- `plugin/hooks/engine-version.ts` (3, plus the non-exported `FLOOR_CORE`)
- `plugin/hooks/builtin-profiles.ts` (1)
- `plugin/hooks/register.ts` (1)

## WHAT: the exports

- **`policy.ts`:** `Verdict`, `Source`, `Rule`, `RuleSet`, `Profile`, `Call`, `GuardResult`, `ClaudeVerdict`, `ChainEntry`, `Decision`, `DecideInput`, `BASH_METACHARACTERS`, `decide`, `commandOf`, `isVerdict`, `fromClaude`.
- **`commands.ts`:** `GateState`, `LoadedGate`, `start`, `reset`, `withConfig`, `notSetUp`, `Outcome`, `failureText`, `parseNames`, `mayToggle`, `dropAllows`, `effectiveSet`, `availableProfiles`, `gateOn`, `gateOff`, `statusText`, `checkReport`.
- **`config.ts`:** `ARG_ON_NON_BASH`, `STAR_POSITION`, `ARG_WHITESPACE`, `parseRule`, `Issue`, `TOP_LEVEL_KEYS`, `BASELINE_KEYS`, `PROFILE_KEYS`, `covers`, `validateConfig`, `isAbsolutePath`, `joinPath`, `trustedEnv`, `resolveConfigPath`, `parseStartProfiles`, `LoadDeps`, `LoadResult`, `loadConfig`.
- **`gate.ts`:** `GateDeps`, `GateInput`, `callFromToolCall`, `callFromToolCheck`, `CallCatch`, `CheckCatch`, `gateDecision`, `effectiveCeiling`, `answerOf`, `catchAction`.
- **`engine-version.ts`:** `FLOOR`, `versionPasses` (already has a `/** */`; keep it), `versionWarning`.
- **`builtin-profiles.ts`:** `builtinProfiles`.
- **`register.ts`:** `register`.

## HOW: placement rules

- A doc comment counts only if it ends on the line directly above the declaration. A blank line in between breaks the link.
- **Convert an existing `//` comment** directly above an export into a `/** */` with the same text, reworded only where needed.
  - One line: `/** text */`.
  - Several lines: `/**` then ` * text` lines, then ` */`.
- **`policy.ts`:**
  - Line 1, `// Pure decision logic: …`, stays a `//` file header.
  - Insert a blank line after it, then `Verdict`'s own `/** */`.
  - Split the `//` above `Call`:
    - `Call` gets `/** toolName is unknown: the engine's input is not trusted to match its types. */` (or similar);
    - `ClaudeVerdict` gets `/** decision is unknown: the engine's verdict is not trusted to match its types. */` (or similar).
- **`commands.ts`:**
  - `// Pure: no \`$\`, no I/O.`stays a`//` file header where it is, followed by a blank line.
  - The sentence about the shape of `$.state` key `gate`, plain JSON, written only through `update`, becomes `GateState`'s `/** */`.
- **`engine-version.ts`:**
  - Line 1 stays the `//` header, followed by a blank line.
  - `/** The floor equals plugin.json's \`engines\`; tests/engine-version.test.ts fails while they differ. */`goes above`FLOOR`.
  - `/** A constant tuple, so the floor itself never needs parsing. */` goes above `FLOOR_CORE`.
  - Keep the order so each comment sits on its own declaration: `FLOOR_CORE` with its comment first, then `FLOOR` with its comment.
- **`builtin-profiles.ts`:** the top `//` comment becomes `builtinProfiles`'s `/** */`.
- **`gate.ts`:**
  - Line 1 stays the `//` header.
  - `catchAction` gets one `/** */` above its first overload only, converted from the two `//` lines.
- **`register.ts`:**
  - Lines 1–2 stay the `//` header.
  - `register` gets a `/** */` such as "Wires the session, tool and command hooks to the pure modules; each gating hook fails closed."
  - It must not contain `on("` or `on('`.
- **Member comments** inside interfaces (`versionOk`, `readFile`, `redirectHint`, `claude`, `ceiling`) stay as they are.

## HOW: wording rules

These are enforced from step 2 on.

- Each comment is short: what the export is for and, where it isn't obvious, why. Don't restate the code.
- **No name-only descriptions.** `jsdoc/informative-docs` rejects a description built only from the words of the name plus filler words (`a`, `an`, `the`, `of`, `in`). Examples that fail:
  - "Gate state." on `GateState`;
  - "The verdict." on `Verdict`;
  - "Load config." on `loadConfig`. The rule compares exact words without stemming, so "Loads the config." would pass; don't rely on that.

  Add what the export is for, for example "The three answers a permission check can give."

- No `{type}` in tags. No `@type`, `@typedef`, `@property` or `@callback`. `@param` and `@returns` are optional; leave them out.

## ALGORITHM

```text
for each file in plugin/hooks/*.ts:
  for each `export` declaration (and FLOOR_CORE):
    if a `//` comment sits directly above it: convert it to /** */ (apply the split rules above)
    else: write a one-line /** what it is for */ directly above it
  keep the file headers as `//`, with a blank line before the first doc comment
```

## Check before committing

1. Run `search_files(pattern="^export ", glob="plugin/hooks/*.ts", context_lines=1)`. The line above every match must end with `*/`. The only exceptions are `catchAction`'s second overload and its implementation, which follow the first overload.
2. Run `npm run format`, then `npm run check`. It must pass.

## DATA

No code changes, so no return values or data structures change.

## Commit

`docs(hooks): add doc comments to the exported API of plugin/hooks (#70)`

Paths: the seven `plugin/hooks/*.ts` files.
