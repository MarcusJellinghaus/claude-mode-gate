# Step 11 — `gate.ts`: hint on the mod's Bash asks

## LLM prompt

Read `pr_info/steps/summary.md` ("Hint placement in `gate.ts`") and this file. Implement step 11 only, test first in a new `tests/gate-hints.test.ts` (`tests/gate-path.test.ts` is at 745 lines, the file-size limit is 750). The rows in `tests/gate-path.test.ts` keep the stub `redirectHint: () => undefined` and stay unchanged. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(gate): add the redirect hint to the mod's Bash asks`.

## WHERE

`plugin/hooks/gate.ts`, `tests/gate-hints.test.ts` (new; builds its `GateInput` rows like `tests/gate-path.test.ts`, which is not changed)

## WHAT

`reasonOf(d, verdict, call, hint)` keeps its signature. For a Bash call whose verdict before any headless conversion is `ask` and whose source is `rule`, `bash-downgrade` or `version`, it returns `<source text>. <hint>`. `withReason` still appends the headless note: `<source text>. <hint>. <headless note>`. No hint text means no change (no fallback).

## HOW

A module constant `HINTED: readonly Source[] = ["rule", "bash-downgrade", "version"]`; the `subagent-bash` branch stays `hint(commandOf(call.input)) ?? SUBAGENT_BASH`; `malformed`, `guard`, `ceiling` and passed-through Claude Code asks get no hint.

## ALGORITHM

```text
text = sourceText(d, verdict, call, hint)          // today's switch
if call.toolName !== "Bash" or verdict !== "ask" or !HINTED.includes(d.source) -> return text
extra = hint(commandOf(call.input))
return extra === undefined ? text : `${text}. ${extra}`
```

## DATA

Unchanged `Decision`; only `message` grows.

## Tests (first)

With `redirectHint: (c) => c === undefined ? undefined : "H"`:

- a rule Bash ask → `mode-gate: ask by rule Bash(git commit *) (baseline). H`;
- a `bash-downgrade` ask → `mode-gate: no active rule allows this Bash command. H`;
- a `version` ask → `<version text>. H`;
- headless conversion → `<source text>. H. <headless note>`;
- subagent Bash deny → `mode-gate: H` alone; with the hint `undefined` → `SUBAGENT_BASH`;
- a rule Bash **deny** gets no hint; `malformed` gets none; a Claude Code ask passed through is unchanged; a non-Bash rule ask gets none.
