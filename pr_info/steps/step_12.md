# Step 12: wire the session line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_12.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts`: `logSession`, `sessionFacts`, the held `/clear` line in the drain;
  `QueuedLine` gains `clear?: true`; `readSource` and `readSettings` move here from `register.ts`
  (`/gate-setup` imports them back).
- `plugin/hooks/register.ts`: calls `logSession` from `session.start`, `/gate-on`, `/gate-off`,
  `session.end` and the `classic.ConfigChange` registration, each with the `transact`, `logDirOf`
  and `deps` from `wiringOf($)` (step 11) of that hook's own `$`. `session.end` queues a line only when `e.reason === "clear"` (exit,
  `resume`, `other`, `unload` write nothing: under `unload` `$` stops answering once the hook
  returns).
- `plugin/tests/log-hooks.test.ts`, `plugin/tests/harness.ts` (answers `session.machine`,
  `session.model`, `session.repo`, `session.info`, and `plugin.json` under the plugin root).
- `README.md` (footprint: env names `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`; files
  `/etc/hostname`, `/.dockerenv`, `/run/.containerenv`, `plugin.json`), `docs/design.md`,
  `CHANGELOG.md`.

## WHAT

```ts
// QueuedLine (step 10) gains: clear?: true — the /clear session line, held until the new session's first line.
/** Queues a session line; its facts are gathered inside the queue, so the caller awaits nothing. */
export function logSession(
  $: EngineInterface,
  transact: Transact,
  logDirOf: LogDirOf,
  deps: SessionDeps, // from step 10
  trigger: SessionFacts["trigger"],
): void;
/** Reads every fact of the session line; each `$` call in its own try, so one failure only nulls its field. */
async function sessionFacts(
  $: EngineInterface,
  g: GateState | undefined,
  deps: SessionDeps,
  trigger: SessionFacts["trigger"],
): Promise<SessionFacts>;
```

`transact`, `logDirOf` and `deps` come from `wiringOf($)` (step 11), called in the hook with its own
`$`, so `log-hooks.ts` never imports `register.ts`.

## HOW

- Facts:
  - `$.session.info()` (platform, hosted);
  - `$.session.machine()` (OS name, release and architecture; nulls when it rejects);
  - `/.dockerenv` and `/run/.containerenv` via `$.fs.exists`;
  - `/etc/hostname` via `$.fs.read`;
  - the env names through `deps()` (trusted env only: a repo-set name is dropped), in a try;
  - `machine` from `g.config` (user file only);
  - `$.session.version()`, `$.session.model()`;
  - the mod version from `${$.plugin.root}/.claude-plugin/plugin.json` `version`, else null;
  - `$.session.cwd()`, `root()`, `repo()`;
  - the mod state from `g`;
  - `readSettings($)` for the five layers;
  - interactive from `g.headless`.
- Then `sessionFields(facts)` and `machineName(…)` from step 5.
- The line is queued after the state write of its trigger, so it shows the new state (for example the
  profiles `/gate-on` just switched on).
- `classic.ConfigChange` gets a hand-written pass-through body, not `logged` (a `logged` builder has
  no `$`): `r = await next(e)`, then in a try `{ transact, logDirOf, deps } = wiringOf($)` and
  `logSession($, transact, logDirOf, deps, "config-change")`, then `return r` (the exact object). No line of its
  own is written; only the session line, so the rules an "always allow" click just added become
  visible. Its `.catch(($, e, next) => next(e))` from step 1 stays.
- **The `/clear` line carries the new session id and `session.end`'s own `deps`.** `/clear` raises
  `session.end` with reason `clear` and no `session.start` follows; until the hook returns
  `$.session.id()` still gives the ending id, and the new id is not known yet. So `session.end`
  (after its `reset`) queues the session line with `clear: true` and its own `deps`; its stamp
  resolves to the ending id. The drain does not write a `clear` line when it reaches it: it holds
  it in the queue's module variable. At the first later line whose resolved session differs from
  the held line's, it writes the held line first, stamped with that line's time and session, its
  fields from its own `fields`, which call `sessionFacts($, g, deps, "clear")` with
  `session.end`'s `deps`. The new session's file therefore starts with
  its session line, and the line no longer depends on which hook queued the next line. Lines still
  queued under the old id go to the old file as before (step 10), and the old file gets no `clear`
  line. A held line lost to a hot reload is not written (known gap, next to the two-writer gap).

## ALGORITHM

```text
logSession: enqueue($, transact, logDirOf, deps, { kind: "session", stamp: stampOf($),
            fields: async (g) => sessionFields(await sessionFacts($, g, deps, trigger)) })
sessionFacts: run each read in a try -> value or null; machine = machineName({ env…, configMachine, etcHostname })
session.end (reason clear): { transact, logDirOf, deps } = wiringOf($); transact(reset);
            enqueue($, transact, logDirOf, deps, { kind: "session", clear: true, stamp: stampOf($),
            fields: async (g) => sessionFields(await sessionFacts($, g, deps, "clear")) }); return next(e)
drain, per line l after its session s resolved:
  if l.clear: held = { line: l, oldSession: s }; continue
  if held and s !== held.oldSession:
     out.push(held line with time and session of l, fields from held.line.fields(g)); held = undefined
```

## DATA

The session fields from step 5, plus `kind`, `time`, `session`.

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - `session.start` writes a session line with the platform, versions, root, mod state and all five
    permission layers;
  - `/gate-on` and `/gate-off` write a line showing the new active profiles;
  - `/clear`: a `session.end` with reason `clear` under session `s1`, with `MODE_GATE_MACHINE` set in
    the trusted env; then the harness's session id changes to `s2` and a `tool.check` runs. The
    session line (trigger `clear`, after the reset) lands in `tool-calls-…-s2.jsonl` with
    `session: "s2"`, ahead of the `check` line, and its `machine` comes from `session.end`'s `deps`.
    The `s1` file gets no `clear` line (negative test). A second `tool.check` under `s2` writes no
    further session line;
  - a `session.end` with reason `prompt_input_exit`, and one with `unload`, writes no session line and
    leaves `logFailing` unchanged (negative test);
  - `classic.ConfigChange` writes exactly one line, of kind `session` (trigger `config-change`),
    with the changed rules; no line with empty fields is written (negative test);
  - the machine name order: `MODE_GATE_MACHINE` beats the config key, and a `MODE_GATE_MACHINE` set by
    project settings is ignored (negative test);
  - a rejected `$.session.machine()` nulls only the OS fields;
  - a secret in a settings rule is masked (negative test);
  - the mod version reads `plugin.json`, null when it has no `version`.
- Integration: kit tests in `plugin/tests/`.
