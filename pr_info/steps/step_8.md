# Step 8 — `guards.ts`: cannot verify, resolved paths, missing home, not set up

## LLM prompt

Read `pr_info/steps/summary.md` (decisions 5 and 6) and this file. Implement step 8 only, test first in `tests/guards-verify.test.ts` (reuse `tests/guards-fixtures.ts`). Each row states its `resolved` input. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): ask when a guarded path cannot be verified`.

## WHERE

`plugin/hooks/guards.ts`, `tests/guards-verify.test.ts`

## WHAT

`checkPaths` gains an `asks: readonly PathHit[]` input (the field asks from `guardTargets`, rank 1) and returns the single result over all path fields, field asks included. It now reads `setUp` and each target's `resolved`, and ranks "cannot verify" (rank 2) between deny (3) and an ordinary ask (1). Message: `"cannot verify <target.path>: <reason>"`. While not set up, a rank-2 result is returned with `kind: "deny"` (same message); ordinary asks are never converted.

## HOW

Cannot verify comes from:

- `candidatesOf` or `normalisePath` returning `Unverifiable` (undecoded forms, `~name`, `~` with no home);
- a `resolved` entry that is `Unverifiable` (no `realPath`, other `stat` failure, walk to the root);
- a form with `shortName` when the target has no resolved `realPath`;
- no usable home (`homeDirs[0]` missing or not rooted after trimming: `''`, `'   '`, `'relative/home'`) and a target that **escapes `root()`**. This is checked once per target, not per candidate: a rooted `target.path` escapes when its normalised form is outside `projectDirs[0]`; a relative `target.path` escapes when `joinPath(projectDirs[0], path)`, normalised, is outside `projectDirs[0]`. Its candidates joined to `cwd()`, `MCP_CODER_PROJECT_DIR` or the root's `realPath` never trigger this rule. Resolved forms do not trigger it either. A `~` path has no home to expand against and is already unverifiable through `candidatesOf`.

Resolved forms (`realPath` through `normalisePath`) are matched like spelled ones; any deny wins.

## ALGORITHM

```text
hasReal = target.resolved.some(r => "realPath" in r)
forms = spelled candidates (or one Unverifiable) ++ resolved (realPath normalised, or Unverifiable)
rank(form) = max(entry hits (3/1), Unverifiable ? 2 : 0, form.shortName && !hasReal ? 2 : 0)
escapes(target) = !inside(normalisePath(isRooted(p) ? p : joinPath(projectDirs[0], p), drive), projectDirs[0])
rank(target) = max(rank over its forms, noHome && escapes(target) ? 2 : 0)   // p = target.path
best = highest over all targets and forms, then the field asks at rank 1 (first on a tie)
if best.rank === 2 && !setUp -> kind "deny"
```

## DATA

Same `PathHit`; a rank-2 hit is `{ kind: "ask" | "deny", message: "cannot verify …" }`.

## Tests (first)

- Undecoded: one cannot-verify ask per form (`\\?\`, `\\.\`, either separator; stream `:`; trailing dot; trailing space; `C:x`; `///x`); `.` and `..` are not trailing-dot forms; `CLAUDE~1` asks with `resolved: []` and does not with a resolved `realPath`; a deny on the other `move_file` field wins; a deny on the resolved path wins.
- Resolved: harmless spelling with a protected `realPath` denies; protected spelling with a harmless `realPath` still denies; deny beats ask across spelling and resolved; the walked `link/newdir/hooks/x.ts` → `<home>/.claude/plugins/newdir/hooks/x.ts` denies; a symlinked config folder and log folder match through the walked `realPath` in `configFiles`/`logFiles`, also while the file does not exist; `resolved` unverifiable → cannot-verify ask.
- Field asks (inputs built with `guardTargets`): `move_file` with a non-string `source_path` and `destination_path: ".claude/settings.json"` → deny (the field ask does not hide it); `mcp__other__edit_file` without `file_path` (`targets: []`, one field ask) → the ordinary ask, also not set up (never converted); a field ask with a harmless string field → the ordinary ask.
- Precedence and not set up: not set up + `…/mode-gate/config.json.` → deny; set up + same → cannot-verify ask; not set up + `package.json` → ordinary ask; `move_file` from `package.json` to `…/config.json.` → cannot-verify ask set up, deny not set up.
- Missing home (`homeDirs` `[]`, `['']`, `['   ']`, `['relative/home']`): `/home/u/.bashrc` and `../x` ask "cannot verify"; `.claude/settings.json` denies; `package.json` asks; a config file and a log file outside the project deny; `~/x` asks; with `projectDirs [root, otherCwd]` an absolute path under `otherCwd` but outside `root` asks "cannot verify"; with `projectDirs [root, otherCwd]` and no home, a relative `src/a.ts` gives no result (its `otherCwd` candidate does not trigger the rule).
