# Step 4: `log-lines.ts` — the event lines

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_4.md`) only. Follow
TDD: write `tests/log-lines-events.test.ts` first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-lines.ts`: new exports.
- `tests/log-lines-events.test.ts` (new).

## WHAT

Small field builders, one per line kind. Their inputs are structural interfaces declared in
`log-lines.ts` (a pure module cannot import `claude-code`); the engine's event objects satisfy them.
Read the exact classic field names from the laid types
(`plugin/.claude-plugin/types/claude-code/index.d.ts`) before writing the interfaces.

```ts
type Fields = Record<string, unknown>;
interface OriginLike {
  plugin: string;
  tier?: string;
}
export function toolsFields(tools: readonly { name: string; mcp: boolean }[]): Fields;
export function describedFields(
  e: { tool: string; provider?: OriginLike; mcpServer?: { type: string; origin?: string } },
  isDeferred: boolean,
): Fields;
export function offeredFields(
  e: { tool: string; provider?: OriginLike; agentId?: string; subagentType?: string },
  isOffered: boolean,
): Fields;
export function promptFields(e: ClassicPromptLike): Fields; // prompt id, source, permission mode; never the text
export function skillFields(e: SkillPromptLike): Fields; // name, source, plugin, path, allowed-tools
export function commandFields(e: { command: string; args: string }): Fields;
export function agentFields(f: AgentFacts): Fields; // from agent.spawn or classic.SubagentStart
export function judgeFields(
  tool: string,
  toolCallId: string | undefined,
  agentId: string | undefined,
  verdict: unknown,
): Fields;
export function promptedFields(e: ClassicPermissionRequestLike): Fields;
export function deniedFields(e: ClassicPermissionDeniedLike): Fields;
export function doneFields(e: ClassicPostToolLike, failed: boolean): Fields;
```

## HOW

- `agent` is always `main` or the agent id (`agentId` / classic `agent_id`), as on `check` lines.
- MCP server: from `provider.plugin` `mcp:<server>` where present, else `mcpServerOf(tool)`; from the
  classic `mcp_server` (`name`, `source`) on `prompted`, `denied` and `done`.
- `doneFields` never reads `tool_response`; it logs `toolCallId` (`tool_use_id`), `ok`, `error` and
  `interrupted` (failure only), `durationMs`, permission mode, prompt id, agent type, MCP server.
- `promptedFields` logs `permission_suggestions` as given (the queue masks them).
- `agentFields` takes `{ agentId?, agentType?, permissionMode?, model?, background?, fork?,
parentAgentId?, profiles? }` and leaves absent facts out.

## ALGORITHM

```text
each builder: pick the named fields, rename to camelCase, drop undefined
server(e) = provider?.plugin startsWith "mcp:" ? rest : mcpServerOf(tool)
tools: map each { name, mcp, server: mcp ? mcpServerOf(name) : undefined }
```

## DATA

Plain JSON objects, without `kind`, `time` and `session` (the queue adds them).

## TESTS

- `tests/log-lines-events.test.ts`, one table per builder: fields present, absent facts left out,
  `agent` naming (`main` versus id), server from `provider` and from the name fallback, and negative
  tests: `doneFields` with a `tool_response` never logs it, `promptFields` never logs the prompt text.
- Integration: none.
