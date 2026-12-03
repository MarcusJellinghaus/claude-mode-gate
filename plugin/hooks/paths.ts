// POSIX root, drive letter with a separator, UNC share.
const ABSOLUTE_PATHS = [/^\//, /^[A-Za-z]:[\\/]/, /^\\\\/];

/** True for a POSIX root, a drive letter with a separator or a UNC share, on any platform. */
export function isAbsolutePath(p: string): boolean {
  return ABSOLUTE_PATHS.some((pattern) => pattern.test(p));
}

/** Pure string join in the base's style; ".." is kept, so callers see the path as written. */
export function joinPath(base: string, child: string): string {
  if (base.endsWith("\\") || base.endsWith("/")) return base + child;
  const sep = base.includes("\\") ? "\\" : "/";
  return `${base}${sep}${child}`;
}
