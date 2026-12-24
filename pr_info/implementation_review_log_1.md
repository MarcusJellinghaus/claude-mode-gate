# review-implementation review log 1

## Round 1 — 2026-12-24

**Findings**:

plugin/hooks/register.ts:629 — medium — The catch-all `command.run` adds every slash command that is not `gate-*` to the main loop's skill history, built-ins such as `compact`, `model`, `help` and `mcp` included. The issue tracks skills only, so those commands push real skills out of the last-5 context on each `check` line. Only skill commands should enter the history, for example names seen on a `skill.prompt` during `next(e)`.
plugin/hooks/log-hooks.ts:335 — low — A Skill call answered `ask` enters the loop's skill history at check time, before anyone answers. A skill the person refuses still shows as run on later `check` lines.
plugin/hooks/log-hooks.ts:151 — low — The `seen` set empties on a hot reload, so the next line under the same session id writes a spurious `new-session` session line. The comment at log-hooks.ts:69 says a reload costs "at most an agent type", which is wrong.
mode-gate.schema.json:22 — low — The `machine` description says the name appears in "the log file names", but file names hold only the day, the session id and the part number. The name appears only on the session line.

**Decisions**:

tasks

- plugin/hooks/register.ts:629 — Stop adding every non-`gate-*` slash command to the main loop's skill history. Record only commands that are skills, for example names seen on a `skill.prompt` during `next(e)`, so built-ins such as `compact`, `model`, `help` and `mcp` never enter it. Add a failing test first: a built-in command must not appear in the skill history, and a skill command must.
- plugin/hooks/log-hooks.ts:335 — Record a Skill call in the loop's skill history only once it actually runs, not at check time when the verdict is `ask`, so a skill the person refuses never shows as run on later `check` lines. Add a test where a Skill call answered `ask` and then refused stays out of the history.
- plugin/hooks/log-hooks.ts:69 — Fix the comment: the `seen` set empties on a hot reload, so a reload can write a repeat `new-session` session line for the same session id, not just lose 'at most an agent type'. State that cost accurately.
- mode-gate.schema.json:22 — Fix the `machine` description: the name appears only on the session line, not in the log file names, which hold only the day, the session id and the part number.

**Changes**:

applied
applied
applied
applied
applied

## Round 2 — 2026-12-24

**Findings**:

log-hooks.ts:164 — low — A session id is marked as seen when its session line is built, before the write. If that round's write fails, or the line's fields throw, the session line is lost for good: later rounds under the same id write their lines without the environment and permissions line, and nothing retries it. Mark the id as seen only once its write lands.

**Decisions**:

tasks

- plugin/hooks/log-hooks.ts:164 — Mark a session id as seen only after its session line's write succeeds, not when the line is built. If building the line throws or the write fails, the next round under the same id must retry the session line. Write a failing test first: a failed first write, then a successful round under the same session id, and that round must include the session line.

**Changes**:

applied

## Round 3 — 2026-12-24

**Findings**:

plugin/hooks/log-hooks.ts:264 — medium — If the gate cannot be loaded at the start of a write round (`wiring.gate()` rejects, for example because the lazy config load or `$.state.get` fails), the whole round is dropped and no state is written. Every queued line is lost silently, and `/gate-status` keeps showing `Log: on`. The issue requires `Log: failing (<reason>)` until the next successful write. No critical or high findings.

**Decisions**:

dismiss

**Changes**:

dismiss
