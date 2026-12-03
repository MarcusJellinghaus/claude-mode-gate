# Step 2 — `isRooted`, `candidatesOf` and `normalisePath`

## LLM prompt

Read `pr_info/steps/summary.md` (decisions 1 and 2) and this file. Implement step 2 only, test first (`tests/paths.test.ts`, table-driven `it.each`). Pin every JavaScript behaviour you rely on (`normalize("NFC")`, `toLowerCase`) in a test row. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): normalise path spellings for the guards`.

## WHERE

`plugin/hooks/paths.ts`, `tests/paths.test.ts`

## WHAT

```ts
/** A path in compare form: folded root and segments, and whether a segment looks like an 8.3 name. */
export interface NormalPath {
  root: string;
  segments: string[];
  shortName: boolean;
}
/** A spelling the guard does not decode, with the reason shown in the ask. */
export interface Unverifiable {
  unverifiable: string;
}

/** True for a drive with a separator, a UNC share or a leading separator: the normaliser's notion of rooted. */
export function isRooted(p: string): boolean;
/** The absolute spellings a tool path may mean: `~` under the home folder, a relative path under every project folder. */
export function candidatesOf(
  path: string,
  projectDirs: readonly string[],
  homeDir: string | undefined,
): string[] | Unverifiable;
/** Folds a rooted spelling into compare form, or says why it cannot. `drive` roots a drive-less path. */
export function normalisePath(path: string, drive: string | undefined): NormalPath | Unverifiable;
```

`isAbsolutePath` keeps its meaning (`\logs` is not absolute); `isRooted("\\logs")` is true. Both exist on purpose, with tests showing the difference.

## HOW

Pure, no imports. Regexes are literals only (`security/detect-non-literal-regexp`).

## ALGORITHM

```text
candidatesOf: "~" or /^~[\\/]/ -> homeDir ? [joinPath(homeDir, rest)] : unverifiable("~ without a home folder")
              /^~/ -> unverifiable("~name"); isRooted(p) or /^[a-z]:/i -> [p]; else projectDirs.map(d => joinPath(d, p))
normalisePath: s = p.normalize("NFC").toLowerCase()
  unverifiable if /^[\\/]{2}[?.](?:[\\/]|$)/ (extended prefix), /^[\\/]{3}/, /^[a-z]:(?![\\/])/ (drive-relative)
  MSYS: /^\/([a-z])(?=\/|$)/ -> "$1:"; root = drive "c:" | UNC "\\server\share" (needs both parts) | leading sep -> drive ?? "" | else unverifiable("relative")
  for seg of rest.split(/[\\/]/) non-empty: "." skip; ".." pop unless empty (root clamp)
    else unverifiable if seg has ":" (stream) or ends in "." or " "; shortName ||= /~\d/.test(seg); push
```

## DATA

`NormalPath` e.g. `C:\Users\X\.Claude\Settings.JSON` → `{ root: "c:", segments: ["users","x",".claude","settings.json"], shortName: false }`; UNC root `"\\\\server\\share"`.

## Tests (first)

- `isRooted` vs `isAbsolutePath` rows (`\logs`, `/home/u`, `C:\x`, `\\srv\share`, `logs`).
- `candidatesOf`: `~`, `~/x`, `~\x` with and without home; `~bob/x` unverifiable; `src/~/x` joined (plain segment); relative joined to each of two project folders; `C:x` returned as is.
- `normalisePath`: both and mixed separators; case (`.CLAUDE/Settings.JSON`, `c:` vs `C:`); NFC both ways (precomposed vs decomposed `é`); Git Bash `/c/Users/x` equals `C:\Users\x`; `C:\..\Users\x` and `\\server\share\..\x` clamp; drive-less `\Users\x` takes the given drive (and `""` without one); `.` and `..` are not trailing-dot forms; one unverifiable row per undecoded form (`\\?\`, `//./`, `a:b` stream, `x.`, `x `, `C:x`, `///x`); `CLAUDE~1` sets `shortName`.
