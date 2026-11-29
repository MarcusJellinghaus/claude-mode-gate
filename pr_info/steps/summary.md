# Summary: no shipped baseline, one built-in, not-set-up signal (#56)

Follow-up to #54 (Draft 02), part of #16, blocks #6. #51 decided that the mod ships no baseline; #54 merged the older design. This change removes the shipped baseline and the `issues` built-in, adds a not-set-up result to `loadConfig`, makes a `MODE_GATE_CONFIG` that names a missing file an error, and brings the docs back in line with #51.

## Architectural and design changes

- **No shipped baseline.** `plugin/hooks/baseline.ts` (41 allow rules) is deleted. The baseline is the `baseline` key of the user file; a user file without it has an empty baseline. There is no default to fall back to. The 41-rule list stays recoverable for #11 with `git show 302874b:plugin/hooks/baseline.ts`.
- **One built-in profile.** `plugin/hooks/builtin-profiles.ts` defines only `git-write`. `issues` moves to `examples/config.json` in #11.
- **Simpler loader.** With the default gone:
  - `LoadDeps.baseline` and the `"baseline"` member of `Source` go;
  - the baseline is `user.baseline ?? emptyBaseline()` and its layer is always the user layer;
  - `buildLayers` takes a plain `RuleSet`;
  - `buildResult` decides on `errors.length === 0` alone.
- **New result variant: not set up.** No user file at the default path (`$XDG_CONFIG_HOME/mode-gate/config.json`, else `~/.config/mode-gate/config.json`). It is plain JSON, like the rest of the result:

  ```ts
  type LoadResult =
    | {
        ok: true;
        setUp: true;
        config;
        configPath?: string;
        logDir: string;
        startProfiles: string[];
        warnings: Issue[];
      }
    | {
        ok: true;
        setUp: false;
        config /* empty baseline, profiles {}, proposals {} */;
        configPath: string;
        logDir: string;
        startProfiles: [];
        warnings: Issue[];
      }
    | {
        ok: false;
        errors: Issue[];
        baseline: RuleSet;
        configPath?: string;
        logDir: string;
        startProfiles: [];
        warnings: Issue[];
      };
  ```

  `setUp` is the literal discriminant on both `ok: true` variants. A consumer that ignores it still gets an empty baseline: stricter, never looser.

- **Early return.** `loadConfig` returns the not-set-up result right after the user-file read, before the cross-layer check, the project file and `parseStartProfiles`. So it gives no proposals, no project warnings and no `MODE_GATE_PROFILES` warnings. Only the warnings gathered so far are kept, unfiltered: the trusted-env warnings about env names the repo's settings set (as the issue requires) and any built-in warnings. Errors win: when an error was collected before that point (for example a broken built-in), the load goes on and ends `ok: false`.
- **Explicit missing file is an error.** When the trusted env holds `MODE_GATE_CONFIG` and the file is missing, an error is added with `source: "env"` and `path: "env.MODE_GATE_CONFIG"`; it fails closed (`ok: false`, empty baseline). A repo-set `MODE_GATE_CONFIG` is already dropped by `trustedEnv`, so the default path applies then.
- **Architecture rules.** `config.ts` may import only `policy.ts` and `builtin-profiles.ts`; the one data file is `builtin-profiles.ts`.

## Files

Deleted:

- `plugin/hooks/baseline.ts`

Created:

- `tests/config-not-set-up.test.ts`

Modified:

- `plugin/hooks/config.ts`, `plugin/hooks/builtin-profiles.ts`
- `tests/config-fixtures.ts`, `tests/config.test.ts`, `tests/config-fail.test.ts`, `tests/config-layers.test.ts`, `tests/config-proposals.test.ts`, `tests/config-data.test.ts`, `tests/fixtures/policy/bash.ts`
- `.dependency-cruiser.cjs`
- `docs/architecture/architecture.md`, `.claude/CLAUDE.md` (Architecture rules)
- `README.md`, `package.json`, `plugin/.claude-plugin/plugin.json`, `CHANGELOG.md`
- `docs/design.md`

Checked, no change: `vitest.config.ts`, `stryker.config.json`, `knip.json`, `.large-files-allowlist`, `scripts/check-arch-modules.mjs`, `mode-gate.schema.json`.

## Steps

1. [step_1.md](step_1.md): remove the shipped baseline and the `issues` built-in, plus the tests, architecture rules, taglines and CHANGELOG that go with it.
2. [step_2.md](step_2.md): missing-file handling: the not-set-up result and the missing-explicit-file error, test-first.
3. [step_3.md](step_3.md): `docs/design.md`: restore #51's text and fix the remaining #54 passages.

Each step is one commit: `npm run format`, then `npm run check`, then `git_commit` with explicit `paths`. In a fresh checkout, run `npm run typecheck` before `npm run test`.

## Out of scope

The command texts for not set up (#6), the band text (#9), the tool-hook behaviour when not set up (#14), and the contents of `git-write` and `examples/config.json` (#11).
