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
