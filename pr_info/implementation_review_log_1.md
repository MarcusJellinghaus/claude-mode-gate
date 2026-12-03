# review-implementation review log 1

## Round 1 — 2026-12-03

**Findings**:

tests/eslint-jsdoc.test.ts:34 — low — `reportedRules` drops messages whose `ruleId` is `null`, and ESLint reports fatal parse errors that way. If a snippet fails to parse, the two rows that expect no reports (`toEqual([])`) still pass without testing anything. Keep `null` messages, or assert that no message is fatal.
tests/eslint-jsdoc.test.ts:45 — low — The code that reads a rule's severity from a number or an array is copied inline from `jsdocSeverities` (line 28). Use one small shared helper instead.

**Decisions**:

tasks

- In tests/eslint-jsdoc.test.ts (around line 34), make `reportedRules` stop silently dropping messages with a `null` ruleId: either keep them in the result or assert that no message is fatal (e.g. `expect(messages.filter(m => m.fatal)).toEqual([])`), so a snippet that fails to parse cannot make the `toEqual([])` rows pass vacuously.
- In tests/eslint-jsdoc.test.ts, extract the logic that reads a rule's severity from a number-or-array config entry into one small helper and use it both in `jsdocSeverities` (line 28) and at line 45 instead of the inline copy.

**Changes**:

applied
applied
applied

## Round 2 — 2026-12-03

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
