# Step 12: wire the session line

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_12.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts`: `logSession`, `sessionFacts`; `readSource` and `readSettings` move
  here from `register.ts` (`/gate-setup` imports them back).
- `plugin/hooks/register.ts`: calls `logSession` from `session.start`, `/gate-on`, `/gate-off` and
  the `classic.ConfigChange` registration. `session.end` only when `e.reason === "clear"` (exit,
  `resume`, `other`, `unload` write nothing: under `unload` `$` stops answering once the hook
  returns) marks the `/clear` session line as pending instead (below). Reads the three env names in
  `loadDeps` (step 7) and hands `logSession` a `SessionDeps` built from it.
- `plugin/hooks/commands.ts` and its copy in `plugin/types/index.d.ts`: `GateState` gains
  `clearedSession?: string` (the id of the session a `/clear` ended), set with a new
  `withClearedSession(gate, id)` and dropped by it with `undefined`; `tests/commands-state.test.ts`
  and `tests/commands-types.test.ts` follow.
- `plugin/tests/log-hooks.test.ts`, `plugin/tests/harness.ts` (answers `session.machine`,
  `session.model`, `session.repo`, `session.info`, and `plugin.json` under the plugin root).
- `README.md` (footprint: env names `MODE_GATE_MACHINE`, `COMPUTERNAME`, `HOSTNAME`; files
  `/etc/hostname`, `/.dockerenv`, `/run/.containerenv`, `plugin.json`), `docs/design.md`,
  `CHANGELOG.md`.

## WHAT

```ts
/** The trusted env names the session line needs, read by register.ts's loadDeps and trustedEnv. */
export type SessionDeps = () => Promise<
  Pick<ModeGateEnv, "MODE_GATE_MACHINE" | "COMPUTERNAME" | "HOSTNAME">
>;
/** Queues a session line; its facts are gathered inside the queue, so the caller awaits nothing. */
export function logSession(
  $: EngineInterface,
  transact: Transact,
  logDirOf: LogDirOf,
  deps: SessionDeps,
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

`register.ts` builds `deps` as `async () => trustedEnv((await loadDeps($)).env, …untrusted).env`
(only the three names), so `log-hooks.ts` never imports `register.ts`.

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
- `classic.ConfigChange`'s `logged` builder returns `undefined`, so no line of its own is written;
  the hook queues only the session line (trigger `config-change`), so the rules an "always allow"
  click just added become visible.
- **The `/clear` line carries the new session id.** `/clear` raises `session.end` with reason
  `clear` and no `session.start` follows; until the hook returns `$.session.id()` still gives the
  ending id (`e.sessionId`), and the new id is not known yet. So `session.end` does not queue the
  line: in the same `transact` as `reset` it stores `clearedSession: e.sessionId`. The drain (step
  10's loop in `log-hooks.ts`) checks, for each line in queue order, whether `g.clearedSession` is
  set and the line's resolved session differs from it. If so, it first emits a `session` line
  (trigger `clear`) stamped with that line's time and session, and its `after` clears
  `clearedSession`. The new session's file therefore starts with its session line. Lines still
  queued under the old id go to the old file as before (step 10), and the old file gets no `clear`
  line.

## ALGORITHM

```text
logSession: enqueue($, transact, logDirOf, { kind: "session", stamp: stampOf($), fields: async (g) => sessionFields(await sessionFacts($, g, deps, trigger)) })
sessionFacts: run each read in a try -> value or null; machine = machineName({ env…, configMachine, etcHostname })
session.end (reason clear): transact(g => withClearedSession(reset(g), e.sessionId)); return next(e)
drain, per line l after its session s resolved:
  if g.clearedSession !== undefined and s !== g.clearedSession:
     out.push(session line { trigger: "clear", time and session of l, fields from sessionFacts($, g, …) })
     g = withClearedSession(g, undefined)   (and the same step queued for the transact, as `after`)
```

## DATA

The session fields from step 5, plus `kind`, `time`, `session`.

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - `session.start` writes a session line with the platform, versions, root, mod state and all five
    permission layers;
  - `/gate-on` and `/gate-off` write a line showing the new active profiles;
  - `/clear`: a `session.end` with reason `clear` under session `s1`, then the harness's session id
    changes to `s2` and a `tool.check` runs. The session line (trigger `clear`, after the reset) lands
    in `tool-calls-…-s2.jsonl` with `session: "s2"`, ahead of the `check` line. The `s1` file gets
    no `clear` line (negative test). A second `tool.check` under `s2` writes no further session line;
  - a `session.end` with reason `prompt_input_exit`, and one with `unload`, writes no session line and
    leaves `logFailing` unchanged (negative test);
  - `classic.ConfigChange` writes exactly one line, of kind `session` (trigger `config-change`),
    with the changed rules; no line with empty fields is written (negative test);
  - the machine name order: `MODE_GATE_MACHINE` beats the config key, and a `MODE_GATE_MACHINE` set by
    project settings is ignored (negative test);
  - a rejected `$.session.machine()` nulls only the OS fields;
  - a secret in a settings rule is masked (negative test);
  - the mod version reads `plugin.json`, null when it has no `version`.
- `tests/commands-state.test.ts`: `withClearedSession` sets and clears the id; `reset` drops it.
- `tests/commands-types.test.ts`: the `GateState` copy matches.
- Integration: kit tests in `plugin/tests/`.
