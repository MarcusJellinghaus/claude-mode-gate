# Step 1: Pin the `/gate-why` example to `Bash(git commit -m *)`

See [summary.md](summary.md). One commit.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_1.md`). Implement only this step, test first: change the rule in the `whyText` README test, watch it fail, then fix the fixture and the README copy. Run `npm run format`, then `npm run check`, then commit with `git_commit` (explicit `paths`) and push with `git_push`.

## Why

`tests/fixtures/readme-gate-why.txt` shows `rule=Bash(git commit *) profile=git-write`, but the built-in `git-write` holds `Bash(git commit -m *)` (`plugin/hooks/builtin-profiles.ts`). The example must show a rule the profile really has.

## Precondition

`tests/fixtures/readme-gate-why.txt` contains `rule=Bash(git commit *) profile=git-write`, and `tests/log-format.test.ts` has `rule: "Bash(git commit *)"` inside `it("prints the pinned README example", …)` of `describe("whyText", …)`. If not, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- `tests/log-format.test.ts`: the `whyText` › "prints the pinned README example" case only.
- `tests/fixtures/readme-gate-why.txt`
- `README.md`: the `/gate-why` example block under Commands.

## WHAT

No new functions. Three string edits:

1. **Test (first):** in that one case, `rule: "Bash(git commit *)"` → `rule: "Bash(git commit -m *)"`. Run `npm run test -- tests/log-format.test.ts`: it must fail (output no longer equals the fixture).
2. **Fixture:** `rule=Bash(git commit *)` → `rule=Bash(git commit -m *)`. Keep LF line endings and no trailing newline (`.gitattributes` forces LF for `tests/fixtures/*.txt`). Re-run the test: it passes.
3. **README copy:** the same change in the `/gate-why` `text` block.

Other tests that use `Bash(git commit *)` as plain rule data (`gate-hints`, `gate-path`, `config-rule`) stay unchanged.

## DATA

The fixture after the change:

```text
Last 2 verdicts (this session):
2026-10-09T10:15:00.000Z ask Bash source=bash-downgrade rule=- profile=- agent=main
2026-10-09T10:15:07.000Z allow Bash source=rule rule=Bash(git commit -m *) profile=git-write agent=main
```

## Checks and commit

- `npm run format`, `npm run check` (all gates pass).
- `git_commit(message="fix(tests): pin the /gate-why example to Bash(git commit -m *)", paths=["tests/log-format.test.ts", "tests/fixtures/readme-gate-why.txt", "README.md"])`, then `git_push`.
