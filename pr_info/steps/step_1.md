# Step 1: `policy.ts` decides by mode

## LLM prompt

Read `pr_info/steps/summary.md` and this file, then implement step 1 only. Follow TDD: write the failing tests first, then the code. Run `npm run format` and `npm run check`; commit once with `git_commit` and explicit `paths`. Do not touch other steps.

## Goal

`decide` takes a required `mode: BaseMode`. In native mode it skips step 1 (subagent Bash) and the Bash downgrade, and treats a Claude Code ask that carries `rule` as protected. Mod mode is unchanged. Every existing caller passes `"mod"`, so no behaviour changes yet.

## WHERE

- `plugin/hooks/policy.ts`
- Callers: `plugin/hooks/gate.ts` (`profileProbe`, `versionRule`), `plugin/hooks/config.ts` (`covers`).
- Tests: `tests/fixtures/policy/builders.ts`, new `tests/fixtures/policy/native.ts`, new `tests/policy-native.test.ts`; direct `decide` callers `tests/assignment.test.ts`, `tests/config-data.test.ts`, `tests/config.test.ts`, `tests/example-config.test.ts`, `tests/guards.test.ts`, `tests/policy.test.ts`.

## WHAT

```ts
/** Where the mod starts from: Claude Code's own permissions, or the mod's baseline. */
export type BaseMode = "native" | "mod";

export interface DecideInput {
  call: Call;
  sets: RuleSet[];
  guards: GuardResult[];
  claude: ClaudeVerdict;
  mode: BaseMode; // new, required
  withChain?: boolean;
}
```

- `core`: step 1 only when `input.mode === "mod"`; the downgrade only when `input.mode === "mod"`.
- `isProtectedAsk(claude, mode)`: in native mode `rule !== undefined` also protects.
- Chain skip text: `PROTECTED_ASK` stays `"Claude Code ask from a setting, hook or plugin"` in mod mode; native uses `"Claude Code ask from a rule, setting, hook or plugin"`.

## HOW

- `gate.ts` passes `mode: "mod"` in both `decide` calls for now (step 5 passes the real mode).
- `config.ts` `covers()` passes `mode: "mod"` (it checks Bash deny coverage, which does not depend on the mode).
- `builders.ts`: `input(...)` gets an optional last parameter `mode: BaseMode = "mod"`; export `PROTECTED_SKIP_NATIVE`.

## ALGORITHM

```text
if claude.decision == deny: pass through
if mode == mod and Bash and agentId: subagentBash (unchanged)
deny walk; malformed / unknown decision -> malformed ask (both modes)
ask walk ?? allow walk (allow skipped when isProtectedAsk(claude, mode))
if mode == mod and Bash and claude allow: bash-downgrade
return fromClaude(claude)
```

## DATA

No new return shapes. `Decision`, `Source` and `ChainEntry` are unchanged; no new `Source`.

## Tests (write first, in `tests/fixtures/policy/native.ts` + `tests/policy-native.test.ts`)

Native rows through `decide`:

- Claude Code allows Bash, no rule → allow, source `claude-code`.
- Subagent Bash, Claude Code allows, no allow rule → allow (`claude-code`); with a deny rule matching → deny (`rule`).
- Claude Code denies, an allow matches → deny (`claude-code`).
- Claude Code asks with `rule` set, an allow matches → ask passed through; the chain shows the allow skipped with the native protected text. Same row with `mode: "mod"` → allow (`rule`).
- Claude Code asks with none of `rule`, `setting`, `hook`, `plugin`, an allow matches → allow.
- Claude Code asks with each of `setting`, `hook`, `plugin` (native) → ask passed through.
- Claude Code allows, a deny rule matches → deny; an ask rule → ask.
- Malformed input (each of `MALFORMED_INPUTS`) and an unknown Claude Code decision → never allow (`malformed` ask, or a matching deny).
- Bash with a metacharacter (e.g. `git add x && rm -rf y`), Claude Code asks with none of `rule`, `setting`, `hook`, `plugin` set, and a profile allow (`git add`) matches the prefix: the metacharacter stops that allow from lifting the ask, so the result is Claude Code's ask (`claude-code`).

Existing tables keep passing with `mode: "mod"`.

## Checks and commit

`npm run format`, `npm run check` (coverage 95% on `policy.ts` holds). No README/CHANGELOG change: no behaviour changes.

Commit: `feat(policy): add native base mode to decide`
