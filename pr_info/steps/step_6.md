# Step 6 — `guards.ts`: entry table and direct hits

## LLM prompt

Read `pr_info/steps/summary.md` (decisions 3, 5 and 6) and this file. Implement step 6 only, test first in `tests/guards.test.ts` (table-driven: one row = tool, path, expected kind or none). This step handles spelled paths with a usable home folder; containment (step 7) and cannot verify (step 8) come later. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): deny protected paths and ask for risky ones`.

## WHERE

`plugin/hooks/guards.ts`, `tests/guards.test.ts`, `tests/guards-fixtures.ts`

## WHAT

```ts
/** File name of the mod's decision log inside `logDir`; #9 writes it, the guard denies it. */
export const LOG_FILE_NAME = "mode-gate.log.jsonl";
/** The folders and files the entries hang off, each spelled form first, then its walked realPath. */
export interface GuardContext {
  projectDirs: readonly string[]; // [0] is $.session.root()
  homeDirs: readonly string[]; // empty: no home folder
  configFiles: readonly string[]; // empty when configPath is undefined
  logFiles: readonly string[]; // joinPath(logDir, LOG_FILE_NAME) and its realPath
}
/** One path field and where its candidates resolved to. */
export interface PathTarget {
  path: string;
  resolved: readonly Resolved[];
}
/** Checks the path fields of one covered call; returns the strongest hit, or nothing. */
export function checkPaths(input: {
  targets: readonly PathTarget[];
  ctx: GuardContext;
  setUp: boolean;
}): PathHit | undefined;
```

## HOW

Imports `candidatesOf`, `normalisePath` and the types from `./paths`. Entries are a `const` array of objects; matching compares lower-cased segment lists. In this step an unverifiable candidate or form is skipped, and `setUp` and `resolved` are not read yet; step 8 ranks them.

Entry table (`label`, `reason`; message: deny `"<label> is protected: <reason>"`, ask `"<label> needs approval: <reason>"`):

| base          | at / name                                                                                                                                                                                 | kind | label                         | reason                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----------------------------- | ---------------------------------- |
| project, home | `.claude` + name `settings*.json`                                                                                                                                                         | deny | `.claude/settings*.json`      | Claude Code settings can run hooks |
| home          | `.claude/plugins`, tree                                                                                                                                                                   | deny | `~/.claude/plugins/**`        | installed plugins run as code      |
| home          | `.bashrc`, `.bash_profile`, `.profile`, `.zshrc`, `.zprofile`, `.zshenv`, `.config/fish/config.fish`                                                                                      | deny | `~/<name>`                    | the shell runs it at start         |
| home          | `documents/powershell`, `documents/windowspowershell` + name `*profile*.ps1`                                                                                                              | deny | `~/Documents/…/*profile*.ps1` | PowerShell runs it at start        |
| config        | (the file)                                                                                                                                                                                | deny | the mod's config file         | it holds the mod's rules           |
| log           | (the file)                                                                                                                                                                                | deny | the mod's log file            | it records the mod's decisions     |
| project       | `package.json`                                                                                                                                                                            | ask  | `package.json`                | npm runs its scripts               |
| project       | `scripts`, tree                                                                                                                                                                           | ask  | `scripts/**`                  | the allowed npm scripts run it     |
| project       | `eslint.config.js`, `vitest.config.ts`, `.dependency-cruiser.cjs`, `knip.json`, `tsconfig.json`, `.markdownlint-cli2.jsonc`, `.prettierrc.json`, `.oxlintrc.json`, `audit-allowlist.json` | ask  | the name                      | the allowed npm scripts load it    |
| project       | `.mcp.json`; name `.mcp.*.json`                                                                                                                                                           | ask  | `.mcp.json` / `.mcp.*.json`   | it can launch programs             |
| project       | `.github/workflows`, tree                                                                                                                                                                 | ask  | `.github/workflows/**`        | CI runs it                         |
| project       | `.git`, tree                                                                                                                                                                              | ask  | `.git/**`                     | git runs hooks from it             |
| home          | `.claude.json`                                                                                                                                                                            | ask  | `~/.claude.json`              | it can launch programs             |

Two rules in code: under any project or home folder, a `.claude` segment at any depth → deny when `settings*.json` sits directly inside it, else ask (`.claude/` — Claude Code loads skills, agents and instructions from it); anywhere, basename `.npmrc` → ask (npm reads its settings from it).

## ALGORITHM

```text
home = ctx.homeDirs[0]; drive = root of normalisePath(ctx.projectDirs[0]) when it is a drive
bases = normalised projectDirs (project), homeDirs (home), configFiles (config), logFiles (log); drop unverifiable
for target: forms = candidatesOf(target.path, ctx.projectDirs, home) mapped through normalisePath
  for form, for base with form inside base: rel = form.segments after base -> table hit, .claude rule
  for form: .npmrc rule; rank = deny 3 / ask 1; keep the highest (first on a tie) with path = target.path
return best?.hit
```

## DATA

`PathHit` `{ result: { kind, message }, path: target.path }` or `undefined`.

## Tests (first)

Default context in `tests/guards-fixtures.ts`: `projectDirs ["C:\\Users\\x\\proj"]`, `homeDirs ["C:\\Users\\x"]`, `configFiles ["C:\\Users\\x\\.config\\mode-gate\\config.json"]`, `logFiles ["C:\\Users\\x\\proj\\logs\\mode-gate.log.jsonl"]`, set up, `resolved: []`. Check `kind` and `message` (exact text for one row per entry, entry label plus reason for the rest).

- First rows: `Edit` of `.claude/settings.json` and of `src/../.claude/settings.json` deny.
- Deny rows: `.claude/settings.local.json`, `src/x/.claude/settings.json`, `<home>/.claude/settings.json`, `<home>/.claude/plugins/x/hooks/register.ts`, every shell profile (incl. `Documents/PowerShell/Microsoft.PowerShell_profile.ps1`, `Documents/WindowsPowerShell/profile.ps1`), `../.claude/settings.json`, config file (default and a custom `configFiles` path), log file (default and custom `logDir`, absolute and relative; the relative row builds `logFiles` from `loadConfig(fakeDeps(...))`'s `logDir` with `joinPath(logDir, LOG_FILE_NAME)`); `configFiles: []` does not throw and still protects the rest.
- Ask rows: `.claude/CLAUDE.md`, `.claude/skills/x/SKILL.md`, `.claude/settings.txt`, `<home>/.claude/agents/a.md`, `<home>/.claude/projects/p/memory/MEMORY.md` and `.../memory/settings.json` (ask, not deny), every ask entry incl. `.mcp.linux.json`, `.npmrc` in the project, `src/sub/`, home and `D:\other\`; `package.json` with a second project folder (other `cwd()`, `MCP_CODER_PROJECT_DIR`) in `projectDirs`.
- Not protected (`undefined`): `plugin/hooks/register.ts`, `plugin/hooks/policy.ts`, `src/../plugin/hooks/register.ts`, `plugin/types/index.d.ts`, `plugin/tests/gate.test.ts`, `tests/policy.test.ts`, `plugin/.claude-plugin/plugin.json`, `logs/other.log`, `settings.json` outside `.claude`, `src/../../package.json`.
- Look-alikes (`undefined`): `.bashrc.bak`, `.gitignore`, `.github/dependabot.yml`, `src/.mcp.json`, `<home>/.claude.jsonl`, `.npmrc.bak`, `x.npmrc`, `docs/npmrc.md`, `src/package.json.bak`.
- Tools: every covered tool gives the same deny and ask; `move_file` hits on either field; deny on one field beats ask on the other.
- Normalisation: `.CLAUDE/Settings.JSON`; mixed separators; NFC both ways between `homeDirs` and tool path; Git Bash `/c/Users/x/.bashrc` against a Windows home and the reverse; `~/.claude/settings.json` and `~\.bashrc` deny, `~/notes.txt` nothing, `src/~/x` nothing; `./package.json` and `src/../package.json` ask; `C:\..\Users\x\.bashrc` denies; drive-less `\Users\x\.bashrc` denies; with UNC `projectDirs ["\\\\server\\share"]`: `\\server\share\.claude\settings.json` and `\\server\share\..\.claude\settings.json` deny; context values in other forms (mixed separators, case, Git Bash) still match.
- Through `decide` (`policy.ts`): a guard deny beats a profile allow; a profile `deny *` beats a guard ask.
