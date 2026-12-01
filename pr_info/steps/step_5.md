# Step 5: the shared path: not set up, `decide`, ceiling, reason text

See `pr_info/steps/summary.md` and issue #14: "The shared path", steps 1, 2, 4, 6 and 7, "Answer", and the acceptance criteria for `gate.ts`. The version rule (step 6) and the headless conversion (step 7) come later. In this step every test passes `versionOk: true` and `headless: false`.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_5.md`). Implement only this step, test first: add the path rows to `tests/gate-path.test.ts`, watch them fail, then add `gateDecision` to `plugin/hooks/gate.ts`, with each step as its own small function. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): add the shared gate path with not-set-up, ceiling and reason text`.

## WHERE

- `plugin/hooks/gate.ts`
- `tests/gate-path.test.ts`

## WHAT

```ts
import { decide, fromClaude } from "./policy";
import type {
  Call,
  ClaudeVerdict,
  Decision,
  GuardResult,
  Profile,
  RuleSet,
  Verdict,
} from "./policy";

export interface GateDeps {
  effectiveSet: (call: Call) => RuleSet[];
  dropAllows: (sets: RuleSet[]) => RuleSet[]; // used in step 6
  guards: GuardResult[]; // [] in production until #7
  redirectHint: (command: string | undefined) => string | undefined; // plain text; stub until #7
  availableProfiles: (call: Call) => Profile[]; // used in step 7
}

export interface GateInput {
  call: Call;
  claude: ClaudeVerdict & { ceiling?: unknown }; // next(e)'s object as is
  ceiling?: unknown; // the question's (e.ceiling); tool.call passes none
  setUp: boolean; // !notSetUp(config), computed in register.ts
  versionOk: boolean | undefined;
  headless: boolean;
  withChain?: boolean;
  deps: GateDeps;
}

export function gateDecision(input: GateInput): Decision;

// internal, one small function each
function notSetUpDecision(guards: GuardResult[], claude: ClaudeVerdict): Decision;
function ceilingStep(d: Decision, ceiling: Verdict | undefined, claude: ClaudeVerdict): Decision;
function reasonOf(d: Decision, call: Call, hint: GateDeps["redirectHint"]): string; // exhaustive switch over Source
function withReason(d: Decision, text: string, note: string | undefined): Decision;
```

## HOW

- `gateDecision` is the only exported entry point.
- An internal pair `{ d: Decision; note?: string }` carries the optional note between steps (used from step 6). It is never returned.
- Pass-through is decided later by `register.ts` from `source === "claude-code"`.
- **`reasonOf` texts** (without the prefix). `withReason` sets `message = "mode-gate: " + [text, note].filter(Boolean).join(". ")`:
  - `rule`: `${verdict} by rule ${rule} (${profile ?? "baseline"})`
  - `guard`: the guard's message
  - `subagent-bash`: `redirectHint(commandOf(call.input)) ?? "a subagent may run only the Bash commands an allow rule holds"`
  - `bash-downgrade`: `no active rule allows this Bash command`
  - `malformed`: `malformed tool input`
  - `version`: `Claude Code version check did not pass; the mod's allow rules are off`
  - `ceiling`: `the organisation's ceiling denies this call`
  - `claude-code`: never reached by `withReason`; return `d.message ?? ""` to keep the switch exhaustive.
- `gate.ts` adds three small local helpers. `policy.ts` keeps its own copies private, and none of them is exported.
  - `commandOf(input)` returns a string `command` or `undefined`.
  - `isVerdict(value): value is Verdict` is true for `allow`, `ask` or `deny`.
  - `claudeVerdictOr(claude, fallback: Verdict): Verdict` returns `claude.decision` when `isVerdict` holds, else `fallback`. Both `notSetUpDecision` and `ceilingStep` use it, so the ALGORITHM below reads `claudeVerdictOr(claude, "ask")`.
- `fromClaude(claude, verdict)` builds every `claude-code` Decision. There is no second copy.

## ALGORITHM

```text
base = setUp ? { d: decide({ call, sets: deps.effectiveSet(call), guards, claude, withChain }) }
             : { d: notSetUpDecision(guards, claude) }       // no decide, no chain
d = ceilingStep(base.d, effectiveCeiling(input.ceiling, claude.ceiling), claude)
// (step 7 inserts the headless step here, set-up only)
return d.source === "claude-code" ? d : withReason(d, reasonOf(d, ...), d === base.d ? base.note : undefined)
```

The two step functions:

```text
notSetUpDecision: guard = guards.find(kind deny) -> { verdict: deny, source: guard, message: guard.message }
                  else fromClaude(claude, claudeVerdictOr(claude, "ask"))
ceilingStep: c deny and d.verdict !== deny -> { verdict: deny, source: ceiling, chain: d.chain? }
             c ask and d.verdict === allow and d.source !== claude-code -> { ...fromClaude(claude, claudeVerdictOr(claude, "ask")), chain: d.chain? }
             else d
```

When the ceiling step changes the decision, the chain of the run it came from is kept, through conditional spreads.

## DATA

- The path returns one `Decision`.
- Every mod `Decision` (source not `claude-code`) carries `message` starting with `mode-gate: `.
- `chain` is present only with `withChain`, and never when the mod is not set up.

## Tests (`tests/gate-path.test.ts`)

Build the input with a small `input(overrides)` helper that sets these defaults:

- `setUp: true`, `versionOk: true`, `headless: false`;
- `claude: { decision: "allow" }`;
- fake deps that return an injected `sets`; `guards: []`; `redirectHint` returns `undefined`; `availableProfiles` returns `[]`.

Rules come from `parseRule` (as in `tests/commands-fixtures.ts`).

- **First test:**
  - Bash `git commit -m x` with Claude Code `allow` and an empty set gives `ask`/`bash-downgrade`.
  - With an injected set holding `Bash(git commit *)` it gives `allow`/`rule`.
- **Injected parts are used:**
  - The fake `effectiveSet` is called with the call.
  - A Bash `tool.check` call with a non-object `input` gives `malformed`; a non-Bash one keeps Claude Code's verdict (`claude-code`).
- **Not set up:**
  - A Bash call Claude Code allows gives `claude-code` allow, also with `headless: true` and with an `agentId`.
  - A deny guard gives `deny`/`guard` with `mode-gate: <guard text>`.
  - A `deny` ceiling with a Claude Code allow gives `deny`/`ceiling` with the exact text `mode-gate: the organisation's ceiling denies this call`.
  - An `ask` ceiling gives `claude-code`.
  - An unknown Claude Code `decision` (for example `"maybe"`) gives `ask`/`claude-code`.
  - There is no `chain` even with `withChain`.
- **Ceiling (set up):**
  - `deny` with a rule allow gives a `ceiling` deny.
  - `deny` with a Claude Code allow pass-through gives a `ceiling` deny.
  - Unknown and `null` ceilings behave like `deny`.
  - `ask` with a rule allow gives `claude-code`, built from Claude Code's verdict.
  - `ask` with a rule ask gives a mod ask.
  - `allow` and no ceiling leave the decision unchanged.
  - No question ceiling but `claude.ceiling: "ask"` with a rule allow gives `claude-code`.
  - With `withChain`, a ceiling-changed Decision keeps the run's `chain`.
- **Subagent (`agentId` set):**
  - Bash with no allow rule gives a `subagent-bash` deny whose message is `mode-gate: ` plus the hint's plain text.
  - With no `command`, it is still a deny, and the hint is called with `undefined`.
  - Without `agentId`, the same call is a main-session call.
- **Pass-through:** a Claude Code ask, a protected ask (`setting`, `hook` or `plugin` set) and an unmatched non-Bash allow each give `claude-code` when the ceiling is not `deny`.
- **Reasons:**
  - Each mod source has its `mode-gate:` text.
  - A `rule` reason names the rule and the profile, or `baseline` for the baseline set.
- **`withChain`:** adds `chain` and changes nothing else; compare against the same call without it.

## Done when

`npm run check` passes, and `gate.ts` keeps 95 % coverage (`npm run test:coverage`).
