# Step 12 — `register.ts`: real `redirectHint`

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 12 only: wire `redirectHint` with the config's hints into `depsFor`, and update the kit rows whose reasons now carry the hint (tests first). Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): show the redirect hint on Bash asks`.

## WHERE

`plugin/hooks/register.ts`, `plugin/tests/tool-hooks.test.ts`, `README.md`, `CHANGELOG.md`

## WHAT

```ts
function depsFor(gate: LoadedGate): GateDeps {
  const hints = gate.config.ok ? gate.config.config.redirectHints : {};
  return { ..., redirectHint: (command) => redirectHint(command, hints), ... };
}
```

## HOW

- Import `redirectHint` from `./guards`. A config stored before this change has no `redirectHints`; `redirectHint`'s default parameter (`{}`) covers the `undefined`.
- Keep the `// Guards and redirect hints come with #7.` comment accurate (guards still `[]` until step 14).
- `register.ts` must not gain a `"mode-gate"` or `"gate"` literal.

## ALGORITHM

None beyond the closure.

## DATA

Unchanged.

## Tests (first)

In `plugin/tests/tool-hooks.test.ts` (a `ls` hint is `use Glob to find files`; build the expected texts from one constant such as `LS_HINT = "Bash runs only the commands an allow rule holds. use Glob to find files"`):

- probe 1: the subagent row expects `mode-gate: ${LS_HINT}`;
- probe 2: text contains `${BASH_DOWNGRADE}. ${LS_HINT}. no available profile allows this call`;
- "a Bash call no rule allows …" → `${BASH_DOWNGRADE}. ${LS_HINT}`;
- "without an approver …" → `${BASH_DOWNGRADE}. ${LS_HINT}. profiles that would allow it: lister`;
- both subagent rows that expect `SUBAGENT_BASH` for `ls` now expect `mode-gate: ${LS_HINT}`;
- new row: a subagent Bash call with `command: ""` is denied with `SUBAGENT_BASH` (the fallback);
- new row: a subagent Bash call with no `command` field is denied with `SUBAGENT_BASH` (the fallback);
- new row: a user `redirectHints` entry (`{ "ls": "use list_directory" }` in the config file) replaces the default text.

README: one line on the hint and the `redirectHints` key; CHANGELOG: one entry.
