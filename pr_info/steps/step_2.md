# Step 2: `explain.ts` decision text and notes, fixtures, module docs

## LLM prompt

Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_2.md`), then implement step 2 only. Step 1 (`parseExplainArgs`) is done. Work test-first: write `tests/explain-text.test.ts` (the per-source table test composing `gateDecision` with `explainText`, then the three fixture tests), see it fail, then add `explainText` to `plugin/hooks/explain.ts`. Write each fixture file from the test's actual output only once you have checked it by eye against the expectations below. Update `.claude/CLAUDE.md` and `docs/architecture/architecture.md` in the same commit. Use the `mcp__mcp-workspace__*` tools. Run `npm run format`, then `npm run check`, and confirm `npm run test:coverage` reaches 95% on `explain.ts`; then `git_commit` (explicit `paths`, message `feat(hooks): format /gate-explain results with notes`) and `git_push`. If `gateDecision` behaves differently from what a row below expects (the issue's facts no longer hold), write one line to `pr_info/.blocked.txt` and stop. If a write to `.claude/CLAUDE.md` is refused by a guard, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- Modify: `plugin/hooks/explain.ts`
- New: `tests/explain-text.test.ts`
- New: `tests/fixtures/readme-gate-explain-bash.txt`, `readme-gate-explain-json.txt`, `readme-gate-explain-agent.txt`
- Modify: `.claude/CLAUDE.md`, `docs/architecture/architecture.md`

## WHAT

```ts
import type { Call, ChainEntry, Decision, Source } from "./policy";

interface ExplainFlags {
  // not exported
  setUp: boolean;
  configOk: boolean;
  headless: boolean;
  versionOk: boolean | undefined;
  agent: boolean;
}

/** The dry-run report of one decision: its fields, the rule chain as decide walked it, and what explain cannot see. */
export function explainText(d: Decision, flags: ExplainFlags): string;

// private
function notesOf(d: Decision, f: ExplainFlags): string[];
function isConversion(d: Decision, f: ExplainFlags): boolean;
function chainLine(e: ChainEntry): string;
```

## ALGORITHM

```text
isConversion = f.setUp && f.headless && d.verdict === "deny"
               && CONVERTIBLE.includes(d.source) && d.chain?.at(-1)?.cls !== "deny"
notes = []
if f.agent -> push APPROX_AGENT  else if isConversion -> push APPROX_HEADLESS
push ...sourceNotes(d)                          // see table
if f.versionOk !== true && d.source !== "version" -> push VERSION_NOTE
if d.verdict !== "deny" -> push MANAGED;  if !f.configOk -> push CONFIG_INVALID;  if !f.setUp -> push NOT_SET_UP
```

`CONVERTIBLE = ["rule", "guard", "bash-downgrade", "malformed", "version"]` (mirrors the private `MOD_ASKS` in `gate.ts`; the table test pins it).

Source notes (`sourceNotes(d)`):

| Case                                                             | Notes                                                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `allow`, source `rule`                                           | `unless Claude Code denies, or asks from a setting, hook or plugin`                      |
| source `claude-code` (non-deny)                                  | `unless Claude Code denies or asks`, `Claude Code's own verdict was assumed to be allow` |
| source `version`                                                 | non-deny: `unless Claude Code denies`; always: VERSION_NOTE                              |
| source `ceiling`                                                 | `the organisation's ceiling decided this call; explain passes no ceiling`                |
| other non-deny (`rule`/`guard`/`bash-downgrade`/`malformed` ask) | `unless Claude Code denies`                                                              |
| any other deny                                                   | none                                                                                     |

Fixed texts:

- `NOT_SET_UP` = `not set up: only the path guard's denies apply; everything else keeps Claude Code's verdict` (exact; #50 checks it).
- `MANAGED` = `an organisation's managed settings may still ask or deny`.
- `CONFIG_INVALID` = `config invalid: /gate-check shows the errors`.
- `VERSION_NOTE` = `the Claude Code version check did not pass: the mod's allow rules are off`.
- `APPROX_AGENT` = `approximation: explained as an unbound subagent; a real assignment could allow this call`.
- `APPROX_HEADLESS` = `approximation: a headless run turned the mod's ask into this deny`.

## DATA (layout; the fixtures pin it)

```text
verdict: ask
source: bash-downgrade
rule: -
profile: -
message: mode-gate: no active rule allows this Bash command. Bash runs only ...
chain:
  3 allow Bash(gh issue edit *) [baseline] skipped: command contains a Bash metacharacter
notes:
  - unless Claude Code denies
  - an organisation's managed settings may still ask or deny
```

- An absent field prints `-` (as `/gate-why` does). An absent `message` (a `claude-code` stand-in) prints `message: -`.
- `chain: -` when `d.chain` is undefined or empty; else one line per entry: `  <step> <cls> <text>`, then ` [<profile>]` when set, then ` skipped: <reason>` when set. Printed as given; no entries added.
- `notes: -` when there are none (an exact main-session deny).
- Lines joined with `\n`, no trailing newline (the fixture files then hold no trailing newline, or the test compares with `trimEnd`; pick one and keep it for all three).

## Tests first (`tests/explain-text.test.ts`)

Helpers: build `GateInput` as `tests/gate-path.test.ts` does (`claude: { decision: "allow" }`, `withChain: true`), with rule sets from `parseRule`. Each row runs `gateDecision`, then `explainText`, and asserts verdict, source and the exact notes list.

Table rows (one per source, call kind and headless state):

- `rule` allow (`allow mcp__mcp-workspace__read_file`, `read_file {"file_path": "README.md"}`) → allow note + MANAGED.
- `claude-code` (`Edit {"file_path": "src/x.ts"}`, no rule) → both claude-code notes + MANAGED.
- `bash-downgrade` (`Bash npm install`) → `unless Claude Code denies` + MANAGED.
- `bash-downgrade` with `allow Bash(gh issue edit *)` and `gh issue edit 1 && rm -rf .` → chain line with `skipped: command contains a Bash metacharacter`.
- Two matching denies → only the first in the chain.
- `rule` ask, `guard` ask, `malformed` ask (hand-built `{ toolName: "Bash", input: {} }`) → `unless Claude Code denies` + MANAGED.
- `malformed` under `deny Bash` → `rule` deny, no notes (exact).
- Guard deny (`guards: [{ kind: "deny", message }]`) → exact, one-entry chain, no notes.
- `version` (`versionOk: false`, `allow Bash(git status)`, `Bash git status`) → `unless Claude Code denies`, VERSION_NOTE once, MANAGED.
- `versionOk: undefined`, non-Bash call whose only allow is a mod rule → source `claude-code`, notes include VERSION_NOTE after the claude-code notes.
- `ceiling` (`ceiling: "deny"`) → ceiling note, nothing else.
- Headless, set up: `rule` ask → deny flagged APPROX_HEADLESS; `deny` rule → exact; guard deny → exact; `bash-downgrade`, `malformed` → flagged; `version` (chain `[]`) → flagged; `subagent-bash` deny → not a conversion (only APPROX_AGENT when `agent`); `ceiling` → not flagged.
- Headless, set up, guard ask (`guards: [{ kind: "ask", message }]`) → `deny`, last chain entry `cls: "ask"`, flagged APPROX_HEADLESS (pins `"guard"` in `CONVERTIBLE`).
- Headless and not set up: guard deny (no chain) → exact, NOT_SET_UP only.
- Not set up, no guard → `claude-code` allow with NOT_SET_UP last; `chain: -`.
- `configOk: false` → CONFIG_INVALID line.
- `agent: true` + `subagent-bash` deny → APPROX_AGENT.
- All notes together (agent, version source off, non-deny, config invalid) → exact fixed order.

Fixture tests (rebuild `depsFor`: `effectiveSet(effectiveInput(gate, call.agentId))`, `redirectHint(cmd, {})`, `availableProfiles(gate, call.agentId)`; gate is `withConfig(undefined, okResult({ baseline: <empty RuleSet>, profiles: {} }))`, because `okResult` in `tests/commands-fixtures.ts` returns a `LoadResult`, not a `LoadedGate`. Its default baseline allows `Bash(git status)`, so pass an empty one. The agent fixture strips this same gate):

- `readme-gate-explain-bash.txt`: `Bash npm install`, `ask`, `bash-downgrade`, `versionOk: true`.
- `readme-gate-explain-json.txt`: `mcp__mcp-workspace__edit_file {"file_path": ".claude/settings.json"}`, guard from `hitOf(call)` in `tests/guards-fixtures.ts` (`guardTargets` + `checkPaths`, hand-built `CTX`, `resolved: []`), `deny`, `guard`, one-entry chain, no notes.
- `readme-gate-explain-agent.txt`: parse `--agent a1 Bash git status`, the same `withConfig` gate stripped (`{ ...gate, assignments: {}, pending: {} }`), `versionOk: true`, `agent: true` → `subagent-bash`; message `mode-gate: Bash runs only the commands an allow rule holds. use a read-only git tool if one is available. stop and report this step to your parent`; then APPROX_AGENT.

Each fixture test reads the file with `readFileSync` and compares the whole text.

## HOW (docs, same commit)

- `.claude/CLAUDE.md`: add `explain.ts` to the `test:coverage` row; add an Architecture rules line: "`plugin/hooks/explain.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the `/gate-explain` argument parsing and the text of a dry-run decision with its notes."
- `docs/architecture/architecture.md`: matching Modules table row and Rules line, worded like the `assignment.ts` and `log-format.ts` ones.
- `explainText` gets a `/** */` doc comment passing the jsdoc rules.
