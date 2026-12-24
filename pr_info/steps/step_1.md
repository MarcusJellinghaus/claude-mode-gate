# Step 1: register the new events as pass-through hooks and check them at the floor

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) only. Follow
TDD: write the kit test first, then the registrations. This step makes exactly one commit.

## Precondition

Every event below must exist at the Claude Code floor in `plugin.json` (`engines`, 2.1.334). The
engine refuses a whole module that registers an unknown event, and a refused module gates nothing.

## WHERE

- `plugin/hooks/register.ts`: the new registrations.
- `plugin/tests/log-hooks.test.ts` (new): kit tests.
- `plugin/tests/harness.ts`: bottom answers for the new events, if the kit needs them.
- `.claude/CLAUDE.md` (Architecture rules, last rule), `docs/architecture/architecture.md` (Rules,
  same rule) and `docs/design.md` ("Failure" and the "A hook throws" row of the threat table): the
  "one exception" to fail-closed becomes two. Both pass through with `next(e)`: `agent.spawn`, and
  the catch-all `command.run` logging hook, which decides nothing.

## WHAT

In `register(on)`, register by name (never a `tool.*` glob), each as a bare pass-through:

```ts
on("classic.PermissionRequest", ($, e, next) => next(e)).catch(($, e, next) => next(e));
// likewise: classic.PermissionDenied, classic.PostToolUse, classic.PostToolUseFailure,
// classic.ConfigChange, classic.UserPromptSubmit, classic.SubagentStart,
// skill.prompt, tool.judge, tool.list, tool.describe
on("tool.offer", { for: "list" }, ($, e, next) => next(e)).catch(($, e, next) => next(e));
```

Also register the catch-all `on("command.run", ($, e, next) => next(e)).catch(($, e, next) => next(e))`
**before** the `gate-*` command hooks: registrations nest in order, and the `gate-*` hooks answer
without `next`.

## HOW

- Each hook returns the exact object `next(e)` gave: no spread, no rebuilt copy.
- No `mcp.connect` hook.
- The bodies stay empty here; steps 11 and 12 fill them through the `logged` helper.

## ALGORITHM

```text
write the kit tests: each event passes through the exact object next gave
add the registrations; run the checks; commit; push
wait for CI (check_branch_status) and read the floor-checks jobs
if they fail because a classic.* event is unknown at the floor:
  write one line to pr_info/.blocked.txt: "<event> missing at the floor: register classic.* instead (issue #89)", and stop
if they fail because skill.prompt, tool.judge, tool.list, tool.describe or tool.offer is unknown:
  write one line to pr_info/.blocked.txt: "<event> missing at the floor (issue #89)", and stop
```

**How the floor check runs.** The CI job `floor-checks` runs on every push. It installs the floor from
`plugin.json` in place of the pin and runs `typecheck`, `lint`, `plugin:validate` and `plugin:test`
(check names end in `(floor)`). A local `npm run check` uses the pinned version only, so it does not
show a missing event. `floor-checks` is not a required check, so read its result by name. Start step 2
only when all four are green. A missing non-classic event means stop and report: no workaround.

The floor was raised from 2.1.326 to 2.1.331, the first release whose `tool.offer` takes `{ for: "list" }`.
Never raise it further without asking. The `classic.*` fallback (one pass-through registration branching on
`next.event`) is made in a separate fix after the block, so this step stays one commit.

## DATA

No new data. Each hook returns `next(e)`'s result unchanged.

## TESTS

- `plugin/tests/log-hooks.test.ts`: for `tool.list`, `tool.describe`, `tool.offer`, `skill.prompt`,
  `tool.judge` and the classic events the kit can raise, a bottom hook returns a marked object and
  the test asserts that the raise returns that same object (`toBe`). The catch-all `command.run` does
  not hide a `gate-*` answer: `/gate-status` still answers its text.
- Integration: the kit tests in `plugin/tests/`, here and in the CI `floor-checks` job.
