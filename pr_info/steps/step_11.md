# Step 11: kit regression row, a write to the user config is denied while not set up

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_11.md`, and implement step 11 only.
> This is a regression test of existing behaviour (#7's config-path deny), so it should pass at once. If it fails, write one line to `pr_info/.blocked.txt` and stop.
> Then run `npm run format`, `npm run check` (it runs `npm run plugin:test`) and `git_commit` with `paths`.
> Commit message: `test(guards): pin the user-config deny while not set up`.

## WHERE

- `plugin/tests/guard-hooks.test.ts`: one new `test(...)` next to the existing "not set up: …" rows.

## WHAT

```ts
test("not set up: a write to the user config file is denied", async ($, on) => {
  harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(edit(USER_CONFIG, "person"))).toMatchObject({ decision: "deny" });
});
```

## HOW

- Reuse the file's existing `edit` helper and the `USER_CONFIG` import from `./harness`.
- Use no direct `on(...)` call; the harness options are enough.

## DATA

There is no new data structure.
