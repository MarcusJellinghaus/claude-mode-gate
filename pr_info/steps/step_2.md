# Step 2: `docs/repo-settings.md` and design.md

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) exactly. Create `docs/repo-settings.md` with the content below, delete the design.md open item, add `repo-settings.md` to design.md "Repo layout", and add the CHANGELOG line. Do not guess or change any value. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`. Do not touch SECURITY.md or README.md.

## WHERE

- Create `docs/repo-settings.md`.
- Modify `docs/design.md` in the "Open items" and "Repo layout" sections.
- Modify `CHANGELOG.md`: add one bullet at the top of `## Unreleased`.

## WHAT

No functions. One Markdown doc with six sections: intro (source and how to re-read), `main` ruleset, Code scanning, Settings, Not set, Known limits.

## HOW

1. **Source check.** Every value below comes from #13's comment headed `## Read-back 2026-11-29 (supersedes the 2026-10-10 comment)`. If you doubt a value, read that comment with `github_issue_view(number=13, include_comments=true, max_lines=2000)`, not the 2026-10-10 one. If a value below contradicts the comment, write one line to `pr_info/.blocked.txt` and stop.
2. **Create `docs/repo-settings.md`** with exactly this content. The JSON is the read-back body, pretty-printed: only the whitespace differs.

   ````markdown
   # Repository settings

   The live GitHub settings of this repo, as read back by the owner on 2026-11-29 in [#13](https://github.com/MarcusJellinghaus/claude-mode-gate/issues/13) (the comment headed "Read-back 2026-11-29"). This page records that state; it is not a desired state. To read the state again, run the `gh api` reads in that comment.

   ## `main` ruleset

   Ruleset 24823776 is the only ruleset. It requires 16 status checks, strict (the branch must be up to date), all from the GitHub Actions app (`integration_id` 15368). The body as read back:

   ```json
   {
     "bypass_actors": [],
     "conditions": { "ref_name": { "exclude": [], "include": ["~DEFAULT_BRANCH"] } },
     "enforcement": "active",
     "name": "main",
     "rules": [
       {
         "parameters": {
           "allowed_merge_methods": ["squash"],
           "dismiss_stale_reviews_on_push": false,
           "require_code_owner_review": false,
           "require_extra_approval_for_unattributed_changes": true,
           "require_last_push_approval": false,
           "required_approving_review_count": 0,
           "required_review_thread_resolution": false,
           "required_reviewers": []
         },
         "type": "pull_request"
       },
       {
         "parameters": {
           "do_not_enforce_on_create": false,
           "required_status_checks": [
             { "context": "unit-tests (Node 24, ubuntu-latest)", "integration_id": 15368 },
             { "context": "unit-tests (Node 24, windows-latest)", "integration_id": 15368 },
             { "context": "audit", "integration_id": 15368 },
             { "context": "check-forbidden-folders", "integration_id": 15368 },
             { "context": "typecheck", "integration_id": 15368 },
             { "context": "lint", "integration_id": 15368 },
             { "context": "format:check", "integration_id": 15368 },
             { "context": "arch", "integration_id": 15368 },
             { "context": "deadcode", "integration_id": 15368 },
             { "context": "docs:lint", "integration_id": 15368 },
             { "context": "check:manifests", "integration_id": 15368 },
             { "context": "check:catch", "integration_id": 15368 },
             { "context": "check:pins", "integration_id": 15368 },
             { "context": "check:docs", "integration_id": 15368 },
             { "context": "secret-scan", "integration_id": 15368 },
             { "context": "link-check", "integration_id": 15368 }
           ],
           "strict_required_status_checks_policy": true
         },
         "type": "required_status_checks"
       },
       { "type": "required_linear_history" },
       { "type": "non_fast_forward" },
       { "type": "deletion" }
     ],
     "target": "branch"
   }
   ```

   The effective rules on `main` (`rules/branches/main`) are the same five rules with the same parameters; `required_linear_history`, `non_fast_forward` and `deletion` have `parameters: null`. No classic branch protection adds a rule.

   ## Code scanning

   - CodeQL default setup: state `configured`, query suite `default`, languages `actions`, `javascript`, `javascript-typescript`, `python` and `typescript`.
   - There is no CodeQL workflow file. On a PR, CodeQL reports as one check named `CodeQL` (app 57789); it is not required.
   - OpenSSF Scorecard (`.github/workflows/scorecard.yml`) uploads its SARIF results to code scanning and publishes its score. It runs on `main` only and is not required.

   ## Settings

   - Visibility: public.
   - Dependabot alerts: on.
   - Dependabot security updates: on, not paused.
   - Secret scanning: on.
   - Secret scanning push protection: on.
   - Secret scanning non-provider patterns: off.
   - Secret scanning validity checks: off.
   - Squash merge: on. Merge commits and rebase merge: off.
   - Delete branch on merge: on.
   - Always suggest updating the branch (`allow_update_branch`): on.
   - Auto-merge (`allow_auto_merge`): allowed.

   ## Not set

   Decided in #13:

   - No ruleset for `v*` tags.
   - Immutable releases: off.
   - Workflow approval for outside contributors: GitHub's default.

   ## Known limits

   - `plugin:validate` and `plugin:test` are not required checks (owner decision).
   - Auto-merge is allowed: a PR with auto-merge on would merge once the 16 required checks pass, even with `plugin:validate` red. Nothing turns it on today.
   - `secret-scan`, `link-check` and `check-forbidden-folders` have skipped same-name twins on a PR, which may let a required check pass; GitHub does not document which same-name run counts.
   - `unit-tests (Node 24, …)` runs for real on both `push` and `pull_request`: a same-name pair with the same ambiguity.
   - Skipped matrix jobs report under the literal name `matrix.check.name`, so they cannot mask a required check.
   - Fork PRs never get the push-only checks, so they cannot merge.
   ````

3. **design.md, "Open items":** delete exactly this line and leave "The marketplace name." in place:

   ```markdown
   - Repo setup: apply the ruleset on `main` (PR and CI required, admins included), CodeQL, action pinning.
   ```

4. **design.md, "Repo layout":** change the line `  docs/                    design.md, mods-api-notes.md` to `  docs/                    design.md, mods-api-notes.md, repo-settings.md`, keeping the alignment.
5. **CHANGELOG.md:** add this bullet as the first line under `## Unreleased`:

   ```markdown
   - [docs/repo-settings.md](docs/repo-settings.md) records the live repo settings as read back in #13: the `main` ruleset with its 16 required checks, CodeQL default setup, the security and merge settings, what is not set, and the known limits. The design.md open item on repo setup is closed.
   ```

6. Run `npm run format`, then read `docs/repo-settings.md` back. Prettier may reflow the JSON fence, but each required context must still be on its own line and every value must be unchanged. If the contexts end up on one line, add them after the JSON as a plain list of the 16 names.
7. Run `npm run check` and fix any failing gate without changing a recorded value.
8. Commit with `git_commit(paths=["docs/repo-settings.md", "docs/design.md", "CHANGELOG.md"], message="docs(repo): record repo settings in docs/repo-settings.md")`.

## ALGORITHM

None: write the doc, make two line edits, format, check.

## DATA

The ruleset JSON as above. 16 contexts, `integration_id` 15368, `strict_required_status_checks_policy: true`.

## Notes

- Every code fence needs a language (MD040).
- lychee checks only the root `*.md` files, so the CHANGELOG link `docs/repo-settings.md` must resolve.
- `check:docs` needs no change.
