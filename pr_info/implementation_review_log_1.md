# review-implementation review log 1

## Round 1 — 2026-11-30

**Findings**:

plugin/tests/gate.test.ts:19 — medium — The race tests never cause a version miss in `update`: each handler loads the config before its single `update`, so a plain get-then-set would pass them just as well. The issue's safeguard, that `update` retries and converges, is never run. Add the forced-miss kit test using the harness's `competing` option.
plugin/tests/harness.ts:34 — low — The `competing` forced-miss option and its branch in the `state.set` hook (lines 100–106) are never used by any test, so they are dead test code. Either use them (see the finding above) or remove them.
plugin/hooks/register.ts:118 — low — A refused `/gate-on` or `/gate-off`, and every `/gate-status`, still writes `gate` through `update` even when the value is unchanged. That fires `state.set` for other plugins on paths the issue describes as "change nothing" or "writes only `gate.config`". Skip the write when the transition returns the same `gate` as the one it was given.
package.json:13 — low — The branch contains tooling changes unrelated to #6: the oxlint `lint:fast` gate, `scripts/run-tool.mjs` with its tests, the CI matrix entry, `.mcp-file-access` `logs/`, and their CHANGELOG and CLAUDE.md entries. Only the `no-misused-promises` override is needed for this issue; the rest belongs in a separate PR.

**Decisions**:

tasks

- In plugin/tests/gate.test.ts, add a kit test that uses the harness's `competing` option (plugin/tests/harness.ts:34, the branch in the `state.set` hook at lines 100–106) to force a version miss in `update`. Assert that `update` retries and that the final `gate` state includes both writes. This also gives the currently unused `competing` code a test, so keep it.
- In plugin/hooks/register.ts (around line 118), skip the `update` write when the transition returns the same `gate` value it was given. This covers a refused `/gate-on` or `/gate-off` and an unchanged `/gate-status`, so `state.set` does not fire on those paths. Add a test, written first, showing that a refused `/gate-on` and `/gate-off` cause no `state.set` write.

**Changes**:

applied
applied
applied

## Round 2 — 2026-11-30

**Findings**:

plugin/hooks/register.ts:128 — low — `/gate-off` always calls `loadConfig(await loadDeps($))` before it reads state, even when `gate.config` is already stored. If that call throws (for example `$.session.root` or `$.env.get` rejects), the handler goes to its `.catch`, and the user cannot switch profiles off even though the stored config would be enough. The plan chose to load on every call, but on this revoke path a read that fails should not stop the user from removing permissions. Fix: make `/gate-off` fall back to the stored config, or load only when `gate.config` is absent.

**Decisions**:

dismiss

**Changes**:

dismiss
