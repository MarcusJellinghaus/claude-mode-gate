# Step 3: the /gate-off transition

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) test-first. It builds on steps 1–2 in `plugin/hooks/commands.ts` and reuses `parseNames`, `mayToggle`, `findProfile`, `line` and `lines`. Use the mcp-workspace tools for every file and git operation. Write the failing tests, then the code, then run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(commands): add the /gate-off transition`.

## WHERE

- `plugin/hooks/commands.ts`: `gateOff`.
- New `tests/commands-gate-off.test.ts`.
- New `tests/fixtures/readme-gate-off.txt`, which holds exactly `Switched off: git-write` and `Active: none` on two lines, with no trailing newline.

## WHAT

```ts
export function gateOff(gate: LoadedGate, args: string, kind: string): Outcome;
```

`gateOff` changes only `active`. Revoking delegated copies is Draft 06's `revoke`, applied later in `register.ts`, so nothing here imports `assignment.ts`.

## ALGORITHM

```text
gateOff(g, args, kind):
  if !mayToggle(kind, g.headless): return refusal("gate-off", ...)
  if notSetUp(g.config) and active empty: return "Nothing is active (not set up — run /gate-setup)"
  names = parseNames(args); if empty: return usage + "Active: <names|none>"
  if "all" in names: if names.length > 1 return usage; else clear active, "Switched off: <was>" or "Nothing was active", "Active: none"
  known(n) = active.includes(n) or (config ok and findProfile(profiles, n)); unknown = names not known
  if unknown: return unchanged + "Unknown: ..." + "Active: ..." + "Nothing switched off."
  off = names in active; return { ...g, active: active minus off } + Switched off, Not active, Active
```

## DATA

- `Active: <names>` keeps switch-on order, joined with `, `. An empty list prints `Active: none`.
- A name in `active` always counts as known, even when the current config does not define it.

## Tests (tables)

- **Pinned output:** with `active: ["git-write"]`, `/gate-off git-write` gives `active: []`, and its message equals `tests/fixtures/readme-gate-off.txt`.
- **Several profiles:** switching one off leaves `Active: <the rest>` in switch-on order.
- **`all`:**
  - with profiles active, it clears them and prints `Switched off: <names>` then `Active: none`;
  - with none active, it prints `Nothing was active` then `Active: none`;
  - `all x` is a usage error and nothing changes.
- **Unknown names:** nothing changes and the unknown names are reported. With one known active name plus one unknown name, the active one stays on.
- **Inactive names:** a known inactive name prints `Not active: <name>` and is not an error. The other valid names are still switched off, and `Switched off` comes before `Not active`.
- **No arguments:** usage plus the active profiles.
- **Not in the config:** a name in `active` that the current config does not define is switched off.
- **Failed config:** active names can still be switched off.
- **Not set up:** with nothing active, the message says nothing is active.
- **Origin rows:** the same `it.each` list as step 2, run against `gateOff`.

## Checks

- Coverage stays at 95% on `commands.ts`.
- `npm run check` passes.
