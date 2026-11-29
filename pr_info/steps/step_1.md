# Step 1: OpenSSF Scorecard workflow

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) exactly. Create `.github/workflows/scorecard.yml` as a verbatim copy of mcp-coder's file and add the CHANGELOG line. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`. Change nothing else.

## WHERE

- Create `.github/workflows/scorecard.yml`.
- Modify `CHANGELOG.md`: add one bullet at the top of `## Unreleased`.

## WHAT

No functions. One GitHub Actions workflow with one job, `analysis` (name `Scorecard analysis`), and three steps: checkout, `ossf/scorecard-action`, and `github/codeql-action/upload-sarif`.

## HOW

1. Read the source: `read_reference_file(reference_name="mcp-coder", file_path=".github/workflows/scorecard.yml")`. If it cannot be read, write one line to `pr_info/.blocked.txt` and stop.
2. Save its content unchanged as `.github/workflows/scorecard.yml`. After `npm run format` (HOW 5), the file is expected to read as below. This is the reference as of planning time, formatted by Prettier; if the reference has changed since, the formatted reference wins:

   ```yaml
   name: Scorecard supply-chain security

   on:
     branch_protection_rule:
     schedule:
       - cron: "30 1 * * 1"
     push:
       branches: [main]

   permissions: read-all

   jobs:
     analysis:
       name: Scorecard analysis
       runs-on: ubuntu-latest
       permissions:
         security-events: write
         id-token: write
         contents: read
         actions: read
       steps:
         - name: Checkout code
           uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
           with:
             persist-credentials: false

         - name: Run analysis
           uses: ossf/scorecard-action@23f22cd43608bae7a1f1fa2603d7314dee9538a5 # v2.6.0
           with:
             results_file: results.sarif
             results_format: sarif
             publish_results: true

         - name: Upload to code scanning
           uses: github/codeql-action/upload-sarif@1bd86f2fdb4b86187fa4059f16f31a3202acc9ea # v4.39.4
           with:
             sarif_file: results.sarif
   ```

3. Do not adapt it. Add no steps (no "Environment info"), no top-level `env` or `defaults`, and no comments. Keep every SHA pin. With `publish_results: true`, scorecard-action restricts what the workflow may contain.
4. Add this bullet as the first line under `## Unreleased` in `CHANGELOG.md`:

   ```markdown
   - OpenSSF Scorecard (`.github/workflows/scorecard.yml`, copied from mcp-coder) runs weekly, on a push to `main` and on branch protection changes; it publishes the score and uploads its SARIF results to code scanning. It is not a required check.
   ```

5. Run `npm run format`. Expect Prettier to change only quoting and spacing (`'30 1 * * 1'` to `"30 1 * * 1"`, `[ main ]` to `[main]`), giving the block in HOW 2. Content must not change.
6. Run `npm run check`. If `check:pins` fails, write one line to `pr_info/.blocked.txt` naming the unpinned action and stop. Fix any other failing gate.
7. Commit with `git_commit(paths=[".github/workflows/scorecard.yml", "CHANGELOG.md"], message="ci(security): add OpenSSF Scorecard workflow")`.

## ALGORITHM

None: copy, format, check.

## DATA

The workflow triggers are `branch_protection_rule`, the weekly `schedule` and `push` to `main`. Top-level `permissions: read-all`. The job-level permissions are `security-events: write`, `id-token: write`, `contents: read` and `actions: read`. The output is `results.sarif`, uploaded to code scanning.

## Notes

- The PR cannot run Scorecard: it runs only on `main`. Its first run is an after-merge check.
- `check-sensitive-files` will warn about `.github/workflows/` on the PR. That is expected.
- Do not add Scorecard to the `main` ruleset or to any docs in this step.
