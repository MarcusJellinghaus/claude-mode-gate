# Step 4: the `/gate-explain` command

## LLM prompt

Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_4.md`), then implement step 4 only. Steps 1 to 3 are done: `parseExplainArgs`, `explainText` and the private `guardList` exist. Work test-first: update the command pins and add the kit rows below, see them fail, then add the `COMMANDS` entry and the `gate-explain` `command.run` hook in `plugin/hooks/register.ts`. Update `README.md`, `CHANGELOG.md` and `docs/design.md` in the same commit (a behaviour change carries its docs). Use the `mcp__mcp-workspace__*` tools. Run `npm run format`, then `npm run check`; then `git_commit` (explicit `paths`, message `feat(hooks): add /gate-explain`) and `git_push`. If a kit row cannot be written with the harness as it is (for example the kit rejects a call shape), write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- Modify: `plugin/hooks/register.ts`
- Modify: `plugin/tests/gate.test.ts`, `plugin/tests/guard-hooks.test.ts`, `plugin/tests/tool-hooks.test.ts` (no new kit file: a new file calling `on(...)` would need the `eslint.config.js` override list changed)
- Modify: `README.md`, `CHANGELOG.md`, `docs/design.md`

## WHAT

```ts
// COMMANDS, after gate-why:
{
  name: "gate-explain",
  description: "Dry run one call and show the verdict and the rule chain",
  argumentHint: "[--agent <id>] <tool> <input>",
  immediate: true,
}

// Private: maps the stored gate to explainText's plain flags, as bandInput does for bandText.
function explainFlags(g: LoadedGate, agent: boolean): Parameters<typeof explainText>[1];
```

## ALGORITHM (hook body)

```text
parsed = parseExplainArgs(e.args); if "usage" in parsed -> return { text: parsed.usage }
lg = await loadedGate($); call = parsed.call; setUp = !notSetUp(lg.config)
g = call.agentId === undefined ? lg : { ...lg, assignments: {}, pending: {} }
{ guards } = await guardList($, g, call, setUp, lg.headless === true)
d = gateDecision({ call, claude: { decision: "allow" }, setUp, versionOk: lg.versionOk,
                   headless: lg.headless === true, withChain: true, deps: depsFor(g, guards) })
return { text: explainText(d, explainFlags(lg, call.agentId !== undefined)) }
```

- `.catch(() => ({ text: failureText("gate-explain") }))`.
- No `logDecision`, no `showToast`, no `recordSpawn`, no `isTextDisplayOnly`.
- `explainFlags`: `{ setUp: !notSetUp(g.config), configOk: g.config.ok, headless: g.headless === true, versionOk: g.versionOk, agent }`.
- Keep all texts in `explain.ts` (the `check:catch` paren counter ignores strings).

## DATA

Returns `{ text: string }`.

## Tests first (kit rows)

`plugin/tests/gate.test.ts`:

- Pins: `NAMES` gets `"gate-explain"`; title "session.start registers the six commands as immediate"; `hinted` is `["gate-on", "gate-off", "gate-why", "gate-explain"]`; `toHaveLength(6)` in the `startLoads` loop.
- Usage: `run("gate-explain", "")` → text is the usage; result has no `isTextDisplayOnly`.
- Test config (baseline `allow: ["mcp__mcp-workspace__read_file"]`): `read_file {"file_path": "README.md"}` → text contains `verdict: allow`, `source: rule`, the allow note and the managed-settings note.
- Parity with `tool.check`: for `Bash npm install` (source `bash-downgrade`), `/gate-explain` and `$.tool.check({ tool: "Bash", input: { command: "npm install" }, approver: "person" })` give the same verdict, and the explain text contains `message: <reason>`.
- No side effects, after `session.start`: run explain on an accepted `Agent` call whose marker names a held delegable profile, and on a protected-path `Edit` (a guard deny, which would toast live). Afterwards the gate's `pending` and `assignments` are unchanged, `h.toasts` is empty, and `h.log` has no `fs.write` of the log file.
- Assignment guard: `Agent {"prompt": "mode-gate-profiles: x\n..."}` with `x` unknown, not held, or non-delegable → `deny`, `guard`, text names `x`; with `x` switched on and delegable → not a guard deny. `--agent a1 Agent {...marker x...}` → guard `deny` for any `x`.
- `--agent a1`: with a profile active whose `deny` has `Edit`, `--agent a1 Edit {"file_path": "src/x.ts"}` → `deny` and the approximation note.
- A real assignment changes nothing: config with a profile `git-status` whose `allow` has `Bash(git status)`, and `seed: { assignments: { a1: { parent: "main", profiles: ["git-status"] } } }`. `--agent a1 Bash git status` still shows `subagent-bash` with the generic subagent hint (`stop and report this step to your parent`) and the approximation note. Without the strip (`assignments: {}`, `pending: {}`), the bound `a1` would hold `git-status` and get `allow`, so this row fails if the strip is missing. The seed must land before explain reads state: run `session.start` (or `/gate-on`) first. The harness merges the seed into the first `gate` write, and `loadedGate` returns the mod's own gate, which does not have the seed merged in.
- `gate.headless` undefined reads as false: with no `session.start` (so `headless` is unset), `/gate-explain Bash npm install` shows `verdict: ask` and no approximation note. After `session.start(begin(false))` (headless) the same call shows `verdict: deny` with the headless approximation note.
- Not set up (`files: {}`, so no config file): `Edit` of `/repo/.claude/settings.json` → guard `deny` and the not-set-up note; `Edit {"file_path": "src/x.ts"}` → `allow`, `claude-code`, not-set-up note.
- Failed config (the file's existing `BROKEN` files option) → the config-invalid line.
- `.catch`: `harness(on, { root: null })`, no `session.start`, `run("gate-explain", "Bash ls")` (valid arguments, so the hook reaches `loadedGate`, which rejects) → text is `mode-gate: /gate-explain failed, nothing changed.` and `h.writes` is empty. Model it on the existing "fails closed and writes nothing when its load throws" rows.

`plugin/tests/guard-hooks.test.ts`:

- Path parity: `stat` fake where `/repo/docs/notes.md` resolves to `/home/u/.claude/settings.json`; `/gate-explain Edit {"file_path": "docs/notes.md"}` and `$.tool.check(edit("docs/notes.md", "person"))` both deny with the same reason text.

`plugin/tests/tool-hooks.test.ts`:

- Subagent parity: under `configured({})`, `/gate-explain --agent a1 Bash ls` shows `subagent-bash` and `message: ${SUB_DENY}`, the same text as `$.tool.call({ ...LS, agentId: "a1" })`'s `deny`; `/gate-explain --agent a1 Bash` (nothing after it) shows `message: ${SUBAGENT_BASH}. ${REPORT}`.

## HOW (docs, same commit)

- `README.md`: add `/gate-explain [--agent <id>] <tool> <input>` to the command list: what it shows, that it assumes Claude Code allows, that `--agent` results are approximations, and that it writes nothing.
- `CHANGELOG.md`: one entry for `/gate-explain` and the shared guard list.
- `docs/design.md`:
  - the `/gate-explain` paragraph: allow-rule note now "unless Claude Code denies, or asks from a setting, hook or plugin";
  - the same paragraph: a result is exact for a rule or guard deny on a main-session call, also headless when the deny rule or guard fired, and a not-set-up path-guard deny; list the notes (managed settings, version, ceiling, assumed allow, not set up, config invalid) and their order;
  - `gate.ts` entry: "used by `tool.call`, `tool.check` and `/gate-explain`"; replace "explain calls it with explicit lists" with "explain uses the same `depsFor`, with assignments and pending records stripped for `--agent`";
  - `explain.ts` entry: argument parsing as well as the text of a decision;
  - the `subagentHint` sentence: for `--agent`, `/gate-explain` always shows the generic hint.
