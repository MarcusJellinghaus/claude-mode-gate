# Step 6: Logging on the `tool.call` deny and the Claude Code deny paths

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_6.md`. Implement only this step, test first. In `plugin/hooks/register.ts`, log the `tool.call` denies and the Claude Code deny in `tool.check`, through step 5's `logDecision`. The Claude Code deny path wraps the lazy load and the log call in one try/catch and always returns Claude Code's deny. Add the kit rows to `plugin/tests/tool-hooks.test.ts` and finish the log docs listed below. Finish with `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, and `git_push`.

## Acceptance criteria covered

- **Which calls log:**
  - `tool.call` adds one entry for a deny and none otherwise.
  - A Claude Code deny in `tool.check` adds one entry.
  - A query without `tool_use_id` adds one entry without `toolCallId`.
- **Secrets:** the fake Claude Code deny with `FAKE-SECRET-123` gives source `claude-code` and `rule` null, and the secret appears nowhere in the file. A Bash command holding a fake secret is never written.
- **Claude Code deny path:** a throwing log write, lazy load or `session.id`, with an approver present, still returns Claude Code's deny.
- `agent` is `main` without an agent id, else the agent id; `tool` is null when `toolName` is not a string.

## WHERE

- `plugin/hooks/register.ts`, `plugin/tests/tool-hooks.test.ts`.
- `README.md`, `CHANGELOG.md`, `docs/design.md`.

## WHAT

No new functions: both paths call step 5's `logDecision`.

## HOW

- **`tool.check`, Claude Code deny branch:**

  ```ts
  if (claude.decision === "deny") {
    try {
      const g = await loadedGate($);
      await logDecision($, g, callFromToolCheck(e), { verdict: "deny", source: "claude-code" });
    } catch {
      // Claude Code's deny stands whatever the lazy load or the log does.
    }
    return claude;
  }
  ```

- **`tool.call`:** keep the `callFromToolCall(e)` result in a `call` constant. If `d.verdict === "deny"`, `await logDecision($, g, call, d)` before returning `{ deny }`. An allowed call logs nothing here: its `tool.check` logs it.
- **Keep the log call in the hook bodies only**, as in step 5.
- **`check:catch`** counts parentheses in `register.ts` without skipping comments or strings, so keep the comments above free of parentheses.
- **The `.catch` paths do not log.** That is a known gap, documented below.

## ALGORITHM

```text
tool.check: claude = await next(e)
  if claude.decision === "deny":
    try { g = await loadedGate($); await logDecision($, g, callFromToolCheck(e), { verdict: "deny", source: "claude-code" }) }
    catch {}
    return claude
  ... normal path as in step 5

tool.call: call = callFromToolCall(e); d = gateDecision(...)
  if d.verdict === "deny": await logDecision($, g, call, d); return { deny: answerOf(d).reason }
  return next(e)
```

## DATA

The Claude Code deny entry: `verdict` `deny`, `source` `claude-code`, `rule` and `profile` null, plus the usual `time`, `agent`, `tool`, `toolCallId` and `session` fields.

## Tests first (`plugin/tests/tool-hooks.test.ts`)

Reuse step 5's `LOG` and `entries` helpers.

1. **`tool.call`:**
   - A subagent Bash deny via `$.tool.call` gives exactly one entry (`subagent-bash`) and no `tool.check` in `h.log`.
   - An allowed Bash via `$.tool.call` gives exactly one entry, the check's.
2. **Claude Code deny with a secret:** `check: () => ({ decision: "deny", rule: 'Bash(curl -H "Authorization: Bearer FAKE-SECRET-123" *)' })` returns Claude Code's object, and gives one entry with `source: "claude-code"` and `rule: null`. `FAKE-SECRET-123` is absent from `h.file(LOG)`.
3. **Claude Code deny stays a deny with `approver: "person"`:**
   - With a `write` option that returns true.
   - With `sessionId: null`: the entry has no `session`.
   - With `root: null` and no session start: the lazy load throws.

   Each returns `decision: "deny"`, not the fail-closed ask.

4. **Input never written:** a Bash `curl -H "Authorization: Bearer FAKE-SECRET-123" x`, allowed or asked, leaves no `FAKE-SECRET-123` in the file.
5. **`tool_use_id`:** with it, the entry has `toolCallId`; without it, the key is absent. `agent` is `main`, or `a1` with `agentId: "a1"`. `tool` is null for a non-string tool.

## Docs (same commit)

- **`docs/design.md`, Decision log:**
  - Every verdict is logged: `tool.call` logs its denies, `tool.check` every verdict, the Claude Code deny included. Queries without `tool_use_id` are logged without `toolCallId`.
  - Claude Code's rule string is never logged.
  - Known gap: the `.catch` paths are not logged.
- **`docs/design.md`, Failure:** replace "A Claude Code deny never reaches the `tool.check` handler: the hook returns it before any mod code runs." with: the handler returns Claude Code's deny after a logging step wrapped in its own try/catch, so the deny is returned in every case.
- **`README.md`, "Decision log" section:** every verdict is logged, queries without `tool_use_id` included; `.catch` paths are not logged.
- **`CHANGELOG.md`:** change step 5's entry to "Decision log: every verdict is written to `logs/mode-gate.log.jsonl`, the newest 1000 kept, without arguments."

## Commit

`feat(log): log tool.call denies and Claude Code denies`
