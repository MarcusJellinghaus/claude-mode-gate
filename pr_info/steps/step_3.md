# Step 3: `log-lines.ts` — the `check` line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) only. Follow
TDD: write `tests/log-lines-check.test.ts` first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-lines.ts`: new exports.
- `tests/log-lines-check.test.ts` (new).
- `plugin/hooks/paths.ts`: `isUnder` and `driveOf` move here from `guards.ts` unchanged and are
  exported, with the helpers they need (`isNormal`, `startsWith`, `isInside`). Step 7 uses them too.
- `plugin/hooks/guards.ts`: imports what it still uses from `paths.ts`; no second copy stays.
- `tests/paths.test.ts`: cases for the two moved functions.
- `docs/design.md` "Code structure" and `docs/architecture/architecture.md`: the `paths.ts` entries
  name them.

## WHAT

```ts
/** A Bash command is cut at this many characters, an MCP argument at MAX_ARG. */
export const MAX_COMMAND = 1000;
export const MAX_ARG = 200;
/** The server of an `mcp__<server>__<tool>` name: the part up to the first "__" after the prefix. */
export function mcpServerOf(tool: string): string | undefined;
/** What a `check` line records about one permission decision; no file contents, no tool output. */
interface CheckFacts {
  call: Call; // from policy.ts
  decision: Pick<Decision, "verdict" | "source" | "rule" | "profile">;
  ceiling?: Verdict; // effective ceiling, as today
  claude?: {
    reason?: string;
    rule?: string;
    hook?: string;
    setting?: string;
    plugin?: string;
    ceiling?: string;
  };
  active: readonly string[];
  approver?: string; // "person", "host" or "none"; absent only on a tool.call deny, which is asked of nobody
  readOnly?: boolean;
  skills: readonly string[]; // newest first, this loop
  agentType?: string; // logged as null when unknown
  promptId?: string;
  root: string | undefined; // session root, for insideRoot; undefined when it could not be read
}
/** The fields of a `check` line; the write queue adds kind, time and session. */
export function checkFields(f: CheckFacts): Record<string, unknown>;
/** The logged part of a call's input, masked before it is cut; step 4's `prompted` line uses it too. */
function inputFields(tool: unknown, input: unknown): Record<string, unknown>; // private

// paths.ts, moved from guards.ts
/** Whether a path is a folder or lies under it, both in compare form; false when either cannot be read. */
export function isUnder(path: string, dir: string, drive: string | undefined): boolean;
/** The drive a drive-less path takes: the one of the project folder. */
export function driveOf(projectDir: string | undefined): string | undefined;
```

## HOW

- Imports `BASH_METACHARACTERS` and types from `policy.ts`, and `isUnder`/`driveOf`/`joinPath`/`isRooted`
  from `paths.ts` (the arch rule from step 2 allows both).
- **Mask before cutting.** A cut can remove a closing quote, so each value is masked first: `maskText`
  for a string, `maskDeep` before `JSON.stringify` for any other value. The logged full length is that
  of the masked text. The queue's own masking stays as the last net.
- `CheckFacts` is not exported: callers pass an object literal, and knip rejects unused exports.
- **`insideRoot`.** A path that starts with `~` is never joined to the root: that would log a home file as
  inside the project. The builder does not know the home folder, so it logs `null` (unknown), as it does
  without a root. Any other path that is not rooted is joined to the root.
- `approver` is logged as given. The engine leaves it out when nobody can be asked; step 10 passes that
  as `"none"`.
- **Named fields only.** `inputFields` picks the fields listed under ALGORITHM and never spreads the
  input, so an `Agent` prompt or a `Workflow` script is never logged. A tool not listed there logs its name
  only.
- Field names `tool`, `toolCallId`, `agent`, `verdict`, `source`, `rule`, `profile` match today's
  `logLine`, so `/gate-why` keeps its row format.
- `rule` and `profile` are the mod's rule and profile only (sources `rule` and `version`), as today;
  Claude Code's rule goes in `claude.rule` (masked later by the queue).

## ALGORITHM

```text
base = { ...inputFields(tool, input),   (first, so no input-derived field can overwrite a later one)
         tool, toolCallId?, agent: call.agentId ?? "main", verdict (ask under an ask ceiling), source, rule, profile,
         active, claude?, ceiling?, approver?, readOnly?, skills: skills.slice(0, 5),
         agentType: agentType ?? null, promptId?,
         insideRoot: only with a path: root undefined or path starts with "~" -> null,
                     else isUnder(isRooted(path) ? path : joinPath(root, path), root, driveOf(root)) }
inputFields: only the fields named here, never a spread of the input; any other tool -> {}
Bash  -> command: cutText(maskText(command), MAX_COMMAND),
         metachars: BASH_METACHARACTERS.some(m => command.includes(m)) (on the unmasked command)
file  -> path (file_path | notebook_path | path) in full
mcp__ -> server: mcpServerOf(tool),
         args: the input without content keys (content, old_string, new_string, new_source),
         each value cutText(string ? maskText(v) : JSON.stringify(maskDeep(v)), MAX_ARG);
         a value under a secret-named key is masked whole (run maskDeep over args first)
Skill -> skill: input.skill
```

## DATA

A plain JSON object; absent optional facts are left out, `rule` and `profile` are `null` when no mod
rule matched (as today).

## TESTS

- `tests/log-lines-check.test.ts`, table-driven:
  - Bash: command kept, cut above 1000 with its length, each metacharacter (`&&`, `;`, `|`, `$()`,
    backticks, newline) sets `metachars`, a plain command does not;
  - Write and Edit: path logged, `content`, `old_string` and `new_string` never present (negative
    test); `insideRoot` true, false, relative, and `..` escaping the root; `~/x` and `~` give `null`, never
    `true` (negative test), and so does a missing root;
  - named fields only (negative tests): an `Agent` call with a `prompt` and a `Bash` call with a
    `description` log neither value; an unlisted tool with `verdict`, `tool`, `agent` and `message` keys in
    its input logs none of those values, and `verdict`, `tool` and `agent` stay the decision's and the
    call's; an MCP call with the same keys has them only inside `args`; an MCP call with `content`,
    `old_string`, `new_string` and `new_source` logs none of them;
  - `approver`: `person`, `host` and `none` logged as given, no field when absent;
  - MCP: server parsed, a name without `__` after the server, arguments cut at 200, non-string
    argument stringified before cutting;
  - secrets across a cut (negative tests, the raw secret is absent): a Bash command whose
    `API_KEY="…"` value starts before character 1000 and ends after it, and an MCP object argument
    whose `password` value crosses character 200;
  - `agentType` is `null` when not given;
  - verdict: allow under an `ask` ceiling logs `ask`; Claude Code's verdict keeps `rule: null` and
    carries `claude.rule`;
  - skills capped at 5, newest first; `agent` is `main` without an agent id.
- `tests/paths.test.ts`: `isUnder` for the folder itself, a child, a parent, a sibling with the same
  prefix (`logs-old`), `..`, letter case and an unreadable spelling; `driveOf` with and without a drive.
  The guard tests stay unchanged and green, which shows the move changed nothing.
- Integration: none.
