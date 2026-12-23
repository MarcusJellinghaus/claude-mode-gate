# Step 11: wire the event lines, the skill history and the agent types

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_11.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts`: the `logged` helper and the agent type map.
- `plugin/hooks/log-lines.ts`: `OriginLike` (step 4) is exported.
- `plugin/hooks/register.ts`: the step 1 registrations get their bodies through `logged`
  (`classic.ConfigChange` stays bare until step 12); `agent.spawn` and `tool.check` gain their logging.
- `plugin/tests/log-hooks.test.ts`, `plugin/tests/harness.ts`, `plugin/tests/gate.test.ts` (see TESTS).
- `docs/design.md` (Events table, known gaps), `docs/architecture/architecture.md` (the `log-hooks.ts`
  row), `README.md` (what is logged), `CHANGELOG.md`.

## WHAT

```ts
/**
 * A pass-through logging hook: starts the clock, awaits next(e), queues the line `build` returns
 * (none for undefined) and returns next(e)'s own object. `wiringOf` is called inside the returned
 * hook with that hook's `$`, since `logged` itself runs at registration, where there is no `$`.
 */
export function logged<E, R>(
  wiringOf: ($: EngineInterface) => LogWiring,
  kind: string,
  build: (
    e: E,
    r: R,
    origin: OriginLike | undefined,
  ) => { fields: Fields; after?: QueuedLine["after"] } | undefined,
): (
  $: EngineInterface,
  e: E,
  next: ((e: E) => Promise<R>) & { readonly origin?: OriginLike },
) => Promise<R>;
/** The type of an agent whose start was logged, for its `check` lines; undefined when unknown. */
export function agentTypeOf(agentId: string | undefined): string | undefined;
```

`next` is typed by its shape: the engine's `Next` takes an event name as its first type parameter, so
`Next<E, R>` does not compile. If `E` and `R` are not inferred from the `on(…)` call, annotate the
builder's parameters.

Registrations (bodies only; names, order and `.catch(($, e, next) => next(e))` from step 1):

| Event                                                | Line        | Builder (step 4)                                                              |
| ---------------------------------------------------- | ----------- | ----------------------------------------------------------------------------- |
| `tool.list`                                          | `tools`     | `toolsFields(r.value)`, only when `r.value` and `origin?.plugin === "engine"` |
| `tool.describe`                                      | `described` | `describedFields(e, r.isDeferred ?? e.isDeferred === true)`                   |
| `tool.offer` `{ for: "list" }`                       | `offered`   | `offeredFields(e, r.isOffered)`                                               |
| `classic.UserPromptSubmit`                           | `prompt`    | `promptFields(e)`                                                             |
| `skill.prompt`                                       | `skill`     | `skillFields(e)`                                                              |
| `command.run` (catch-all)                            | `command`   | `commandFields(e)`; `after: withSkill("main", e.command)` unless `gate-*`     |
| `classic.SubagentStart`                              | `agent`     | `agentFields({ agentId, agentType })`                                         |
| `tool.judge`                                         | `judge`     | `judgeFields(…, r)`                                                           |
| `classic.PermissionRequest`                          | `prompted`  | `promptedFields(e)`                                                           |
| `classic.PermissionDenied`                           | `denied`    | `deniedFields(e)`                                                             |
| `classic.PostToolUse` / `classic.PostToolUseFailure` | `done`      | `doneFields(e, false)` / `doneFields(e, true)`                                |

- `agent.spawn` (existing hook): after the bind, enqueue an `agent` line from the spawn input and
  result (`agentFields`, `profiles` from the bound assignment). No second registration.
- `tool.check` (existing hook): a `Skill` call's `check` line gets
  `after: (g) => withSkill(g, agent, skill)`; every `check` line's `fields` passes
  `agentType: agentTypeOf(call.agentId)`.

## HOW

- `logged` returns the exact object from `next(e)`; it never spreads or rebuilds it.
- `logged` hands `build` the hook's `next.origin`, read in a try, so the `tool.list` builder can keep
  engine raises only; the other builders ignore it.
- **Agent types.** `tool.check` carries an agent id but no type, and the `gate` state holds none. A
  module-level `Map` from agent id to type is filled in the drain, in queue order, from every `agent`
  line that has both `agent` and `agentType`. `agentTypeOf` reads it inside `fields`, so also in the
  drain. An unknown agent, and the main loop, log `null`.
- A field missing at the floor (`isDeferred`, `mcpServer`, `provider`, `next.origin`) is read through
  a guarded access and logged as absent. After the push, read the four `(floor)` jobs by name, as in
  step 1, and apply "Operations and fields at the floor" in `summary.md`. Without `next.origin` no `tools`
  line can be told from another mod's call: stop and report.
- Known gaps (add to the design's list):
  - a hot reload empties the agent type map, so an agent started before it logs `agentType: null`;
  - every `command.run` that is not `gate-*` (for example `/clear`, `/model` or another plugin's command)
    goes into the main loop's skill history, not only skills; `/clear` can be the first entry of the new
    session's history.

## ALGORITHM

```text
logged(wiringOf, kind, build) = async ($, e, next) =>
  stamp = stampOf($); r = await next(e)
  try { origin = try next.origin catch undefined
        q = build(e, r, origin)
        if q: enqueue($, wiringOf($), { kind, stamp, fields: () => q.fields, after: q.after }) } catch {}
  return r
writeRound, after f is built: if kind == "agent" and f.agent and f.agentType are strings:
  agentTypes.set(f.agent, f.agentType)
```

## DATA

The line kinds and fields from step 4; the queue adds `kind`, `time`, `session`.

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - each hook writes its line kind with the expected fields and returns the same object (`toBe`);
  - `tool.list` from another plugin's `$.tool.list()` writes no line (negative test);
  - `tool.offer` for an agent loop logs the agent id and type, and the final `isOffered` of the hook
    below;
  - `done` never contains `tool_response` or a failure's `error` text (negative test);
  - a Skill call followed by a Bash call: the Bash `check` line lists the skill; another loop's
    history stays separate;
  - a typed `/name` lands in the main loop's history, a `gate-*` command does not;
  - a `check` line of an agent whose start was logged has its `agentType`; an unknown agent and the main
    loop have `null`; a denied spawn adds nothing to the map (negative test);
  - an `agent` line and that agent's `check` line in one round: the `check` line has the type;
  - the catch-all `command.run` leaves the `gate-*` answers intact;
  - a builder that throws still returns `next(e)`'s object.
- `plugin/tests/gate.test.ts`: every command now queues a `command` line.
  - `writesOf` (line 776) skips paths in the log folder, so the "writes nothing" `/gate-setup` tests (816,
    824, 845, 866) keep their meaning.
  - A test that runs a command and then `session.end` awaits `drained()` in between (138, 257, 284):
    a line drained after the reset would load the config again and hide the reset state.
  - "a session.end (…) resets the state" (257) refuses every write (`write: () => true`) and expects
    `logFailing: expect.any(String)`: a good write of the `command` line would clear the seeded reason.
  - "the same output for every origin" (525) runs one command and awaits `drained()` before the loop: the
    first `command` line creates the log file, and `/gate-status` then shows the file, not the folder.
  - "reads the … names" (463) compares the first eight entries of `envNames`: `/gate-check` stores no
    config, so its `command` line loads it and reads the names again.
  - The `h.writes` equal to `[]` tests (194, 541, 765) stay unchanged and pin that a gate that cannot be
    loaded causes no state write.
- Integration: kit tests in `plugin/tests/`.
