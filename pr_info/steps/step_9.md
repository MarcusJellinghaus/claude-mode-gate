# Step 9 — `guards.ts`: `redirectHint`

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 9 only, test first in `tests/guards-hints.test.ts`. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): redirect hints for Bash commands`.

## WHERE

`plugin/hooks/guards.ts`, `tests/guards-hints.test.ts`

## WHAT

```ts
/** The full redirect text for a Bash command: why Bash stops, then the hint; undefined without a command. */
export function redirectHint(
  command: string | undefined,
  userHints: Readonly<Record<string, string>> = {},
): string | undefined;
```

## HOW

- "Why" sentence (module constant, not exported): `Bash runs only the commands an allow rule holds`.
- Default hints (a `Map`, Claude Code's built-in tool names, no trailing period): `cat`, `head`, `tail` → `use Read to read files`; `grep`, `rg` → `use Grep to search file contents`; `find`, `ls` → `use Glob to find files`; `git status`, `git diff`, `git log`, `git show` → `use a read-only git tool if one is available`. Fallback: `use a typed tool instead of Bash`.
- Hints merged as `new Map([...DEFAULTS, ...Object.entries(userHints)])`, so a user key overrides a default and `__proto__` stays an ordinary key. No regex is built from hint text; the boundary character is read with `charAt`.
- Word boundary defined locally (do not import `BASH_METACHARACTERS` at runtime): a key matches when the trimmed command equals it, or continues with a character not matching `/[A-Za-z0-9_-]/`. Case-sensitive. Only the start of the command is checked.

## ALGORITHM

```text
if command === undefined or command.trim() === "" -> undefined
c = command.trim(); best = undefined
for [key, text] of merged: if c === key or (c.startsWith(key) and !WORD.test(c.charAt(key.length)))
  if best undefined or key.length > best.key.length -> best = { key, text }
return `${WHY}. ${best?.text ?? FALLBACK}`
```

## DATA

`"Bash runs only the commands an allow rule holds. use Read to read files"` or `undefined`.

## Tests (first)

Defaults `cat x`, `grep -r y`, `git status`, each with the why sentence; `cat` alone and `cat;x` match; `catalog`, `cat-x`, `cat_x`, `cat2`, `Cat` get the fallback; `x; cat y` gets the fallback (first command only); a user hint overrides `cat` and adds `make`; a user key `__proto__` is matched as a plain key (build `userHints` with `Object.fromEntries`); longest key wins (`git` vs `git status`); unknown command → fallback; `undefined`, `""` and `"   "` → `undefined`.
