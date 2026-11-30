# Step 7: the `floor-checks` CI job

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_7.md`) only. Add the job to `.github/workflows/ci.yml` and update the docs. There is no unit test for a workflow; `npm run check` (with `check:pins`) and the CI run are the check. Run `npm run format`, then `npm run check`. Do not commit or push: the implement workflow commits and pushes after the step. The `(floor)` CI results are checked after implementation, not in this step. Never raise the floor and never skip or weaken a test.

## WHERE

- `.github/workflows/ci.yml`
- `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, `CHANGELOG.md`

## WHAT

A new job after `push-checks`:

```yaml
# Not required: the version-dependent gates on the oldest Claude Code the mod supports, the
# floor in plugin.json's engines. npm install (not npm ci, which refuses a package.json that
# disagrees with the lock) sets the pin to the floor in this checkout only.
floor-checks:
  runs-on: ubuntu-latest
  if: github.event_name != 'pull_request'
  strategy:
    fail-fast: false
    matrix:
      check: ["typecheck", "lint", "plugin:validate", "plugin:test"]
  name: ${{ matrix.check }} (floor)
  steps:
    - uses: actions/checkout@<same SHA as ci.yml> # v7.0.1
    - uses: actions/setup-node@<same SHA as ci.yml> # v7.1.0
      with:
        node-version: 22
        cache: npm
    - name: Install the Claude Code floor
      run: |
        FLOOR=$(node -p "require('./plugin/.claude-plugin/plugin.json').engines['claude-code'].slice(2)")
        echo "Claude Code floor: $FLOOR"
        npm install --save-dev --save-exact "@anthropic-ai/claude-code@$FLOOR"
    - run: npm run types:lay
    - name: Environment info
      run: |
        uname -a
        node --version
        npm --version
        git --version
    - name: Run ${{ matrix.check }}
      run: npm run ${{ matrix.check }}
```

## HOW

- Reuse the exact action SHAs and version comments already in `ci.yml` (`check:pins`).
- Check names `<gate> (floor)` differ from the required bare names, so no ruleset change.
- `--save-exact` matters: `lay-types.mjs` compares the pin as a plain version.
- The job runs no vitest, so `jobsTestingBeforeTypesLay` in `tests/repo-structure.test.ts` needs no change.
- Header comment of `ci.yml`: add that the floor job runs on every push beside `push-checks`, is not required, and installs with `npm install`.

## ALGORITHM

```text
read floor from plugin.json → set it as the exact pin with npm install → lay the types with it → run one gate
```

## DATA

Four check contexts: `typecheck (floor)`, `lint (floor)`, `plugin:validate (floor)`, `plugin:test (floor)`.

## CI result

This step cannot see CI: the workflow commits and pushes after it. The `(floor)` jobs run on that push. If one fails, the fix is never to raise the floor, skip or weaken a test, or change the job to pass: stop and report, and the owner decides (issue #65, Decision 3).

## Docs

- `.claude/CLAUDE.md`:
  - Commands table, `typecheck` and `plugin:validate` rows: locally with the pinned Claude Code; CI also runs them on the floor.
  - Testing strategy item 6: `claude plugin validate --strict` and `claude plugin test` run with the pinned version in `npm run check` and CI; CI also runs `typecheck`, `lint`, `plugin:validate` and `plugin:test` on the floor in `plugin.json` (`floor-checks`, not required).
- `docs/design.md`, Assumptions (the supported-versions line from Step 2): add how CI checks the range: the gates on the pin, and the four version-dependent gates on the floor on every push.
- `docs/design.md`, Security model row "Claude Code below the floor, or the module refused" (from Step 6): append "CI's floor job proves the floor on every push."
- `docs/repo-settings.md`, Known limits:
  - The four `(floor)` checks are not required (owner decision).
  - The floor job installs with `npm install` on purpose; OpenSSF Scorecard's Pinned-Dependencies check flags it, and that is accepted.
- `CHANGELOG.md`: CI runs `typecheck`, `lint`, `plugin:validate` and `plugin:test` on the Claude Code floor on every push (not required). Rewrite the existing line ending "the supported Claude Code version is the one pinned in `package.json`" so it no longer says that.

## Commit

`ci: run the version-dependent gates on the Claude Code floor`
Paths: `.github/workflows/ci.yml`, `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, `CHANGELOG.md`.
