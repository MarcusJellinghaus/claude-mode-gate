# Step 7: `/gate-why [n]`

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_7.md`. Implement only this step, test first. Add `whyText` to `plugin/hooks/log-format.ts` (pinned output, fixture `tests/fixtures/readme-gate-why.txt`), register `/gate-why` as the fifth `COMMANDS` entry after `gate-check` with its `command.run` hook in `plugin/hooks/register.ts`, update the count pins in `plugin/tests/gate.test.ts` and the docs listed below. Finish with `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, and `git_push`.

## Acceptance criteria covered

- `/gate-why` output is exactly the pinned text, table-tested on `log-format.ts`: this session, all sessions, one entry, no entry, an invalid n with the usage line, and `-` for an absent rule, profile or tool.
- The pinned example lives in `tests/fixtures/readme-gate-why.txt` and is read by the vitest test.
- **Argument:**
  - The default n is 10; an explicit positive integer is honoured, with surrounding spaces trimmed.
  - `0`, `-3`, `abc`, `05`, a value beyond `Number.MAX_SAFE_INTEGER` and `1 2` print the usage line and show the default 10 entries.
- **Reading the log:** the path comes from `loadedGate`. A missing file shows the empty text; a rejected read returns the `.catch` text.
- **Session filter:**
  - Only this session's entries are shown; entries without `session` are excluded.
  - If `$.session.id()` rejects, the last n of all sessions are shown, and the header says so.
  - Malformed lines are skipped.
- **Registration:**
  - `/gate-why` is a `COMMANDS` entry after `gate-check`, with `immediate: true` and `argumentHint: "[n]"`.
  - The `NAMES` pin, the length check, the title count and `hinted` are updated.
  - Its `.catch` returns an error `{ text }`.
- Every `log-format.ts` export is used by `register.ts`.

## WHERE

- `plugin/hooks/log-format.ts`, `plugin/hooks/register.ts`.
- `tests/log-format.test.ts`, `tests/fixtures/readme-gate-why.txt` (new), `plugin/tests/gate.test.ts`.
- `README.md`, `CHANGELOG.md`, `docs/design.md`.

## WHAT

```ts
// log-format.ts
/**
 * The /gate-why text: the last n entries of this session, or of all sessions when the session
 * id is unknown; malformed lines are skipped and an invalid n falls back to 10 after a usage line.
 */
export function whyText(logText: string, args: string, session: string | undefined): string;
```

```ts
// register.ts: COMMANDS, appended after gate-check
{ name: "gate-why", description: "Show the last verdicts and the rule that decided them", argumentHint: "[n]", immediate: true },

on("command.run", { command: "gate-why" }, async ($, e) => {
  const g = await loadedGate($);
  const text = await readLog($, joinPath(g.config.logDir, LOG_FILE_NAME));
  const session = await $.session.id().catch(() => undefined);
  return { text: whyText(text, e.args, session) };
}).catch(() => ({ text: failureText("gate-why") }));
```

`readLog` comes from step 5. Whether the mod is set up does not matter here: the log is read as usual.

## ALGORITHM

```text
t = args.trim(); valid = t === "" || (/^[1-9]\d*$/.test(t) && Number.isSafeInteger(Number(t)))
n = t !== "" && valid ? Number(t) : 10
entries = lines of logText -> JSON.parse in try; keep plain objects with string time, verdict, source
if session !== undefined: entries = entries.filter(x => x.session === session)
shown = entries.slice(-n); scope = session !== undefined ? "this session" : "all sessions"
body = shown.length === 0 ? (session !== undefined ? "No verdicts logged in this session." : "No verdicts logged yet.")
     : [`Last ${shown.length} verdicts (${scope}):`, ...shown.map(row)].join("\n")
return valid ? body : USAGE + "\n" + body
row(x) = `${x.time} ${x.verdict} ${str(x.tool)} source=${x.source} rule=${str(x.rule)} profile=${str(x.profile)} agent=${str(x.agent)}`
str(v) = typeof v === "string" ? v : "-"
```

`USAGE` is `Usage: /gate-why [n]  (n is a positive integer, default 10)`, with two spaces before the parenthesis.

## DATA

`tests/fixtures/readme-gate-why.txt`, with no trailing newline, as the other `readme-gate-*.txt` fixtures:

```text
Last 2 verdicts (this session):
2026-10-09T10:15:00.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main
2026-10-09T10:15:07.000Z allow Bash source=rule rule=Bash(git commit *) profile=git-write agent=main
```

## Tests first

`tests/log-format.test.ts`:

1. **Pinned example:** build the two log lines with `logLine` (`now` = `Date.parse("2026-10-09T10:15:00.000Z")` and `+7000`, session `"s1"`). Then `whyText(log, "", "s1")` is `toBe` the content of `readFileSync("tests/fixtures/readme-gate-why.txt", "utf8")`.
2. **Table:**
   - **Session filter:** with entries of `s1`, `s2` and one without `session`, only `s1`'s are shown.
   - **All-sessions fallback:** `session` undefined shows every entry with the header `(all sessions)`.
   - **One entry:** header `Last 1 verdicts (this session):`.
   - **Empty:** no `s1` entry gives `No verdicts logged in this session.`; `""` with session undefined gives `No verdicts logged yet.`
   - **`-` for absent values:** `tool: null` and `rule: null`.
   - **Malformed lines skipped:** `{oops`, `[]`, `42` and a blank line.
3. **n table:**
   - 12 entries: `""` shows 10, `"3"` shows 3, and `"  3  "` shows 3.
   - `0`, `-3`, `abc`, `05`, `"9007199254740993"` and `"1 2"` each start with the usage line and then show 10.

`plugin/tests/gate.test.ts`:

- **Count pins:**
  - `NAMES = ["gate-on", "gate-off", "gate-status", "gate-check", "gate-why"]`.
  - `expect(registered).toHaveLength(5)`.
  - Retitle the test to "session.start registers the five commands as immediate".
  - `hinted` is `["gate-on", "gate-off", "gate-why"]`.
- **Rows:**
  - `/gate-why` after one logged check shows `Last 1 verdicts (this session):`.
  - With `{"logDir":"out"}` it reads `/repo/out/mode-gate.log.jsonl` (check `h.log` for `fs.exists /repo/out/mode-gate.log.jsonl`).
  - A missing log gives `No verdicts logged in this session.`
  - A rejected read: seed the log through `files` (for example `/repo/logs/mode-gate.log.jsonl` with one line), not by a write of the mod, and pass a `read` override that rejects for that path and serves the config files as usual. Then `/gate-why` gives `mode-gate: /gate-why failed, nothing changed.` Without the seed `fs.exists` is false and the empty text comes back; a file the mod wrote is read past the override (step 3), so the override never fires.
  - `sessionId: null` gives the `(all sessions)` header.
  - A log seeded with a `FAKE-SECRET-123` Claude Code deny entry, written through the mod in step 6's way, shows no `FAKE-SECRET-123`.

## Docs (same commit)

- **`docs/design.md`, Decision log:** replace "`/gate-why [n]` … shows this session's entries when entries carry a session id, otherwise the last n of all sessions." with: entries without `session` are excluded, and the all-sessions fallback applies only when `$.session.id()` rejects. Add the pinned output format and the argument rules.
- **`docs/design.md`, Testing section and the Impact table row "07 Band, log":** replace the text about reading `claude plugin validate` output for the single-`session.start` test with: the registrations are pinned by `NAMES`, the length check and `hinted` in `plugin/tests/gate.test.ts`.
- **`docs/design.md`, assumptions:** record the subagent session id as the summary's "A subagent's `$.session.id()`" decision states: what the engine declarations and `docs/mods-api-notes.md` show, that it is not verified at runtime, and its effect: if a subagent's hook gets its own id, its entries carry that id and `/gate-why` in the main session does not show them.
- **`README.md`:** `/gate-why [n]` in the Commands table, plus the pinned example copied from the fixture.
- **`CHANGELOG.md`:** "`/gate-why [n]` shows this session's last n verdicts with the rule and profile that decided them."

## Commit

`feat(commands): add /gate-why to show recent verdicts`
