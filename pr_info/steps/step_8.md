# Step 8: docs/design.md updates

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_8.md`). This step only changes docs and has no tests of its own: `npm run docs:lint` and `npm run check:docs` are its gates. Edit `docs/design.md` with `edit_file`, one change at a time. Keep each change short and in the file's style, and do not restate what the code says. Run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `docs(design): state the update rule, origin allowlist and known limits of the gate state`.

## WHERE

`docs/design.md` only. Line numbers are from `main` before #12 and #56 and will have moved, so find each place by the quoted text.

## WHAT (each item is one edit)

1. **State-write rule** (the Code structure bullet beginning "State lives in `$.state`"). Replace the re-read-then-set sentence. The new text: every write to `gate` goes through `update($, { plugin: "mode-gate", key: "gate" }, fn)`. `fn` is a pure, synchronous `gate → gate` transition, and `update` retries it on a version miss. Each handler computes everything first and writes once, last. Only `register.ts` imports `update`.
2. **Project root.** Wherever the doc says `loadConfig` gets its `cwd` (search for `cwd`), state that `register.ts` passes `$.session.root()`, not `$.session.cwd()`, because a subagent's `cwd()` is its own folder. If no such sentence exists, add one to the `config.ts` or `register.ts` bullet in Code structure.
3. **The `commands.ts` bullet** ("It returns the new state or active list and the message"). It returns the new `gate` plus a message. Also list `/gate-check`'s report, the origin check and the not-set-up texts.
4. **Revoke sentence** ("which `register.ts` applies after `commands.ts` returns the new `active`"). Change it to: inside the same `update`, on the new `gate` that `commands.ts` returns.
5. **The Commands section**, after "Only the user switches profiles". Name the origin allowlist: `/gate-on` and `/gate-off` act only for origin `composer` or `bridge`, or `sdk` in an interactive session (`gate.headless` not true). Every other or unknown kind, and `sdk` under `claude -p`, changes nothing. `/gate-status` and `/gate-check` need no check. `/gate-check` sets `exitCode` 1 on errors.
6. **The `session.start` Events row.** It registers the commands, starts the state once and stores `headless` from `isInteractive`. Draft 12 applies the starting profiles.
7. **The Draft 04 row of "Impact on the drafts"** ("the re-read-then-set rule stays valid"). Every write goes through `update`, and there is no hand-written retry loop.
8. **The Failure section** ("handlers return constants or a value the hook already holds"). Add the exception: the non-gating `session.start` `.catch` writes `headless` through `update` and returns `next(e)`. Apply the same exception wherever the Security model repeats the sentence.
9. **The Security-model row "Claude switches a profile itself".** Add the origin allowlist from item 5 to "How it is closed".
10. **Known limits.** Add a short list under Security model, headed "Known limits (for `SECURITY.md`, Draft 13)":
    - Any plugin can read `$.state`. Another plugin can hook `state.set` and rewrite `gate`, or hook `command.run` above ours and rewrite `args` (`origin` passes through unchanged).
    - The session id is not stored, so a reset that throws or overruns the shared 1.5 s `session.end` bound leaves profiles active after `/clear`.
    - A refused `claude -p "/gate-on x"` exits 0 (only `/gate-check` sets `exitCode`), so a script cannot see the refusal.
    - If the `session.start` `.catch`'s own write also fails, `headless` stays unset and reads as false, so an `sdk` `/gate-on` in `claude -p` would be accepted.
    - `$.session.root()` can change mid-session (`/cd`, a worktree move), but `logDir` and the proposals stay cached in `gate.config` until the next reset.

## Checks

`npm run format` and `npm run check` (including `docs:lint` and `check:docs`) pass.
