# Step 4: subagent profile hint

## LLM prompt

> Read `pr_info/steps/summary.md`, then this file (`pr_info/steps/step_4.md`). Steps 1 to 3 are done. Implement only this step, test first.
>
> 1. Write the new rows in `tests/gate-hints.test.ts` and `tests/commands-live.test.ts`, and update the existing rows listed below, so they fail.
> 2. Add the subagent candidates to `availableProfiles` in `plugin/hooks/commands.ts`.
> 3. Add `subagentHint` in `plugin/hooks/gate.ts`.
> 4. Update the kit rows in `plugin/tests/tool-hooks.test.ts`, and add the README and CHANGELOG lines.
>
> Run `npm run format`, then `npm run check`, fix until it passes, and make exactly one commit with `git_commit` (explicit `paths`), then `git_push`.

## WHERE

- `plugin/hooks/commands.ts` (`availableProfiles`), `plugin/hooks/gate.ts`.
- Tests: `tests/gate-hints.test.ts`, `tests/gate-path.test.ts`, `tests/commands-live.test.ts`, `plugin/tests/tool-hooks.test.ts`.
- Docs: `README.md`, `CHANGELOG.md`.

## WHAT

`commands.ts`, changed:

```ts
/** The profiles that could still help a caller: for the main session the ones not switched on; for a bound subagent the ones its parent holds and it lacks, plus the non-delegable ones. */
export function availableProfiles(gate: LoadedGate, agentId: string | undefined): Profile[];
```

`gate.ts`, private:

```ts
const SUBAGENT_REPORT = "stop and report this step to your parent";
function profileProbe(input: GateInput): Profile[]; // was string[]
function subagentHint(input: GateInput): string;
```

## ALGORITHM

`availableProfiles`, subagent branch:

```text
bound = new Map(Object.entries(gate.assignments ?? {}))
entry = bound.get(agentId)
if entry undefined: return []                                         // unbound: generic text
parentHeld = bound.has(entry.parent) ? heldBy(gate, entry.parent)    // a bound parent, an agent named `main` included
           : entry.parent === "main" ? heldBy(gate, undefined)        // no agent entry: the main session
           : []                                                       // an unbound agent parent holds nothing
own = heldBy(gate, agentId)
return Object.values(profiles).filter(p => p.delegable ? parentHeld.includes(p.name) && !own.includes(p.name) : true)
```

The stored `parent` is `call.agentId ?? "main"` (the issue fixes that shape), so the string alone cannot tell the main session from an agent whose id is `main`. A bound parent is therefore looked up by its own assignment first, so a bound agent named `main` never gets `gate.active`. **Known limitation:** an _unbound_ agent whose id is `main` (binding race or a missing binding) and its children cannot be told apart from the main session's children, so such a child's hint offers the main session's active profiles. This affects only the hint text: authority comes from `bindAssignment`, which takes the held set from `parentAgentId`, never from this string. Add one `commands-live` row for a bound parent named `main`, whose child is offered that agent's profiles and not `gate.active`.

`subagentHint`:

```text
found = profileProbe(input)                         // [] unless versionOk === true
delegable = names of found with p.delegable; other = names of the rest
parts = []
if delegable: parts.push(`profiles your parent could assign: ${delegable.join(", ")}; stop and report to your parent`)
if other: parts.push(`only the main session can do this; hand the step back (the user may need /gate-on ${other.join(" ")} there)`)
return parts.length === 0 ? SUBAGENT_REPORT : parts.join("; otherwise ")
```

Wiring inside `gate.ts`:

- `versionRule`: when `versionOk === true`, return `{ d: full, note: full.source === "subagent-bash" ? subagentHint(input) : undefined }`. The `versionOk`-not-true branch is unchanged, so no hint is added there and the pinned version rows stay.
- `headlessNote`: keep the `versionOk !== true` line first. Then, when `input.call.agentId !== undefined`, return `subagentHint(input)`. Otherwise use the existing main-session text, mapping the probe's profiles to their names.
- `withReason` already joins text and note with `". "`, so a `subagent-bash` deny reads `<redirect hint or old text>. <hint>`.
- The ceiling step keeps the note only while the decision is unchanged. Rule and guard denies get no note.

## HOW

- `GateDeps` is unchanged. `depsFor` in `register.ts` is unchanged.
- No new exports in `gate.ts`.

## DATA

The texts are fixed in `summary.md` ("Fixed texts").

## Tests

**File size:** `tests/gate-path.test.ts` is at 745 of its 750-line limit (`check_file_size`). Edit its existing rows in place. Any new row, and any lengthened row that would push the file past 750 lines, goes into `tests/gate-hints.test.ts`. This departs from the issue's acceptance criterion, which names `tests/gate-path.test.ts` for the gate rows. Note the departure in the PR.

Existing rows to update. Each now ends with `. stop and report this step to your parent` unless noted:

- `tests/gate-path.test.ts`:
  - "denies unheld Bash with the hint's text";
  - "denies Bash without a command…";
  - the reasons row "a subagent's Bash";
  - in "adds no profile list to %s", drop the "a subagent's Bash deny" row (covered by the new rows below);
  - the `versionOk` subagent rows stay as they are: no hint while the version check has not passed.
- `tests/gate-hints.test.ts`: "gives a subagent's Bash deny the hint alone, else its own text". The messages become `mode-gate: H. <generic>` and `${SUBAGENT_TEXT}. <generic>`.
- `plugin/tests/tool-hooks.test.ts`: probe 1's `sub`, "tool.call refuses a subagent's Bash call…", "a subagent gets no allow rule…", and the empty-command and no-command subagent rows.

New rows in `tests/gate-hints.test.ts` (new `describe("subagent profile hint")`, reusing the file's helpers):

- Generic: a subagent Bash deny with `availableProfiles: () => []` ends with the generic text. This is also the unbound case.
- Delegable: a delegable candidate that allows the call is named with "stop and report to your parent".
- Non-delegable: a non-delegable candidate gives the "only the main session…/gate-on <name>…" text.
- Both: the two texts are joined with `; otherwise `.
- A candidate that does not allow the call gives the generic text.
- A headless-converted subagent ask carries the hint instead of the `profiles that would allow it` list. Use a `Read` call with an `agentId`, a set with `ask: ["Read"]`, and a delegable candidate `allow: ["Read"]`. The ask rule still wins, so the hint is the generic text. For a subagent no profile allow lifts a mod ask (a rule ask, a guard ask, malformed input), so a converted subagent ask always gets the generic text.
- A headless-converted subagent guard ask carries the generic text.
- A rule deny and a guard deny for a subagent carry no hint, and `availableProfiles` is not called.
- With `versionOk: false` a subagent's Bash deny carries no hint.
- A main-session headless ask keeps today's text (`profiles that would allow it: …` or `no available profile allows this call`).

New rows in `tests/commands-live.test.ts`, `availableProfiles`:

- An unbound subagent gives `[]`.
- A bound subagent whose parent is the main session gets the delegable active profiles it lacks, plus every defined non-delegable profile.
- A parent that is itself a bound agent gives that agent's profiles minus the child's.
- A profile the child already holds is not offered.
- A failed load gives `[]`.

## Docs

- `README.md`, "What the gate does with each call": a subagent's refused Bash call ends with a profile hint after the redirect hint.
- `CHANGELOG.md`, Unreleased: one line for the same.
