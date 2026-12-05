# Step 5: decisions by mode; no user file becomes native

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 5 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

The shared decision path runs by mode. `notSetUpDecision` goes: without a user file, and with a native file, every call goes through `decide` in native mode. The headless rule, the version rule, the deny ceiling and the assignment check apply in both modes. `/gate-explain` follows. Logging stays off without a user file (`logDecision` already checks `notSetUp`, unchanged).

## WHERE

- `plugin/hooks/gate.ts`, `plugin/hooks/explain.ts`, `plugin/hooks/register.ts`
- Tests: new `tests/gate-native.test.ts`; `tests/gate-path.test.ts`, `tests/gate-hints.test.ts` (replace `setUp: true` → `mode: "mod"`; rows that pinned not-set-up behaviour move to the native expectations), `tests/explain-text.test.ts`; kit: new `plugin/tests/native.test.ts`, and adapt `plugin/tests/tool-hooks.test.ts`, `plugin/tests/guard-hooks.test.ts` where they pin not-set-up behaviour (do not add rows to `tool-hooks.test.ts`, it is over the size limit).
- `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// gate.ts
export interface GateInput {
  call: Call;
  claude: ClaudeVerdict & { ceiling?: unknown };
  ceiling?: unknown;
  mode: BaseMode; // replaces setUp
  versionOk: boolean | undefined;
  headless: boolean;
  withChain?: boolean;
  deps: GateDeps;
}

// explain.ts
interface ExplainFlags {
  mode: BaseMode;
  configOk: boolean;
  headless: boolean;
  versionOk: boolean | undefined;
  agent: boolean;
}
```

- `gate.ts`: `baseStep` is gone; `gateDecision` calls `versionRule(input)` always; `headlessStep` always; both `decide` calls (`versionRule`, `profileProbe`) pass `mode: input.mode`. Delete `notSetUpDecision`. `versionRule` itself is unchanged.
- `explain.ts`: `NOT_SET_UP` note becomes `NATIVE = "native: Claude Code's own permissions are the base; the mod adds the path guards and the active profiles"`, shown when `mode === "native"`. `isConversion` drops the `setUp` test. `UNLESS_PROTECTED` by mode: native `"unless Claude Code denies, or asks from a rule, setting, hook or plugin"`.
- `register.ts`: `mode = modeOf(g.config)` in `tool.check`, `tool.call`, `explainCall`; `guardList($, g, call, mode, headless)` drops `setUp` and runs the assignment guard for every Agent call; `explainFlags(g, mode, headless, agent)`.

## HOW

`gate.ts` imports `BaseMode` as a type from `./policy` (its only allowed import). `explain.ts` likewise.

## ALGORITHM

```text
gateDecision(input):
  base = versionRule(input)                 // decide(..., mode) full and, if !versionOk, reduced
  d = ceilingStep(base.d, ceiling, claude)
  if d.source == claude-code: return d
  step = headlessStep(...)                  // both modes; claude-code asks stay ask
  return withReason(step.d, reasonOf(...), step.note)
```

## DATA

Unchanged `Decision`. A native pass-through keeps source `claude-code`, so `register.ts` returns Claude Code's own object.

## Tests (write first)

`tests/gate-native.test.ts` through `gateDecision` with `mode: "native"`, `versionOk: true` unless stated:

- Claude Code allows Bash, no rule → allow, `claude-code`.
- Subagent Bash, Claude Code allows, no assigned profile → allow; a main-session profile deny in the effective set → deny.
- Headless: a profile ask rule → deny; a Claude Code ask → ask; a `.mode-gate.json` guard ask → deny.
- `versionOk: false`: a profile allow over a Claude Code ask → Claude Code's ask stands; a profile deny still denies.
- Ceiling `deny` → deny (`ceiling`) over a Claude Code allow.
- An unknown Claude Code decision → `malformed` ask; headless → deny.
- A risky path's guard result is absent (step 4), so Claude Code's verdict stands; a field ask → ask.
- Interactive (`headless: false`): a `.mode-gate.json` write with the guard ask in `deps.guards` and an active profile allowing the tool → ask (`guard`).
- A protected-path deny guard (e.g. `.claude/settings.json`) with Claude Code allowing → deny (`guard`).
- The native redirect hint on a profile Bash ask.

`tests/explain-text.test.ts`: native note; conversion note in native headless; `UNLESS_PROTECTED` native text.

Kit `plugin/tests/native.test.ts` (no user file, harness without `USER_CONFIG`):

- `tool.call` for a subagent Bash call is not denied.
- `tool.check` for main-session Bash that Claude Code allows → allow; nothing is written to the log.
- A native file (`{"base":"native"}`) writes log entries.
- An Agent call whose marker names an unknown profile is denied.

## Checks and commit

`npm run format`, `npm run check`.

CHANGELOG: native mode entry, and for users with no user file: an unknown Claude Code decision becomes a `malformed` ask (a deny in headless runs), malformed input no longer inherits Claude Code's allow, field asks ask, an Agent marker naming an unknown profile is denied. CHANGELOG also: "The user config takes `base`: `native` or `mod` (the default); any other value, or a `baseline` in a native config, is a config error." README: the native mode section (what it skips, what still applies, that no file means native), and the `base` key in the config section.

Commit: `feat(gate): decide by base mode, native without a user file`
