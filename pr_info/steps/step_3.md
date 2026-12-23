# Step 3: `log-lines.ts` — the `check` line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_3.md`) only. Follow
TDD: write `tests/log-lines-check.test.ts` first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-lines.ts`: new exports.
- `tests/log-lines-check.test.ts` (new).

## WHAT

```ts
/** A Bash command is cut at this many characters, an MCP argument at MAX_ARG. */
export const MAX_COMMAND = 1000;
export const MAX_ARG = 200;
/** The server of an `mcp__<server>__<tool>` name: the part up to the first "__" after the prefix. */
export function mcpServerOf(tool: string): string | undefined;
/** What a `check` line records about one permission decision; no file contents, no tool output. */
export interface CheckFacts {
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
  approver?: string;
  readOnly?: boolean;
  skills: readonly string[]; // newest first, this loop
  agentType?: string;
  promptId?: string;
  root: string; // session root, for insideRoot
}
/** The fields of a `check` line; the write queue adds kind, time and session. */
export function checkFields(f: CheckFacts): Record<string, unknown>;
```

## HOW

- Imports `BASH_METACHARACTERS` and types from `policy.ts`, and `normalisePath`/`joinPath`/`isRooted`
  from `paths.ts` (the arch rule from step 2 allows both).
- Field names `tool`, `toolCallId`, `agent`, `verdict`, `source`, `rule`, `profile` match today's
  `logLine`, so `/gate-why` keeps its row format.
- `rule` and `profile` are the mod's rule and profile only (sources `rule` and `version`), as today;
  Claude Code's rule goes in `claude.rule` (masked later by the queue).

## ALGORITHM

```text
base = { tool, toolCallId?, agent: call.agentId ?? "main", verdict (ask under an ask ceiling), source, rule, profile,
         active, claude?, ceiling?, approver?, readOnly?, skills: skills.slice(0, 5), agentType?, promptId? }
input = call.input without content keys (content, old_string, new_string, new_source)
Bash  -> command: cutText(command, MAX_COMMAND), metachars: BASH_METACHARACTERS.some(m => command.includes(m))
file  -> path (file_path | notebook_path | path) in full, insideRoot: normalised path under normalised root
mcp__ -> server: mcpServerOf(tool), args: each value cutText(string or JSON text, MAX_ARG)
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
    test); `insideRoot` true, false, relative, and `..` escaping the root;
  - MCP: server parsed, a name without `__` after the server, arguments cut at 200, non-string
    argument stringified before cutting;
  - verdict: allow under an `ask` ceiling logs `ask`; Claude Code's verdict keeps `rule: null` and
    carries `claude.rule`;
  - skills capped at 5, newest first; `agent` is `main` without an agent id.
- Integration: none.
