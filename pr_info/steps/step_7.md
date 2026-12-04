# Step 7: revocation in `/gate-off`

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_7.md`). Steps 1 to 6 are done. Implement only this step, test first.
>
> 1. Write the `switchedOff` rows in `tests/commands-live.test.ts` and the kit rows in `plugin/tests/tool-hooks.test.ts`.
> 2. Add `switchedOff` to `plugin/hooks/commands.ts`.
> 3. Apply `revoke` inside the `/gate-off` `transact` step in `plugin/hooks/register.ts`.
> 4. Add the README and CHANGELOG lines.
>
> Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/commands.ts`, `plugin/hooks/register.ts`.
- Tests: `tests/commands-live.test.ts`, `plugin/tests/tool-hooks.test.ts`.
- Docs: `README.md`, `CHANGELOG.md`.

## WHAT

```ts
// plugin/hooks/commands.ts
/** The profile names a transition took out of `active`, so /gate-off can revoke their delegated copies. */
export function switchedOff(before: GateState, after: GateState): string[];
```

## ALGORITHM

```text
switchedOff: return before.active.filter(n => !after.active.includes(n))
```

`register.ts`, the `/gate-off` handler:

```ts
const text = await transact($, (g) => {
  const lg = withConfig(g, config);
  const o = gateOff(lg, e.args, e.origin.kind);
  return { ...o, gate: revoke(o.gate, switchedOff(lg, o.gate)) };
});
```

## HOW

- Import `revoke` from `./assignment` and `switchedOff` from `./commands`.
- A refused or usage-only `/gate-off` returns `o.gate === lg`. Then `switchedOff` is `[]`, `revoke` returns the same object, and `transact` writes nothing, as today.
- The `/gate-off` text is unchanged: `tests/fixtures/readme-gate-off.txt` and `tests/commands-gate-off.test.ts` must pass untouched.
- `/gate-on` stays as it is: switching a profile on again does not restore delegated copies.

## DATA

`revoke` (step 2) removes the names from every assignment and pending `requested` list, and deletes pending records it emptied.

## Tests

`tests/commands-live.test.ts`, `switchedOff`:

- It gives the names that left `active`, in their old order.
- It gives `[]` when `active` is unchanged.
- It gives all names for an all-off.

Kit rows in `plugin/tests/tool-hooks.test.ts`, with `lister` (delegable, `allow: ["Bash(ls)"]`) on and `agent-t1` bound to `["lister"]` (marked check `t1` plus spawn):

- `/gate-off lister` reaches the bound agent: its assignment becomes `[]`, and `$.tool.call({ ...LS, agentId: "agent-t1" })` is denied.
- `/gate-on lister` afterwards does not restore the copy: the call stays denied.
- `/gate-off all` also clears pending records: a marked Agent check `t2` with no spawn, then `/gate-off all`, leaves no `pending.t2`.
- The `/gate-off` text with a bound agent equals the text without one (`Switched off: lister` and `Active: none`).
