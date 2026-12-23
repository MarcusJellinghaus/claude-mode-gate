# Step 12: wire the session line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_12.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts`: `logSession`, `sessionFacts`, the set of seen session ids; `LogWiring`
  gains `env`; `readSource` and `readSettings` move here from `register.ts` (`/gate-setup` imports
  `readSettings` back).
- `plugin/hooks/log-lines.ts`: `SessionFacts` (step 5) is exported.
- `plugin/hooks/register.ts`: `wiringOf($)` supplies `env`; `logSession` is called from `session.start`,
  `/gate-on`, `/gate-off` and the `classic.ConfigChange` registration. `session.end` does not change: it
  resets the state and queues nothing.
- `plugin/tests/log-hooks.test.ts`, `plugin/tests/harness.ts` (answers `session.machine`,
  `session.model`, `session.repo`, the platform in `session.info`, and `plugin.json` under the plugin
  root), `plugin/tests/gate.test.ts`, `plugin/tests/native.test.ts`,
  `plugin/tests/guard-hooks.test.ts` (see TESTS).
- `README.md` (footprint: env names `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`; files
  `/etc/hostname`, `/.dockerenv`, `/run/.containerenv`, `plugin.json`), `docs/design.md` (Events table,
  known gaps), `docs/architecture/architecture.md` (the `log-hooks.ts` row), `CHANGELOG.md`.

## WHAT

```ts
export interface LogWiring {
  // … step 10
  // The trusted env (a repo-set name is dropped), read only when a session line is built.
  env: () => Promise<LoadDeps["env"]>;
}
/** Queues a session line; its facts are gathered inside the queue, so the caller awaits nothing. */
export function logSession(
  $: EngineInterface,
  wiring: LogWiring,
  trigger: SessionFacts["trigger"],
): void;
/** Reads one layer per settings source; a failed read is an error entry, never a rejection. */
export function readSettings($: EngineInterface): Promise<SetupInput["settings"]>;
// private: every fact of the session line; each `$` call in its own try, so one failure only nulls its field
async function sessionFacts(
  $: EngineInterface,
  g: LoadedGate,
  env: LogWiring["env"],
  trigger: SessionFacts["trigger"],
): Promise<SessionFacts>;
```

## HOW

- Facts:
  - `$.session.info()` (`platform`, `isHosted`);
  - `$.session.machine()` (`sysname`, `release`, `machine` for the architecture; nulls when it rejects);
  - `/.dockerenv` and `/run/.containerenv` via `$.fs.exists`;
  - `/etc/hostname` via `$.fs.exists`, then `$.fs.read`;
  - the env names through `env()`, in a try;
  - `machine` from `g.config` (user file only);
  - `$.session.version()`, `$.session.model()`;
  - the mod version from `${$.plugin.root}/.claude-plugin/plugin.json` `version`, else null;
  - `$.session.cwd()`, `root()`, `repo()`;
  - the mod state from `g`;
  - `readSettings($)` for the five layers;
  - interactive from `g.headless`.
- **Floor.** After the push, read the four `(floor)` jobs by name, as in step 1, and apply "Operations and
  fields at the floor" in `summary.md`. New here: `$.session.machine` and the other `$` calls and `info()`
  fields in the list above that the mod did not use before; each is logged as null when missing.
- Then `sessionFields(facts)` and `machineName(…)` from step 5.
- `wiringOf($)` builds `env` as
  `async () => { const d = await loadDeps($); return trustedEnv(d.env, d.untrustedEnv).env; }`.
- The line is queued after the state write of its trigger, so it shows the new state (for example the
  profiles `/gate-on` just switched on).
- `classic.ConfigChange` gets a hand-written pass-through body, not `logged` (a `logged` builder has
  no `$`): `r = await next(e)`, then in a try `logSession($, wiringOf($), "config-change")`, then
  `return r` (the exact object). It writes no line of its own, only the session line, so the rules an
  "always allow" click just added become visible. Its `.catch` from step 1 stays.
- **A new session id gets its session line by itself.** `/clear` raises no `session.start`, and in
  `session.end` the new id is not known yet. So the queue keeps the session ids it has seen in a
  module-level `Set`. The first line under an unseen id is preceded by one session line under that id,
  with the trigger `new-session`. The declarations say `/resume` and `/branch` raise no `session.start`
  either, so they are covered too.
- **One line at the start.** Two rules keep `session.start` from producing a second one:
  - a line drained before the start is stored (`g.started` is false, for example an early `tool.list`)
    adds no session line, because the start's own line follows;
  - the `start` line is written only when its id is still unseen.
- **After a hot reload** the set is empty. The first line under the running id, the re-fired
  `session.start` or another, writes one session line, and the two rules above prevent a second.
- Known gaps (add to the design's list): a session whose `session.start` failed or never fired gets a
  session line only from `/gate-on`, `/gate-off` or a settings change; a session line lost to a failed
  write is not written again; if a subagent has its own session id (row 28), its file starts with its
  own session line.

## ALGORITHM

```text
sessionLine(env, trigger) = async ($, g) => sessionFields(await sessionFacts($, g, env, trigger))
logSession: enqueue($, wiring, { kind: "session", trigger, stamp: stampOf($),
                                 fields: sessionLine(wiring.env, trigger) })
            (QueuedLine gains trigger?: SessionFacts["trigger"], set on session lines only)
sessionFacts: run each read in a try -> value or null; machine = machineName({ env…, configMachine, etcHostname })
writeRound, per line l after its time t and session s resolved:
  if l.trigger == "start" and seen.has(s): skip l
  if l.kind != "session" and not seen.has(s) and g.started:
     push a "session" line with t, s and sessionLine(wiring.env, "new-session")($, g); seen.add(s)
  if l.kind == "session": seen.add(s)
  push l as in step 10
```

## DATA

The session fields from step 5, plus `kind`, `time`, `session`.

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - `session.start` writes a session line with the platform, versions, root, mod state and all five
    permission layers;
  - a `tool.list` raised before `session.start`, then the start, then a `tool.check`: exactly one session
    line, with the trigger `start`;
  - a second `session.start` under the same id (as after a hot reload) adds no second session line;
  - a seeded, started gate and a `tool.check` without a `session.start` (nothing seen yet, as after a hot
    reload): one `new-session` line ahead of the `check` line;
  - `/gate-on` and `/gate-off` write a line showing the new active profiles;
  - `/clear`: `session.end` with reason `clear` under `s1`; then the harness's session id changes to `s2`
    and a `tool.check` runs. The first line of `tool-calls-…-s2.jsonl` is one session line (trigger
    `new-session`, `session: "s2"`, the state after the reset, `machine` from `MODE_GATE_MACHINE`), then
    the `check` line. The `s1` file gets no new line (negative test). A second `tool.check` under `s2`
    adds no session line;
  - `session.end`, for every reason, with the queue drained before it: no `fs.*` or `settings.*` call, no
    log line, and `logFailing` unchanged (negative test);
  - `classic.ConfigChange` writes exactly one line, of kind `session` (trigger `config-change`), with the
    changed rules;
  - the machine name order: `MODE_GATE_MACHINE` beats the config key, and a `MODE_GATE_MACHINE` set by
    project settings is ignored (negative test);
  - a rejected `$.session.machine()` nulls only the OS fields;
  - a secret in a settings rule and the credentials in `repo.remote` are masked (negative tests);
  - the mod version reads `plugin.json`, null when it has no `version`.
- `plugin/tests/gate.test.ts` and `plugin/tests/native.test.ts`: every `session.start` now queues a
  session line, which reads files, settings and env names in the background.
  - A test that calls `session.end` awaits `drained()` first, so an earlier line cannot load the config
    after the reset (`gate.test.ts` 81, 257, 284, 562, 595; `native.test.ts` 94, 104).
  - "the /gate-setup preview reads all five sources" (`gate.test.ts` 824) awaits `drained()` after
    `session.start` and checks only the calls after that: the session line reads the same five sources.
  - "reads a missing file as undefined" (482) checks that neither config file is read, not that there is
    no `fs.read` at all.
- `plugin/tests/guard-hooks.test.ts`: "an uncovered tool makes no guard call" (79) awaits `drained()`
  before it takes `from`: the session line calls `$.session.cwd()` in the background.
- `plugin/tests/log-hooks.test.ts`: a test from step 10 or 11 that counts `fs.*` calls or holds or rejects
  a read or write awaits `drained()` after `session.start` and arms the hold or count only then.
- Integration: kit tests in `plugin/tests/`.
