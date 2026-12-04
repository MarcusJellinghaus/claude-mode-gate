# Step 8: docs sweep and the floor-types check

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_8.md`). Steps 1 to 7 are done and pushed. Implement only this step. It is docs only, so it has no tests.
>
> 1. Read the `floor-checks` result of the last push.
> 2. Update `docs/design.md` and the README status line as listed below.
>
> Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `docs/design.md`, `README.md`.
- `CHANGELOG.md` only if a line is still missing.

## WHAT and HOW

### 1. Floor types

Call `check_branch_status`. The `floor-checks` job runs on push and is not required.

- If it passed, nothing to add.
- If it failed in `typecheck` or `plugin:validate` because an `agent.spawn` field the mod reads (`tool_use_id`, `parentAgentId`, `resume`) is missing on the floor's types:
  - add one sentence to `docs/design.md`, in the `agent.spawn` Events row and in Assumption 10, naming the missing field and the floor version (`plugin.json` `engines`);
  - add the same sentence as a known limitation to `CHANGELOG.md`, Unreleased, so the PR diff shows it;
  - then continue.
- If it failed for any other reason, or its result cannot be read, write one line to `pr_info/.blocked.txt` (`step 8: floor-checks failed: <reason>`) and stop.

### 2. `docs/design.md`

Update these places to match the code from steps 1 to 7:

- **Subagents:**
  - The marker is read only in `tool.check`, from `e.input.prompt`, via `promptOf`. Remove the `tool.call` reading (`e.prompt on tool.call`).
  - "Writing the record": `tool.check` only, after `next(e)` and the guards, for a non-deny verdict with a non-empty `tool_use_id`. An unmarked Agent call writes an empty list. Remove the `tool.call` write before `next(e)`.
  - The binding hook's `.catch` passes through, and the subagent starts unbound.
  - Replace "fall back to the baseline only" and "baseline only" with "the baseline, and the inherited deny and ask lists still apply" (also in the last bullet about a later Claude Code release).
  - `checkAssignment` "returns the offending names" becomes "returns `{ notHeld, nonDelegable, unknown }`". The deny text comes from `assignmentDenyText` in `commands.ts`.
  - Replace the standalone `profileHint(decision, call)` and "ask the user to run `/gate-on`" lines with the `subagentHint` text in `gate.ts`, with its candidates from `availableProfiles` (the profiles the parent holds and the subagent lacks, plus the non-delegable ones) and the fixed texts from `summary.md`.
  - Note the binding race: the first calls may arrive unbound, which costs a denial and never widens access.
- **Headless runs:** for a subagent, the converted ask carries the subagent hint instead of the profile list.
- **Failure:** check that the step 6 sentence is there.
- **Code structure:**
  - `gate.ts` entry: `subagentHint` instead of `profileHint`.
  - `commands.ts` entry: the live helpers `heldBy`, `effectiveInput`, `availableProfiles`, `dropAllows`, `isAgentCall`, `promptOf`, `recordPending`, `bindAssignment`, `assignmentDenyText`, `switchedOff`. Remove the old `effectiveSet`.
  - `assignment.ts` entry: keep it, with `effectiveSet({ baseline, profiles, active, assigned? })`, but replace the parenthetical "(`profileHint` lives in `gate.ts`)" with "(`subagentHint` lives in `gate.ts`)".
  - Rewrite the sentence "The effective set will come from a pure helper in `assignment.ts` (#8) … Until then, … helpers in `commands.ts`" to the present state: `register.ts` composes `effectiveSet(effectiveInput(gate, agentId))`.
- **Events:** replace the "binding event" row with `agent.spawn`. No matcher. It awaits `next(e)`, binds the pending record for `e.tool_use_id` to the returned `agentId` (checks: non-empty ids, no `resume`, `parentAgentId` matches the record's caller), deletes the record, and returns `next(e)`'s result. Its `.catch` passes through.
- **State line** (the "State lives in `$.state`" bullet): name the shapes of `assignments` and `pending`.

### 3. `README.md`

Status line: remove "the per-subagent profile records are still to come".

## Done when

`npm run check` passes (including `docs:lint`), and `docs/design.md` has no reference left to a `tool.call` record write, a `tool.call` marker read, or `profileHint`. Check with `search_files` on `docs/design.md` for `profileHint`, `e\.prompt` and `before \`next\(e\)\``.
