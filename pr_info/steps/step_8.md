# Step 8: the daily `claude-code-latest.yml` workflow

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_8.md`) only. Step 7's `floor-checks` job in `ci.yml` is the model: copy its install pattern. Add the new workflow file and update the docs. There is no unit test for a workflow; `npm run check` (with `check:pins`) is the check, and the workflow itself runs after merge. Run `npm run format`, then `npm run check`. Do not commit or push: the implement workflow commits and pushes after the step.

## WHERE

- New: `.github/workflows/claude-code-latest.yml`
- `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, `CHANGELOG.md`

## WHAT

```yaml
name: Claude Code latest

# Daily: the version-dependent gates on the newest Claude Code release, so a breaking
# release shows before users update. Not a required check; a failure is reported by GitHub's
# normal notification. Its own file because ci.yml's schedule also starts the mutation tests.

on:
  schedule:
    - cron: "30 5 * * *"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  latest-checks:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        check: ["typecheck", "lint", "plugin:validate", "plugin:test"]
    name: ${{ matrix.check }} (latest)
    steps:
      - uses: actions/checkout@<same SHA as ci.yml> # v7.0.1
      - uses: actions/setup-node@<same SHA as ci.yml> # v7.1.0
        with:
          node-version: 22
          cache: npm
      - name: Install the latest Claude Code
        run: |
          LATEST=$(npm view @anthropic-ai/claude-code version)
          echo "Claude Code latest: $LATEST"
          npm install --save-dev --save-exact "@anthropic-ai/claude-code@$LATEST"
      - run: npm run types:lay
      - name: Run ${{ matrix.check }}
        run: npm run ${{ matrix.check }}
```

## HOW

- A matrix, like the floor job, so every gate reports even when another fails (sequential steps would skip the later gates). Each row resolves `latest` to a concrete version and prints it; a release landing mid-run is visible in the logs.
- No secrets, no `concurrency` needed, no `push` or `pull_request` trigger.
- No vitest runs in this workflow, so the types-before-vitest check in `tests/repo-structure.test.ts` stays `ci.yml`-only.
- `check:pins` scans every workflow file: reuse `ci.yml`'s SHAs.

## ALGORITHM

```text
resolve latest to X.Y.Z → set it as the exact pin with npm install → lay the types → run one gate
```

## DATA

Four check contexts: `typecheck (latest)`, `lint (latest)`, `plugin:validate (latest)`, `plugin:test (latest)`.

## Docs

- `.claude/CLAUDE.md`, Testing strategy item 6: add that the same four gates run daily on the latest release (`claude-code-latest.yml`).
- `docs/design.md`, Assumptions (the supported-versions line): add the daily run on the latest release.
- `docs/repo-settings.md`, Known limits:
  - The four `(latest)` checks are not required; a failure is reported only by GitHub's notification.
  - Extend the Scorecard line from Step 7 to name the latest workflow too.
  - GitHub disables a scheduled workflow after 60 days without repository activity.
- `CHANGELOG.md`: a daily workflow (`claude-code-latest.yml`, also run by hand) runs `typecheck`, `lint`, `plugin:validate` and `plugin:test` on the latest Claude Code release.

## Commit

`ci: run the version-dependent gates daily on the latest Claude Code`
Paths: `.github/workflows/claude-code-latest.yml`, `.claude/CLAUDE.md`, `docs/design.md`, `docs/repo-settings.md`, `CHANGELOG.md`.
