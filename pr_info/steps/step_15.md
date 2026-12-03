# Step 15 — `register.ts`: toast on a path-guard deny

## LLM prompt

Read `pr_info/steps/summary.md` (decision 8) and this file. Implement step 15 only: `toastFor` in `guards.ts` test first (vitest), then the `$.ui.toast` call in `register.ts` with its kit rows. Keep the `tool.check` body free of unbalanced parentheses. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): toast when the path guard denies`.

## WHERE

`plugin/hooks/guards.ts`, `tests/guards.test.ts` (or `tests/guards-verify.test.ts` if `guards.test.ts` nears 600 lines), `plugin/hooks/register.ts`, `plugin/tests/guard-hooks.test.ts`, `CHANGELOG.md`

## WHAT

```ts
import type { Decision, GuardResult } from "./policy";
/** The toast text when the path guard caused a deny, else undefined; never for rule denies or uncovered tools. */
export function toastFor(
  hit: PathHit | undefined,
  guards: readonly GuardResult[],
  d: Decision,
  tool: unknown,
): string | undefined;
```

## HOW

- `register.ts`, in `tool.check` after `gateDecision`:
  ```ts
  const toast = toastFor(hit, guards, d, call.toolName);
  if (toast !== undefined) showToast($, toast);
  ```
  with `function showToast($, text) { try { $.ui.toast(text); } catch { /* an older engine may lack ui.toast; the decision stands */ } }`.
- The toast text is built in `guards.ts` (it may contain `mode-gate`; `register.ts` may not).

## ALGORITHM

```text
if hit === undefined or d.source !== "guard" or d.verdict !== "deny" -> undefined
if hit.result.kind === "ask" and guards.some(g => g !== hit.result && g.kind === "deny") -> undefined   // for #8
return `mode-gate denied ${String(tool)} on ${hit.path}: ${hit.result.message}`
```

## DATA

`string | undefined`.

## Tests (first)

- vitest `toastFor`: a deny hit + guard deny decision → text naming tool, path and message; an ask hit turned deny (decision `guard`/`deny`) → text; an ask hit with another deny guard in `guards` → `undefined`; a rule deny → `undefined`; no hit → `undefined`; a guard ask decision → `undefined`.
- Kit rows (observe with `h.toasts`/`h.toastedAt`): a path-guard deny raises one toast naming the tool, the path and the reason; a not-set-up "cannot verify" deny raises one; a headless (no approver) path-guard ask turned deny raises one; an interactive guard ask raises none and its reason carries the guard message; a rule deny (`deny: ["Edit"]`) and an uncovered tool raise none; with `toast: "deny"` the decision is unchanged.

CHANGELOG: one entry.
