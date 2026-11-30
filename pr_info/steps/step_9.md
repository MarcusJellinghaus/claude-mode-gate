# Step 9: docs/design.md and docs/mods-api-notes.md updates

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_9.md`). This step only changes docs and has no tests of its own: `npm run docs:lint` and `npm run check:docs` are its gates. Edit `docs/design.md` and `docs/mods-api-notes.md` with `edit_file`, one change at a time. Keep each change short and in the file's style, and do not restate what the code says. Run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `docs(design): state the update rule, origin allowlist, contract copy and known limits of the gate state`.

## WHERE

`docs/design.md` and `docs/mods-api-notes.md` (item 12). Find each place by the quoted text.

## WHAT (each item is one edit)

1. **State-write rule** (the Code structure bullet beginning "State lives in `$.state`"). Replace the re-read-then-set sentence (from "so every write replaces all of it" to "changes only its target field"); item 2 replaces the bullet's last sentence. The new text: every write to `gate` goes through `update($, { plugin: "mode-gate", key: "gate" }, fn)`. `fn` is a pure, synchronous `gate → gate` transition, and `update` retries it on a version miss. Each handler computes everything first and writes once, last. Only `register.ts` imports `update`.
2. **Project root** (the same State bullet as item 1). Replace its last sentence, "The session id and working directory are read from `$.session.id()` and `$.session.cwd()` when needed.", with: "The session id and the project root are read from `$.session.id()` and `$.session.root()` when needed and are not stored; `register.ts` passes `root()` as `loadConfig`'s `cwd`, not `cwd()`, because a subagent's `cwd()` is its own folder." Leave the `config.ts` bullet as it is. Do not edit assumption rows 20 and 26.
3. **The `commands.ts` bullet** ("It returns the new state or active list and the message"). It returns the new `gate` plus a message. Also list `/gate-check`'s report, the origin check and the not-set-up texts.
4. **Revoke sentence** ("which `register.ts` applies after `commands.ts` returns the new `active`"). Change it to: inside the same `update`, on the new `gate` that `commands.ts` returns.
5. **The Commands section**, after "Only the user switches profiles". Name the origin allowlist: `/gate-on` and `/gate-off` act only for origin `composer` or `bridge`, or `sdk` in an interactive session (`gate.headless` not true). Every other or unknown kind, and `sdk` under `claude -p`, changes nothing. `/gate-status` and `/gate-check` need no check. `/gate-check` sets `exitCode` 1 on errors.
6. **The `session.start` Events row.** It registers the commands, starts the state once and stores `headless` from `isInteractive`. Draft 12 applies the starting profiles.
7. **The Draft 04 row of "Impact on the drafts"** ("the re-read-then-set rule stays valid"). Every write goes through `update`, and there is no hand-written retry loop.
8. **The Failure section** ("handlers return constants or a value the hook already holds"). Add the exception: the non-gating `session.start` `.catch` writes `headless` through `update` and returns `next(e)`. Apply the same exception to the Security-model row "A hook throws, overruns or answers badly" ("handlers return constants").
9. **The Security-model row "Claude switches a profile itself".** Add the origin allowlist from item 5 to "How it is closed".
10. **Known limits.** Add a short list under Security model, headed "Known limits (for `SECURITY.md`, Draft 13)":
    - Any plugin can read `$.state`. Another plugin can hook `state.set` and rewrite `gate`, or hook `command.run` above ours and rewrite `args` (`origin` passes through unchanged).
    - The session id is not stored, so a reset that throws or overruns the shared 1.5 s `session.end` bound leaves profiles active after `/clear`.
    - A refused `claude -p "/gate-on x"` exits 0 (only `/gate-check` sets `exitCode`), so a script cannot see the refusal.
    - If the `session.start` `.catch`'s own write also fails, `headless` stays unset and reads as false, so an `sdk` `/gate-on` in `claude -p` would be accepted.
    - `$.session.root()` can change mid-session (`/cd`, a worktree move), but `logDir` and the proposals stay cached in `gate.config` until the next reset.
11. **The TypeScript bullet** in Code structure ("The mod only needs its own `PluginState` contract"). Add: the contract must be self-contained, so it holds a copy of the `gate` state types; `skipLibCheck` stays on, so the contract is not checked itself, and `tests/commands-types.test.ts` keeps the copy equal to `commands.ts`.
12. **`docs/mods-api-notes.md`, claim 10.** Change the heading's condition from "CONFIRMED (conditional)" to "CONFIRMED (contract must be self-contained)". The quote "The module imports its value types from `'../types'`" spans a line break, so find it by "value types from". After it, add the findings of the 2026-11-30 probes (#6 decision 6), wrapped at about 80 columns like the rest of the file:
    - `claude plugin validate` refuses a `$.state` key no valid contract declares ("is not declared"); a `PluginState` augmentation in a `.ts` file does not count. It reads `./types/index.d.ts` even when `plugin.json` has no `types` entry, and refuses `export {};`.
    - With `skipLibCheck: true` the contract is not checked: an unresolved name in it silently becomes `any`. With `skipLibCheck: false` the engine's types clash with `@types/node` (TS2403 on `URL`, `crypto`, `TextEncoder` and others), so it cannot be turned off.
    - So this repo keeps its value types in checked `.ts` files and the contract holds a copy, guarded by an `expectTypeOf` equality test, instead of importing from `'../types'`.

## Checks

`npm run format` and `npm run check` (including `docs:lint` and `check:docs`) pass.
