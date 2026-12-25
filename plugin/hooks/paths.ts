/** File name of a project's proposal file, shared by the loader and the path guard. */
export const PROJECT_FILE_NAME = ".mode-gate.json";

// POSIX root, drive letter with a separator, UNC share.
const ABSOLUTE_PATHS = [/^\//, /^[A-Za-z]:[\\/]/, /^\\\\/];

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

const unverifiable = (reason: string): Unverifiable => ({ unverifiable: reason });

/** True for a POSIX root, a drive letter with a separator or a UNC share, on any platform. */
export function isAbsolutePath(p: string): boolean {
  return ABSOLUTE_PATHS.some((pattern) => pattern.test(p));
}

/** True for a drive with a separator, a UNC share or a leading separator: the normaliser's notion of rooted. */
export function isRooted(p: string): boolean {
  return /^[\\/]/.test(p) || /^[a-z]:[\\/]/i.test(p);
}

/** Pure string join in the base's style; ".." is kept, so callers see the path as written. */
export function joinPath(base: string, child: string): string {
  if (base.endsWith("\\") || base.endsWith("/")) return base + child;
  const sep = base.includes("\\") ? "\\" : "/";
  return `${base}${sep}${child}`;
}

/** The absolute spellings a tool path may mean: `~` under the home folder, a relative path under every project folder. */
export function candidatesOf(
  path: string,
  projectDirs: readonly string[],
  homeDir: string | undefined,
): string[] | Unverifiable {
  if (path === "~" || /^~[\\/]/.test(path)) {
    if (homeDir === undefined || homeDir === "") return unverifiable("~ without a home folder");
    return [path === "~" ? homeDir : joinPath(homeDir, path.slice(2))];
  }
  if (path.startsWith("~")) return unverifiable("a ~name path");
  // A drive-relative "C:x" stays as is, so the normaliser can name it.
  if (isRooted(path) || /^[a-z]:/i.test(path)) return [path];
  return projectDirs.map((dir) => joinPath(dir, path));
}

// Spellings Windows reads differently from their segments; matched on the folded string.
const UNDECODED: readonly (readonly [RegExp, string])[] = [
  [/^[\\/]{2}[?.](?:[\\/]|$)/, "an extended-length or device path"],
  [/^[\\/]{3}/, "more than two leading separators"],
  [/^[a-z]:(?![\\/])/, "a drive-relative path"],
];

interface Rooted {
  root: string;
  rest: string;
}

function splitRoot(s: string, drive: string | undefined): Rooted | Unverifiable {
  // Git Bash spells C:\x as /c/x.
  const p = s.replace(/^\/([a-z])(?=\/|$)/, "$1:");
  if (/^[a-z]:/.test(p)) return { root: p.slice(0, 2), rest: p.slice(2) };
  if (/^[\\/]{2}/.test(p)) {
    const unc = /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.exec(p);
    if (unc === null) return unverifiable("a UNC path without a share");
    return { root: unc[0].replaceAll("/", "\\"), rest: p.slice(unc[0].length) };
  }
  if (/^[\\/]/.test(p)) return { root: drive ?? "", rest: p };
  return unverifiable("a relative path");
}

function foldSegments(root: string, rest: string): NormalPath | Unverifiable {
  const segments: string[] = [];
  let shortName = false;
  for (const seg of rest.split(/[\\/]/)) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      segments.pop();
      continue;
    }
    if (seg.includes(":")) return unverifiable("an alternate data stream");
    if (/[. ]$/.test(seg)) return unverifiable("a trailing dot or space");
    shortName ||= /~\d/.test(seg);
    segments.push(seg);
  }
  return { root, segments, shortName };
}

/** Folds a rooted spelling into compare form, or says why it cannot. `drive` roots a drive-less path. */
export function normalisePath(path: string, drive: string | undefined): NormalPath | Unverifiable {
  const s = path.normalize("NFC").toLowerCase();
  const undecoded = UNDECODED.find(([pattern]) => pattern.test(s));
  if (undecoded !== undefined) return unverifiable(undecoded[1]);
  const rooted = splitRoot(s, drive);
  return "unverifiable" in rooted ? rooted : foldSegments(rooted.root, rooted.rest);
}

/** Whether a fold succeeded, so callers can drop the spellings the guard cannot read. */
export const isNormal = (p: NormalPath | Unverifiable): p is NormalPath => !("unverifiable" in p);

/** Whether segments begin with a prefix, segment by segment, so `logs-old` never matches `logs`. */
export const startsWith = (segments: readonly string[], prefix: readonly string[]): boolean =>
  prefix.length <= segments.length && prefix.every((seg, i) => segments.at(i) === seg);

const isInside = (form: NormalPath, dir: NormalPath): boolean =>
  form.root === dir.root && startsWith(form.segments, dir.segments);

/** Whether a path is a folder or lies under it, both in compare form; false when either cannot be read. */
export function isUnder(path: string, dir: string, drive: string | undefined): boolean {
  const dirForm = normalisePath(dir, drive);
  const form = normalisePath(path, drive);
  return isNormal(dirForm) && isNormal(form) && isInside(form, dirForm);
}

/** The drive a drive-less path takes: the one of the project folder, so `\x` stays on that drive. */
export function driveOf(projectDir: string | undefined): string | undefined {
  if (projectDir === undefined) return undefined;
  const p = normalisePath(projectDir, undefined);
  return isNormal(p) && /^[a-z]:$/.test(p.root) ? p.root : undefined;
}

/** The stat the walk calls; the wiring passes `p => $.fs.stat(p, { resolve: true })`. */
export type StatFn = (path: string) => Promise<{ realPath?: string | undefined }>;

/** Where a path lands, or why that cannot be told. */
export type Resolved = { realPath: string } | Unverifiable;

// A drive (with or without a separator), a UNC share, or a leading separator.
const WALK_ROOT = /^(?:[a-z]:[\\/]?|[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/]?|[\\/])/i;

interface Split {
  parent: string;
  last: string;
}

// Drops the last segment; undefined at a root, where the walk ends.
function splitLast(p: string): Split | undefined {
  const rootLength = WALK_ROOT.exec(p)?.[0].length ?? 0;
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (p.length <= rootLength || i < 0) return undefined;
  if (i < rootLength) return { parent: p.slice(0, rootLength), last: p.slice(rootLength) };
  return { parent: p.slice(0, i), last: p.slice(i + 1) };
}

// The engine rejects a missing path with a message ending in this; there is no `code` field.
const isEnoent = (e: unknown): boolean =>
  (e instanceof Error ? e.message : String(e)).endsWith(" failed: ENOENT");

/** Resolves a path, walking up to the nearest existing ancestor for a path not there yet. */
export async function resolveField(path: string, stat: StatFn): Promise<Resolved> {
  const rest: string[] = [];
  let cur = path;
  for (;;) {
    try {
      const { realPath } = await stat(cur);
      if (realPath === undefined) return unverifiable("no realPath");
      return { realPath: rest.reduce((base, seg) => joinPath(base, seg), realPath) };
    } catch (e) {
      if (!isEnoent(e)) return unverifiable("cannot look at it");
    }
    const split = splitLast(cur);
    if (split === undefined) return unverifiable("no existing folder above it");
    if (split.last !== "") rest.unshift(split.last);
    cur = split.parent;
  }
}
