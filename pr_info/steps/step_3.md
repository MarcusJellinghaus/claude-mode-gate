# Step 3 — `resolveField`: the symlink walk

## LLM prompt

Read `pr_info/steps/summary.md` and this file. Implement step 3 only, test first in `tests/paths.test.ts` (or `tests/paths-resolve.test.ts` if `tests/paths.test.ts` nears 600 lines) with an injected fake `stat`. Run `npm run format`, then `npm run check`, and commit with `git_commit` (explicit `paths`): `feat(hooks): resolve guarded paths through symlinks`.

## WHERE

`plugin/hooks/paths.ts`, `tests/paths.test.ts`

## WHAT

```ts
/** The stat the walk calls; the wiring passes `p => $.fs.stat(p, { resolve: true })`. */
export type StatFn = (path: string) => Promise<{ realPath?: string | undefined }>;
/** Where a path lands, or why that cannot be told. */
export type Resolved = { realPath: string } | Unverifiable;
/** Resolves a path, walking up to the nearest existing ancestor for a path not there yet. */
export async function resolveField(path: string, stat: StatFn): Promise<Resolved>;
```

## HOW

Pure; `stat` injected. ENOENT is recognised only by the rejection message ending in ` failed: ENOENT` (the engine's documented form; no `code` field). The message is read as `e instanceof Error ? e.message : String(e)`. Never throws.

## ALGORITHM

```text
rest = []; cur = path
loop: try s = await stat(cur)
        return s.realPath === undefined ? unverifiable("no realPath") : rest.reduce(joinPath, s.realPath)
      catch e: if !message(e).endsWith(" failed: ENOENT") -> unverifiable("cannot look at it")
        parent = parentOf(cur)  // drop the last segment; undefined at a root (/, C:\, \\server\share)
        if parent undefined -> unverifiable("no existing folder above it"); rest.unshift(lastSegment(cur)); cur = parent
```

## DATA

`{ realPath: "C:\\Users\\x\\.claude\\plugins\\newdir\\hooks\\x.ts" }` or `{ unverifiable: "<reason>" }`.

## Tests (first)

- Existing path → its `realPath`.
- ENOENT walk: `C:\Users\x\proj\link\newdir\hooks\x.ts` where `link` resolves to `C:\Users\x\.claude\plugins` → `C:\Users\x\.claude\plugins\newdir\hooks\x.ts`.
- Unverifiable: an existing path without `realPath`; an `ENOTDIR` and an `EACCES` rejection; a walk reaching the root (every `stat` ENOENT); a message containing but not ending in ` failed: ENOENT`.
- A POSIX path walks with `/`.
