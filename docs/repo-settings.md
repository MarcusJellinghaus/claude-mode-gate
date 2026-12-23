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

- CodeQL default setup: state `configured`, query suite `default`, languages `actions`, `javascript`, `javascript-typescript` and `typescript`.
- Python is left out: the repo has no Python code since the old Jenkins watcher was removed (#97), and default setup fails on a listed language with no code. When Python scripts or tools are added, add `python` to the CodeQL languages in the same PR.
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
- The four floor checks, `typecheck (floor)`, `lint (floor)`, `plugin:validate (floor)` and `plugin:test (floor)`, are not required (owner decision).
- The four daily checks in `claude-code-latest.yml`, `typecheck (latest)`, `lint (latest)`, `plugin:validate (latest)` and `plugin:test (latest)`, are not required. A failure is reported only by GitHub's workflow notification.
- The floor job and the latest workflow install with `npm install`, not `npm ci`, on purpose: each sets the pin to its version in its checkout. OpenSSF Scorecard's Pinned-Dependencies check flags that; it is accepted.
- GitHub disables a scheduled workflow after 60 days without repository activity, which stops the daily latest run until it is re-enabled.
- Auto-merge is allowed: a PR with auto-merge on would merge once the 16 required checks pass, even with `plugin:validate` red. Nothing turns it on today.
- `secret-scan`, `link-check` and `check-forbidden-folders` have skipped same-name twins on a PR, which may let a required check pass; GitHub does not document which same-name run counts.
- `unit-tests (Node 24, …)` runs for real on both `push` and `pull_request`: a same-name pair with the same ambiguity.
- Skipped matrix jobs report under the literal name `matrix.check.name`, so they cannot mask a required check.
- Fork PRs never get the push-only checks, so they cannot merge.
