# Step 11: wire the event lines and the skill history

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_11.md`) only. Follow
TDD: write the kit tests first, then the code. This step makes exactly one commit.

## WHERE

- `plugin/hooks/log-hooks.ts`: the `logged` helper.
- `plugin/hooks/register.ts`: the step 1 registrations get their bodies through `logged`;
  `agent.spawn` and `tool.check` (Skill calls) gain their logging.
- `plugin/tests/log-hooks.test.ts`, `plugin/tests/harness.ts`.
- `docs/design.md` (Events table), `README.md` (what is logged), `CHANGELOG.md`.

## WHAT

```ts
/** The queue's callbacks bound to one hook's `$`, built by register.ts as in step 10. */
export interface LogWiring {
  transact: Transact; // wraps update($, GATE_REF, …)
  logDirOf: LogDirOf; // the stored config's logDir, else the hook's own lazy load
  deps: SessionDeps; // trustedEnv((await loadDeps($)).env, …untrusted).env
}
/**
 * A pass-through logging hook: starts the clock, awaits next(e), queues the line `build` returns
 * (none for undefined) and returns next(e)'s own object. `wiringOf` is called inside the returned
 * hook with that hook's `$`, since `logged` itself runs at registration, where there is no `$`.
 */
export function logged<E, R>(
  wiringOf: ($: EngineInterface) => LogWiring,
  kind: string,
  build: (e: E, r: R, origin: OriginLike | undefined) => QueuedFields | undefined,
): ($: EngineInterface, e: E, next: Next<E, R>) => Promise<R>;
// QueuedFields = { fields: Fields; after?: QueuedLine["after"] }
// origin = next.origin, read through a guarded access (undefined when missing at the floor)
```

`register.ts` defines one `wiringOf($)` and uses it both for `logged` and for its own `enqueue` calls
(step 10), so every hook builds `transact`, `logDirOf` and `deps` from its own `$`.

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
  `after: (g) => withSkill(g, agent, skill)`.

## HOW

- `logged` returns the exact object from `next(e)`; it never spreads or rebuilds it.
- `logged` hands `build` the hook's `next.origin` (the `OriginLike` from step 4, now exported from
  `log-lines.ts`), read in a try, so the `tool.list` builder can keep engine raises only; the other
  builders ignore it.
- `register.ts` hands each `logged` call the same `wiringOf` whose `deps` it gives `enqueue`
  (step 10), so every queued line carries the trusted env of its own hook.
- The folder comes from the `logDirOf` that `wiringOf($)` builds (step 10), called inside the
  queue, so the hook awaits nothing for logging; lines from hooks that fire before `session.start`
  still land.
- Known gap, next to "Whether a typed /skill raises command.run": every `command.run` that is not
  `gate-*` (for example `/clear`, `/model` or another plugin's command) goes into the main loop's
  skill history, not only skills.
- A field missing at the floor (`isDeferred`, `mcpServer`, `provider`, `next.origin`) is read through
  a guarded access and logged as absent.

## ALGORITHM

```text
logged(wiringOf, kind, build) = async ($, e, next) =>
  stamp = stampOf($); r = await next(e)
  try { origin = try next.origin catch undefined
        q = build(e, r, origin)
        if q: { transact, logDirOf, deps } = wiringOf($)
              enqueue($, transact, logDirOf, deps, { kind, stamp, fields: () => q.fields, after: q.after }) } catch {}
  return r
```

## DATA

The line kinds and fields from step 4; the queue adds `kind`, `time`, `session`.

## TESTS

- `plugin/tests/log-hooks.test.ts`:
  - each hook writes its line kind with the expected fields and returns the same object (`toBe`);
  - `tool.list` from another plugin's `$.tool.list()` writes no line (negative test);
  - `tool.offer` for an agent loop logs the agent id and type, and the final `isOffered` of the hook
    below;
  - `done` never contains `tool_response` (negative test);
  - a Skill call followed by a Bash call: the Bash `check` line lists the skill; another loop's
    history stays separate;
  - a typed `/name` lands in the main loop's history, a `gate-*` command does not;
  - the catch-all `command.run` leaves the `gate-*` answers intact;
  - a builder that throws still returns `next(e)`'s object.
- Integration: kit tests in `plugin/tests/`.
