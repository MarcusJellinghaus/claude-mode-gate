# Step 2: the /gate-on transition, argument parsing and the origin check

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) test-first. It builds on step 1's `plugin/hooks/commands.ts`. Use the mcp-workspace tools for every file and git operation. Write the failing tests, then the code, then run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(commands): add the /gate-on transition and origin check`.

## WHERE

- `plugin/hooks/commands.ts`: new functions.
- New `tests/commands-gate-on.test.ts`.
- New `tests/fixtures/readme-gate-on.txt`, which holds exactly the pinned `/gate-on git-write` output with no trailing newline.
- `.gitattributes`: add the line `tests/fixtures/*.txt text eol=lf`.

## WHAT

```ts
interface Outcome {
  // internal until step 7, where register.ts imports it (step 1's export rule)
  gate: GateState;
  message: string;
}

export function parseNames(args: string): string[];
export function mayToggle(kind: string, headless: boolean | undefined): boolean;
export function gateOn(gate: LoadedGate, args: string, kind: string): Outcome;

// internal helpers, reused by steps 3–5
function findProfile(profiles: Record<string, Profile>, name: string): Profile | undefined; // Object.hasOwn only
function line(label: string, names: readonly string[]): string | undefined; // undefined when names is empty
function lines(...parts: (string | undefined)[]): string; // drops undefined, joins with "\n"
function summary(p: Profile): string[]; // "<name> allows|asks|denies: <raw, ...>" or "<name> adds no rules"
```

## ALGORITHM

```text
gateOn(g, args, kind):
  if !mayToggle(kind, g.headless): return { gate: g, message: refusal("gate-on", kind, g.headless) }
  r = g.config; if notSetUp(r): return hint; if !r.ok: return invalid-config text
  names = parseNames(args); if names empty: return usage + "Available: ..."
  reserved = names ∩ {all, baseline}; unknown = others without findProfile
  if reserved or unknown: return unchanged + Unknown/Reserved/Available lines (+ proposal note, + "Nothing switched on.")
  added = names not in active; return { ...g, active: [...active, ...added] } + Switched on, summaries(added), Already active, Active
```

- `parseNames` is `args.split(/\s+/)`, with empties dropped, then deduplicated keeping the first occurrence.
- `mayToggle` is `kind === "composer" || kind === "bridge" || (kind === "sdk" && headless !== true)`.

## DATA

- An `Outcome` on error carries the same `gate` object it was given, so `active` is unchanged.
- `Available` lists `Object.keys(r.config.profiles)`: the built-ins and the user's profiles, already merged by `loadConfig`.
- The proposal note names the bad names for which `Object.hasOwn(r.config.proposals, name)` holds.
- The texts that are not pinned use the proposals in `summary.md`.

## Tests (tables)

- **Pinned output:** with `gitWrite` defined and origin `composer`, `/gate-on git-write` gives `active: ["git-write"]`, and its message equals `tests/fixtures/readme-gate-on.txt`, read with `readFileSync`.
- **Summaries:** two profiles; an already active name (an `Already active:` line, no duplicate in `active`, and no `Switched on:` line when every name was active); a profile with ask and deny rules (`asks:` and `denies:` lines after `allows:`); a profile with no rules (`<name> adds no rules`).
- **Unknown names:** `/gate-on nope` leaves `active` unchanged and lists the valid names.
- **Prototype-chain names:** `constructor`, `__proto__` and `toString` are reported as unknown.
- **All-or-nothing:** a valid name plus an unknown one activates nothing, and several bad names are reported together.
- **Reserved names:** `all` and `baseline` are reported as reserved; `all git-write` activates nothing; `all x` reports `all` as reserved.
- **Proposals:** a name in `proposals` but not in `profiles` adds the proposal note.
- **No arguments:** usage plus the available names. When not set up, the hint instead.
- **Odd spacing:** `"  a   b "` parses to `["a", "b"]`, `"a,b"` to `["a,b"]`, and `"a b a"` to `["a", "b"]`.
- **Not set up:** nothing is activated and the hint is returned.
- **Invalid config (`ok: false`):** nothing is activated and the message says why.
- **Origin rows (`it.each`):**
  - `composer`, `bridge`, and `sdk` with `headless` false or unset are allowed (the `sdk`-unset row is the plan's only test that an unset `headless` reads as false);
  - `sdk` with `headless` true is refused;
  - `channel`, `peer`, `peer-send-message`, `scheduled-trigger`, `coordinator`, `plugin`, `task-notification`, `projects-relay`, `observer`, `observer-activity`, `auto-continuation`, `unclassified`, `slack-ping` and `not-a-kind-yet` are refused.

  Each refused row returns the same `gate` with the refusal text.

## Checks

- Coverage stays at 95% on `commands.ts`.
- `npm run check` passes.
