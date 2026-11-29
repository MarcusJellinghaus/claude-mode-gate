# Summary: Repo security code (#47)

Add the OpenSSF Scorecard workflow, record the live repo settings in `docs/repo-settings.md`, close the design.md open item, and sharpen the required-check note in `ci.yml` and `.claude/CLAUDE.md`. The input is the comment on #13 headed `## Read-back 2026-11-29 (supersedes the 2026-10-10 comment)`. Its values are copied into step 2, so the steps are self-contained.

## Architectural and design changes

- **New CI workflow, outside the gate set.** `.github/workflows/scorecard.yml` is a verbatim copy of mcp-coder's file, formatted by Prettier. It runs only on `main` (weekly schedule, `main` push, `branch_protection_rule`), publishes the OpenSSF score and uploads SARIF to code scanning. It is not a required check and not part of `npm run check`. Its first real run happens after merge. It does not conflict with CodeQL default setup, because it is not a CodeQL analysis workflow.
- **One settings doc.** `docs/repo-settings.md` is the single record of the GitHub repo settings (ruleset, code scanning, security and merge settings, what is not set, known limits). It records the read-back state, not a desired state, and points to #13 for the `gh api` reads. The 16 required contexts appear once, inside the pretty-printed ruleset JSON, so there is one place to update.
- **A process rule instead of a drift test.** The `ci.yml` header and a CLAUDE.md Workflow bullet say that job and matrix `name:` values are check names, and that changing a required job also needs the `main` ruleset and `docs/repo-settings.md` updated. No test parses `ci.yml` against the ruleset (KISS; CI cannot read the ruleset without an admin token).
- **design.md:** the "Repo setup" open item is closed and "Repo layout" lists `repo-settings.md`.
- No production code changes. `plugin/`, `tests/` and `scripts/` are untouched. SECURITY.md and README.md are untouched (#15 owns them).

## TDD

No step adds code with behaviour a unit test could cover. The checks are the existing gates: `check:pins` (Scorecard pins), `format:check` (YAML and Markdown), `docs:lint` (markdownlint, MD040 fence languages), and link-check on root `*.md` (the CHANGELOG link). Each step runs `npm run format`, then `npm run check`, before its commit.

## Files

- Create `.github/workflows/scorecard.yml` (step 1).
- Modify `CHANGELOG.md` (steps 1 and 2).
- Create `docs/repo-settings.md` (step 2).
- Modify `docs/design.md` (step 2).
- Modify `.github/workflows/ci.yml` (step 3).
- Modify `.claude/CLAUDE.md` (step 3).

## Steps

1. [step_1.md](step_1.md): add the Scorecard workflow, plus a CHANGELOG line.
2. [step_2.md](step_2.md): write `docs/repo-settings.md`, update design.md, plus a CHANGELOG line.
3. [step_3.md](step_3.md): the required-check note in the `ci.yml` header and `.claude/CLAUDE.md`.

Each step is one commit. Commit messages use the conventional format with no attribution footer, and `git_commit` always gets explicit `paths`.

## After merge (owner, not the pipeline)

- On the PR, merge was blocked until the 16 required checks passed, a PR behind `main` had to be updated first, and only squash merge was offered.
- The first Scorecard run on `main` succeeded and its results show in code scanning.
- `mcp-coder verify` shows no `[ERR]` or `[WARN]` in GITHUB SECURITY.
