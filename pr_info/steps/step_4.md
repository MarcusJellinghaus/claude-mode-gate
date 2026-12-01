# Step 4: `gate.ts` building blocks, `policy.ts` export, and the gate configs

See `pr_info/steps/summary.md` and issue #14: "Normalisers", "Ceiling helper", "Answer", "`.catch` choice", and "Gates and docs" (coverage, Stryker, dependency-cruiser).

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_4.md`). Implement only this step, test first: create `tests/gate-path.test.ts` with the rows below, watch them fail, then create `plugin/hooks/gate.ts` with the four pure building blocks and make the small `policy.ts` change. Add `gate.ts` to the coverage, Stryker and dependency-cruiser configs and update the architecture rules in `.claude/CLAUDE.md` and `docs/architecture/architecture.md`. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): add gate.ts normalisers, ceiling helper, answerOf and catchAction`.

## WHERE

- `plugin/hooks/policy.ts`: `export function fromClaude`, and `Source` gains `"version" | "ceiling"`. `tests/policy.test.ts` `SOURCES` stays unchanged.
- `plugin/hooks/gate.ts` (new)
- `tests/gate-path.test.ts` (new)
- `vitest.config.ts`: `coverage.include` gets `"plugin/hooks/gate.ts"`
- `stryker.config.json`: `mutate` gets `"plugin/hooks/gate.ts"`
- `.dependency-cruiser.cjs`: new rule `gate-imports-only-policy`, `from: { path: "^plugin/hooks/gate\\.ts$" }`, `to: { pathNot: "^plugin/hooks/policy\\.ts$" }`
- `.claude/CLAUDE.md`:
  - Architecture rules: a new bullet for `gate.ts` (pure, imports only `policy.ts`, no `$`).
  - The `commands.ts` bullet gains "and the live helpers (effective set, available profiles, drop allow lists)".
  - The `test:coverage` and `test:mutation` rows name `gate.ts`.
- `docs/architecture/architecture.md`: a module row and a rule for `gate.ts`, and the `commands.ts` row and rule gain the live helpers.
- `knip.json`: only if `npm run deadcode` reports `gate.ts` or its exports as unused. Then add `plugin/hooks/gate.ts` to `entry`. Step 8 removes it again once `register.ts` imports `gate.ts`.

## WHAT (`gate.ts`)

```ts
import type { Call, Decision, Verdict } from "./policy"; // extensionless; the value imports (decide, fromClaude) come in step 5

// The index signature lets callers pass the tool's own arguments (`command`, `consent`, `requestMeta`, …),
// so the test rows' object literals pass strict tsc's excess-property check.
interface ToolCallLike {
  readonly [key: string]: unknown;
  readonly tool: unknown;
  readonly tool_use_id?: string | undefined;
  readonly agentId?: string | undefined;
}
interface ToolCheckLike extends ToolCallLike {
  readonly input: unknown;
}

export function callFromToolCall(e: ToolCallLike): Call;
export function callFromToolCheck(e: ToolCheckLike): Call;
export function effectiveCeiling(question: unknown, claude: unknown): Verdict | undefined;
export function answerOf(d: Decision): { decision: Verdict; reason: string };

export type CallCatch = "next" | { deny: string };
export interface CheckCatch {
  decision: "deny" | "ask";
  reason: string;
}
export function catchAction(hook: "call", called: boolean, hasApprover: boolean): CallCatch;
export function catchAction(hook: "check", called: boolean, hasApprover: boolean): CheckCatch;
```

`policy.ts` exports `fromClaude` in this step. `policy.ts` is a knip entry, so the export is not reported before `gate.ts` uses it in step 5.

## HOW

- **Envelope keys** stripped in `callFromToolCall`: `const ENVELOPE = ["tool", "tool_use_id", "agentId", "consent", "requestMeta"]`. Use `Object.fromEntries(Object.entries(e).filter(([k]) => !ENVELOPE.includes(k)))`. No destructuring into unused variables, and no `e[key]`.
- **`toolCallId`** is `e.tool_use_id`. `agentId` is copied only when present; use conditional spreads, because of `exactOptionalPropertyTypes`.
- **`callFromToolCheck`** uses `input: e.input` unchanged.
- **Overloads** for `catchAction`, so the `tool.call` handler gets `"next" | { deny }` and the `tool.check` handler gets the fixed answer, with no casts in `register.ts`.
- **Fixed texts**, kept as constants in `gate.ts`:
  - `mode-gate: the gate failed, call denied` (the `tool.call` deny and the `tool.check` deny without an approver);
  - `mode-gate: the gate failed, asking`;
  - the `answerOf` fallback `mode-gate: the gate decided this call`.

## ALGORITHM

```text
effectiveCeiling(q, c): raw = q !== undefined ? q : c        // not ??: a present null counts
  raw === undefined -> undefined
  raw is "allow" | "ask" | "deny" -> raw, else "deny"
catchAction("call", called) -> called ? "next" : { deny: FAILED_DENY }
catchAction("check", _, hasApprover) -> hasApprover ? { decision: "ask", reason: FAILED_ASK } : { decision: "deny", reason: FAILED_DENY }
answerOf(d) -> { decision: d.verdict, reason: d.message ?? FALLBACK }      // never a `rule` key
```

## DATA

- `Call` is `{ toolName, input, agentId?, toolCallId? }`.
- The answers have exactly the keys shown above.

## Tests (`tests/gate-path.test.ts`, first describe blocks)

- **Normalisers:**
  - `callFromToolCall({ tool: "Bash", tool_use_id: "t1", command: "ls" })` equals `callFromToolCheck({ tool: "Bash", input: { command: "ls" }, tool_use_id: "t1" })`.
  - `agentId` is copied only when present.
  - `consent`, `requestMeta`, `tool`, `tool_use_id` and `agentId` are not in `input`.
- **Ceiling helper:**
  - The question's ceiling wins when it is not `undefined`.
  - Otherwise Claude Code's ceiling is used.
  - Neither gives `undefined`.
  - `null` or `"weird"` from either side gives `"deny"`.
- **`answerOf`:**
  - It maps `verdict` and `message`, and `not.toHaveProperty("rule")` even when the `Decision` has a `rule`.
  - A missing `message` gives the fallback.
- **`catchAction` table:**
  - call + called gives `"next"`.
  - call + not called gives `{ deny: "mode-gate: the gate failed, call denied" }`.
  - check without approver gives the deny.
  - check with approver gives `{ decision: "ask", reason: "mode-gate: the gate failed, asking" }`.

## Done when

`npm run check` passes, including `arch`, `deadcode` and `tests/repo-structure.test.ts` (every config path names a repo file).
