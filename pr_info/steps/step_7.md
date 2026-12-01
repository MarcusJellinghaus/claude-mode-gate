# Step 7: headless conversion and the profile probe

See `pr_info/steps/summary.md` and issue #14: "The shared path", step 5, the headless parts of step 6, "Profile probe", and the headless acceptance criteria.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_7.md`). Implement only this step, test first: add the headless rows to `tests/gate-path.test.ts`, watch them fail, then add `headlessStep` and `profileProbe` to `plugin/hooks/gate.ts` and call `headlessStep` after the ceiling step for a set-up mod. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`), message `feat(hooks): turn the mod's asks into denies where nobody can answer`.

## WHERE

- `plugin/hooks/gate.ts`
- `tests/gate-path.test.ts`

## WHAT

```ts
// internal
function headlessStep(
  step: { d: Decision; note?: string },
  input: GateInput,
): { d: Decision; note?: string; asked?: Verdict }; // asked: the verdict before a conversion, for reasonOf
// internal too: tested through the message; #8 exports it when it builds profileHint on it
function profileProbe(input: GateInput): string[]; // names of available profiles that would allow the call
```

## HOW

- In `gateDecision`, the order is: base, then ceiling, then (set up only) headless, then `withReason`.
- The ceiling step drops the note when it changes the decision; `headlessStep` may set a new note.
- The probe runs only when a call is actually converted.
- The probe ignores the ceiling. This is a documented limit for #9 and #15, and needs no code.

## ALGORITHM

```text
headlessStep: if !headless or d.verdict !== "ask" or d.source not in [rule, guard, bash-downgrade, malformed, version] -> unchanged
  denied = { ...d, verdict: "deny" }                              // source unchanged, chain kept
  if versionOk !== true: note = d.source === "version" ? undefined : VERSION_TEXT
  else names = profileProbe(input); note = names.length ? `profiles that would allow it: ${names.join(", ")}` : "no available profile allows this call"
  return { d: denied, note, asked: d.verdict }                    // reasonOf builds the rule text from `asked`
profileProbe: versionOk !== true -> []; else deps.availableProfiles(call).filter(p => decide({ call, sets: [...effectiveSet(call), p], guards, claude }).verdict === "allow").map(p => p.name)
```

## DATA

- A converted deny keeps its `source`, `rule`, `profile` and `chain`.
- Its message is `mode-gate: <source text>. <note>`.
- The source text comes from the verdict before the conversion. A converted `rule` ask reads `mode-gate: ask by rule <rule> (<profile>). <note>`, not `deny by rule`.
  - `headlessStep` returns the pre-conversion verdict with the pair, for example `{ d, note, asked: "ask" }`.
  - `reasonOf` uses that verdict for the `rule` text.
  - Every other source text does not depend on the verdict.
- The note never says "run /gate-on".

## Tests (`tests/gate-path.test.ts`)

- **One row per source** (`rule` ask, `guard` ask, `bash-downgrade`, `malformed`, `version`) with `headless: true` gives `deny`, with the source unchanged.
- **Converted ask rule:**
  - Set an ask rule `Bash(git push *)` in the baseline and send `git push origin` with `headless: true`.
  - The result is `deny`/`rule`, and its message starts with `mode-gate: ask by rule Bash(git push *) (baseline). `.
  - The message does not contain `deny by rule`.
- **Profile list:**
  - With an available profile whose allow rule matches, the message names it.
  - With none, it reads `no available profile allows this call`.
  - It never contains `/gate-on`.
- **No list appended:** a `subagent-bash` deny, a rule deny, a guard deny and a ceiling deny get no profile list (their messages equal the non-headless ones).
- A `claude-code` ask stays an ask. Not headless, a mod ask stays an ask.
- **`versionOk !== true` with `headless: true`:**
  - The `version` ask becomes a deny, with the version text exactly once.
  - A `bash-downgrade` ask becomes a deny that reads its own text plus the version text, and no profile list.
  - No profile is named even when an available profile would allow the call (the probe lists none).
- **Not set up** with `headless: true` still passes through.

## Done when

`npm run check` passes, and `gate.ts` keeps 95 % coverage (`npm run test:coverage`).
