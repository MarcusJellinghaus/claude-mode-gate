# Step 13 — Kit harness: `fs.stat`, `session.cwd`, `ui.toast`, ENOENT probe

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 13 only: extend `plugin/tests/harness.ts` and add the probe rows to a new `plugin/tests/guard-hooks.test.ts`. If the ENOENT probe row shows that a harness hook answering `{ deny: "… failed: ENOENT" }` does **not** make `$.fs.stat` reject with a message ending in ` failed: ENOENT`, write one line to `pr_info/.blocked.txt` and stop. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `test(plugin): answer fs.stat, session.cwd and ui.toast in the kit harness`.

## WHERE

`plugin/tests/harness.ts`, `plugin/tests/guard-hooks.test.ts` (new)

## WHAT

```ts
export interface HarnessOptions {
  // ...existing
  // Answers $.fs.stat per (POSIX) path; default: the path exists and resolves to itself (realPath = e.path as received).
  stat?: (path: string) => { realPath?: string } | { deny: string };
  // The answer to $.session.cwd(); default ROOT.
  cwd?: string;
  // "deny" makes the ui.toast hook beneath answer { deny }.
  toast?: "record" | "deny";
}
export interface Harness {
  // ...existing
  toasts: string[]; // every $.ui.toast text, in order
  toastedAt: (n: number) => Promise<string>; // like loggedAt
}
```

## HOW

- `on("fs.stat", …)` logs `fs.stat <posix path> resolve=<e.resolve>` to `h.log`, then returns `{ value: { kind: "file", size: 0, mtimeMs: 0, isLink: false, realPath } }` or the `stat` option's `{ deny }`.
- `on("session.cwd", …)` logs `session.cwd` and returns `{ value: cwd }`.
- `on("ui.toast", …)` pushes `e.text` to `toasts`, wakes waiters (shared helper with `loggedAt`), returns `{ value: undefined }` or `{ deny: "no toast" }` when `toast: "deny"`.
- The kit rewrites `/home/u/x` to `C:\home\u\x` on Windows: the `stat` option receives the POSIX form (`posix()`), and `realPath` echoes the path exactly as received.
- A throwing test hook is skipped by the kit, so missing paths are modelled only with `{ deny }`.

## ALGORITHM

None.

## DATA

As above.

## Tests (first)

In `plugin/tests/guard-hooks.test.ts`:

- probe: with `stat: (p) => p === "/repo/missing" ? { deny: "stat /repo/missing failed: ENOENT" } : { realPath: p }`, `$.fs.stat("/repo/missing", { resolve: true })` rejects and its message ends in ` failed: ENOENT`; an existing path resolves with `realPath`;
- `$.session.cwd()` answers the `cwd` option;
- `$.ui.toast("x")` is recorded (`await h.toastedAt(0)` is `"x"`).
