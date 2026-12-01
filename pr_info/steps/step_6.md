# Step 6: the version rule (the mod's allow rules are off while `versionOk !== true`)

See `pr_info/steps/summary.md` and issue #14: "The shared path", step 3, the Decisions row "`versionOk` not true", and the matching acceptance criteria. The headless parts of the version rule come in step 7.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_6.md`). Implement only this step, test first: add the version rows to `tests/gate-path.test.ts`, watch them fail, then add `versionRule` to `plugin/hooks/gate.ts` and call it from `gateDecision` for a set-up mod. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): turn the mod's allow rules off until the version check passes`.

## WHERE

- `plugin/hooks/gate.ts`
- `tests/gate-path.test.ts`

## WHAT

```ts
// internal
function versionRule(input: GateInput): { d: Decision; note?: string };
```

## HOW

- `gateDecision` replaces its set-up base with `versionRule(input)`. Not set up is unaffected.
- `versionOk === true` returns the full `decide` run alone, as in step 5.
- The reduced run uses `deps.dropAllows(sets)`, the same `guards` and the same `claude`. Deny rules, ask rules and guards are unchanged.
- The `version` text constant from step 5 is reused as the `note`.

## ALGORITHM

```text
full = decide({ call, sets, guards, claude, withChain })
if versionOk === true -> { d: full }
reduced = decide({ call, sets: dropAllows(sets), guards, claude, withChain })
if call.agentId !== undefined and toolName === "Bash":
    full.verdict === "deny" ? { d: full } : { d: reduced, note: VERSION_TEXT }   // reduced is the subagent-bash deny
if full is allow/rule and reduced.source === "bash-downgrade":
    -> { d: { verdict: "ask", source: "version", rule: full.rule, profile: full.profile, chain?: reduced.chain } }
return { d: reduced }
```

Use a local `isBashSubagent(call)` helper: `agentId` is defined and `toolName === "Bash"`.

## DATA

- The `version` ask keeps `rule` and `profile` of the allow that did not apply.
- `chain` comes from the run whose result is returned: the reduced run, or the full run when its deny is returned.
- `withReason` builds the message: a `version` source gives the version text once, and a reduced `subagent-bash` deny gives the redirect text, `. `, then the version text.

## Tests (`tests/gate-path.test.ts`, `versionOk` `false` and `undefined` via `it.each`)

- A non-Bash call Claude Code allows, with a matching allow rule, gives `claude-code`.
- A main-session Bash call with a matching allow rule and a Claude Code allow gives `ask`/`version`, keeping `rule` and `profile`.
- A main-session Bash call with a matching allow rule and a Claude Code ask gives `claude-code`.
- A non-Bash call with a matching allow rule and a Claude Code ask gives `claude-code`.
- A subagent Bash call with a matching allow rule gives `deny`/`subagent-bash`, with a message holding the redirect text and the version text.
- A subagent Bash call held by an allow rule where an ask rule also matches (the full run asks) gives the same `subagent-bash` deny with the version text.
- A subagent Bash call held by an allow rule with a matching deny rule gives the full rule deny (`source` `rule`, its `rule`, its message).
- A subagent Bash call with no allow rule gives a `subagent-bash` deny with the redirect text alone (no version text).
- A Bash call with no rule gives `bash-downgrade` ask; a deny rule gives deny.
- The `tool.call` shape of the input (stand-in `claude: { decision: "allow" }`, no ceiling, `headless: false`) gives the same subagent deny with the version text.
- With `withChain`, the chain is the reduced run's (the version ask), or the full run's (the subagent full deny).
- Not set up with `versionOk: false` still passes through (`claude-code`).

## Done when

`npm run check` passes.
