# Step 4: Pure log parts: `logLine`, `appendLogLine`, `withLogFailing`

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_4.md`. Implement only this step, test first. Add `logLine` and `appendLogLine` to `plugin/hooks/log-format.ts` and `withLogFailing` to `plugin/hooks/commands.ts`, each with vitest tables. No wiring yet (steps 5 and 6 use them). Finish with `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, and `git_push`.

## Acceptance criteria covered (pure parts)

- **Entry fields:**
  - Exactly `time`, `verdict`, `source`, `rule`, `profile`, `agent`, `tool`.
  - Plus `toolCallId` only if the call carries one, and `session` unless it is undefined.
  - `agent` is `main` without an agent id. `tool` is null when `toolName` is not a string.
- **`rule` and `profile`:**
  - Set for source `rule` (for example `Bash(git commit *)` in `git-write`) and for source `version`.
  - Null for every other source, `claude-code` included, so Claude Code's rule string never appears.
- No entry contains tool input.
- Under an `ask` ceiling an allow is logged as `ask`.
- `appendLogLine(existingText, line, maxLines)` is pure. Its table test covers empty text, text without a trailing newline, exactly `maxLines`, one more, and a malformed old line kept as an ordinary line.
- Clearing `logFailing` returns the same object unless the flag is true.

## WHERE

- `plugin/hooks/log-format.ts`: add `import type { Call, Decision, Verdict } from "./policy";`.
- `plugin/hooks/commands.ts`: `withLogFailing`.
- `tests/log-format.test.ts`, `tests/commands-state.test.ts`.

## WHAT

```ts
// plugin/hooks/log-format.ts
/** One decision-log line as JSON: the verdict and what fired it, never the call's input or Claude Code's rule. */
export function logLine(facts: {
  decision: Pick<Decision, "verdict" | "source" | "rule" | "profile">;
  ceiling: Verdict | undefined; // the effective ceiling; an ask ceiling turns a logged allow into ask
  call: Call;
  session: string | undefined;
  now: number; // $.clock.now() milliseconds
}): string;

/** Appends one line and keeps only the newest maxLines, so the log stays a bounded window. */
export function appendLogLine(existingText: string, line: string, maxLines: number): string;

// plugin/hooks/commands.ts
/** Sets or clears the log-failing flag; the same gate comes back when nothing changes, so nothing is written. */
export function withLogFailing(gate: GateState | undefined, failing: boolean): GateState;
```

## HOW

- `logLine` is the only place that knows the entry shape. Steps 5 and 6 call it for every verdict, step 6 for the Claude Code deny (`{ verdict: "deny", source: "claude-code" }`).
- `withLogFailing` sits beside `reset` and `start`. It uses `initial()` when `gate` is undefined, which in practice is unreachable because logging needs a loaded gate.

## ALGORITHM

```text
logLine: d = facts.decision
  verdict = facts.ceiling === "ask" && d.verdict === "allow" ? "ask" : d.verdict
  named = d.source === "rule" || d.source === "version"
  entry = { time: new Date(now).toISOString(), verdict, source: d.source,
            rule: named ? d.rule ?? null : null, profile: named ? d.profile ?? null : null,
            agent: call.agentId ?? "main", tool: typeof call.toolName === "string" ? call.toolName : null,
            ...toolCallId if defined, ...session if defined }
  return JSON.stringify(entry)

appendLogLine: lines = existingText === "" ? [] : existingText.replace(/\n$/, "").split("\n")
  return [...lines, line].slice(-maxLines).join("\n") + "\n"

withLogFailing: base = gate ?? initial()
  return (base.logFailing === true) === failing ? base : { ...base, logFailing: failing }
```

## DATA

A log line, keys in this order:

```json
{
  "time": "1970-01-01T00:00:00.000Z",
  "verdict": "deny",
  "source": "rule",
  "rule": "Bash(git push *)",
  "profile": "git-write",
  "agent": "main",
  "tool": "Bash",
  "toolCallId": "t1",
  "session": "s1"
}
```

The file text always ends with `\n`.

## Tests first

`tests/log-format.test.ts`:

1. **First test (the issue's "How to start"):** a deny for tool `Bash` with input `{ command: "git push origin main" }`, source `rule`, rule `Bash(git push *)`, profile `git-write`, at `now: 0`, gives exactly the line above minus `toolCallId` and `session`, and does not contain `git push origin`.
2. **Table over sources:** `rule` and `version` keep `rule` and `profile`. `guard`, `bash-downgrade`, `subagent-bash`, `malformed`, `ceiling` and `claude-code` log null for both. The `claude-code` row passes a rule `Bash(curl -H "Authorization: Bearer FAKE-SECRET-123" *)`, and the line must not contain `FAKE-SECRET-123`.
3. **Fields:**
   - `Object.keys(JSON.parse(line))` equals the exact list, with and without `toolCallId` and `session`.
   - `agent` is `main`, or the agent id.
   - `tool` is null for `toolName: 42`.
   - A Bash input holding `FAKE-SECRET-123` never appears.
4. **Ceiling:**
   - Ceiling `ask` with allow gives `ask`.
   - Ceiling `ask` with deny stays `deny`.
   - Ceiling `undefined` with allow stays `allow`.
5. **`appendLogLine` table, `maxLines` 3:**
   - `""` gives `"n\n"`.
   - `"a\n"` gives `"a\nn\n"`.
   - `"a"` with no newline gives `"a\nn\n"`.
   - Exactly 3 old lines `"a\nb\nc\n"` give `"b\nc\nn\n"`.
   - 2 old lines give all three.
   - A malformed `"{oops\nb\n"` gives `"{oops\nb\nn\n"`.

`tests/commands-state.test.ts`:

- Clearing a gate whose flag is undefined or false returns the same object (`toBe`).
- Clearing a gate with `true` gives `logFailing: false`.
- Setting `true` on an unflagged gate gives `true`; setting it on a gate already `true` returns the same object.
- `withLogFailing(undefined, true)` gives `initial()` with `logFailing: true`, which covers the `undefined` branch.
- `reset` still keeps the flag.

`npm run test:coverage` must keep `log-format.ts` and `commands.ts` at 95% or more.

## Commit

`feat(log): add the pure log line, bounded append and log-failing transition`
