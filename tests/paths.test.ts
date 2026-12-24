import { describe, expect, it } from "vitest";
import {
  candidatesOf,
  driveOf,
  isAbsolutePath,
  isRooted,
  isUnder,
  joinPath,
  normalisePath,
  resolveField,
  type StatFn,
} from "../plugin/hooks/paths";

describe("isAbsolutePath", () => {
  it.each(["/home/u", "C:\\x", "c:/x", "\\\\srv\\share"])("%s is absolute", (p) => {
    expect(isAbsolutePath(p)).toBe(true);
  });

  it.each(["logs", "./logs", "..\\x", "C:logs", "\\logs", "~/x", ""])("%s is not absolute", (p) => {
    expect(isAbsolutePath(p)).toBe(false);
  });
});

describe("joinPath", () => {
  it.each([
    ["C:\\", "logs", "C:\\logs"],
    ["C:\\repo", "logs", "C:\\repo\\logs"],
    ["/repo/", "logs", "/repo/logs"],
    ["/repo", "logs", "/repo/logs"],
    ["/repo", "../x", "/repo/../x"],
  ])("%s + %s gives %s", (base, child, expected) => {
    expect(joinPath(base, child)).toBe(expected);
  });
});

describe("isRooted differs from isAbsolutePath only on a leading separator", () => {
  it.each([
    ["\\logs", true, false],
    ["/home/u", true, true],
    ["C:\\x", true, true],
    ["c:/x", true, true],
    ["\\\\srv\\share", true, true],
    ["logs", false, false],
    ["C:logs", false, false],
    ["~/x", false, false],
    ["", false, false],
  ])("%s: rooted %s, absolute %s", (p, rooted, absolute) => {
    expect(isRooted(p)).toBe(rooted);
    expect(isAbsolutePath(p)).toBe(absolute);
  });
});

describe("candidatesOf", () => {
  const projects = ["C:\\repo", "/mnt/other"];
  const home = "C:\\Users\\x";

  it.each([
    ["~", ["C:\\Users\\x"]],
    ["~/x", ["C:\\Users\\x\\x"]],
    ["~\\x", ["C:\\Users\\x\\x"]],
    ["src/~/x", ["C:\\repo\\src/~/x", "/mnt/other/src/~/x"]],
    ["logs", ["C:\\repo\\logs", "/mnt/other/logs"]],
    ["..\\x", ["C:\\repo\\..\\x", "/mnt/other/..\\x"]],
    ["C:x", ["C:x"]],
    ["C:\\abs", ["C:\\abs"]],
    ["/abs", ["/abs"]],
    ["\\abs", ["\\abs"]],
    ["\\\\srv\\share\\x", ["\\\\srv\\share\\x"]],
  ])("%s gives %j", (p, expected) => {
    expect(candidatesOf(p, projects, home)).toEqual(expected);
  });

  it.each(["~", "~/x", "~\\x"])("%s without a home folder is unverifiable", (p) => {
    expect(candidatesOf(p, projects, undefined)).toEqual({
      unverifiable: "~ without a home folder",
    });
    expect(candidatesOf(p, projects, "")).toEqual({ unverifiable: "~ without a home folder" });
  });

  it("~bob/x is unverifiable, with or without a home folder", () => {
    expect(candidatesOf("~bob/x", projects, home)).toEqual({ unverifiable: "a ~name path" });
    expect(candidatesOf("~bob/x", projects, undefined)).toEqual({ unverifiable: "a ~name path" });
  });

  it("a relative path with no project folder has no candidates", () => {
    expect(candidatesOf("logs", [], home)).toEqual([]);
  });
});

describe("JavaScript behaviour normalisePath relies on", () => {
  it.each([
    ["e\u0301", "\u00e9"],
    ["\u00e9", "\u00e9"],
    ["E\u0301", "\u00c9"],
  ])("NFC turns %j into %j", (input, expected) => {
    expect(input.normalize("NFC")).toBe(expected);
  });

  it.each([
    ["\u00c9", "\u00e9"],
    ["SETTINGS.JSON", "settings.json"],
    ["C:", "c:"],
  ])("toLowerCase turns %j into %j", (input, expected) => {
    expect(input.toLowerCase()).toBe(expected);
  });
});

describe("normalisePath", () => {
  const settings = {
    root: "c:",
    segments: ["users", "x", ".claude", "settings.json"],
    shortName: false,
  };

  it.each([
    ["C:\\Users\\X\\.Claude\\Settings.JSON", undefined, settings],
    ["C:/Users/X/.Claude/Settings.JSON", undefined, settings],
    ["c:\\users/x\\.CLAUDE/Settings.JSON", undefined, settings],
    ["C:\\\\Users\\\\x\\\\.claude\\settings.json\\", undefined, settings],
    ["/c/Users/x/.claude/settings.json", undefined, settings],
    ["C:\\Users\\x\\.\\.claude\\tmp\\..\\settings.json", undefined, settings],
    ["C:\\..\\..\\Users\\x\\.claude\\settings.json", undefined, settings],
    ["\\Users\\x\\.claude\\settings.json", "c:", settings],
    ["/c", undefined, { root: "c:", segments: [], shortName: false }],
    ["/home/u", undefined, { root: "", segments: ["home", "u"], shortName: false }],
    ["\\Users\\x", undefined, { root: "", segments: ["users", "x"], shortName: false }],
    [
      "\\\\Server\\Share\\x",
      undefined,
      { root: "\\\\server\\share", segments: ["x"], shortName: false },
    ],
    [
      "//server/share/x",
      undefined,
      { root: "\\\\server\\share", segments: ["x"], shortName: false },
    ],
    [
      "\\\\server\\share\\..\\..\\x",
      undefined,
      { root: "\\\\server\\share", segments: ["x"], shortName: false },
    ],
    ["C:\\caf\u00e9", undefined, { root: "c:", segments: ["caf\u00e9"], shortName: false }],
    ["C:\\caf\u0065\u0301", undefined, { root: "c:", segments: ["caf\u00e9"], shortName: false }],
    ["C:\\CAF\u0045\u0301", undefined, { root: "c:", segments: ["caf\u00e9"], shortName: false }],
    [
      "C:\\Users\\x\\CLAUDE~1\\s.json",
      undefined,
      { root: "c:", segments: ["users", "x", "claude~1", "s.json"], shortName: true },
    ],
    [
      "C:\\Users\\x\\a~b",
      undefined,
      { root: "c:", segments: ["users", "x", "a~b"], shortName: false },
    ],
  ])("%s (drive %s) folds", (p, drive, expected) => {
    expect(normalisePath(p, drive)).toEqual(expected);
  });

  it("matches a precomposed and a decomposed spelling", () => {
    expect(normalisePath("C:\\caf\u00e9", undefined)).toEqual(
      normalisePath("C:\\cafe\u0301", undefined),
    );
  });

  it.each([
    ["\\\\?\\C:\\x", "an extended-length or device path"],
    ["//?/C:/x", "an extended-length or device path"],
    ["\\\\.\\C:\\x", "an extended-length or device path"],
    ["//./pipe/x", "an extended-length or device path"],
    ["\\\\?", "an extended-length or device path"],
    ["///x", "more than two leading separators"],
    ["\\\\\\x", "more than two leading separators"],
    ["C:x", "a drive-relative path"],
    ["c:", "a drive-relative path"],
    ["\\\\server", "a UNC path without a share"],
    ["\\\\server\\", "a UNC path without a share"],
    ["x\\y", "a relative path"],
    ["", "a relative path"],
    ["C:\\a:b", "an alternate data stream"],
    ["C:\\x\\a:b\\y", "an alternate data stream"],
    ["C:\\x.", "a trailing dot or space"],
    ["C:\\x \\y", "a trailing dot or space"],
    ["C:\\x...", "a trailing dot or space"],
  ])("%s is unverifiable: %s", (p, reason) => {
    expect(normalisePath(p, "c:")).toEqual({ unverifiable: reason });
  });
});

describe("isUnder", () => {
  const dir = "C:\\repo\\logs";

  it.each([
    ["the folder itself", "C:\\repo\\logs", true],
    ["a child", "C:\\repo\\logs\\a.jsonl", true],
    ["a grandchild", "C:\\repo\\logs\\x\\a.jsonl", true],
    ["the parent", "C:\\repo", false],
    ["a sibling with the same prefix", "C:\\repo\\logs-old\\a.jsonl", false],
    ["a .. that escapes", "C:\\repo\\logs\\..\\a.jsonl", false],
    ["a .. that stays inside", "C:\\repo\\logs\\x\\..\\a.jsonl", true],
    ["another letter case", "c:/REPO/Logs/A.jsonl", true],
    ["another drive", "D:\\repo\\logs\\a.jsonl", false],
    ["a drive-less path on the dir's drive", "\\repo\\logs\\a.jsonl", true],
    ["an unreadable spelling", "C:\\repo\\logs\\a:b", false],
    ["a relative path", "logs\\a.jsonl", false],
  ])("%s: %s gives %s", (_name, path, expected) => {
    expect(isUnder(path, dir, "c:")).toBe(expected);
  });

  it("is false when the folder cannot be read", () => {
    expect(isUnder("C:\\repo\\logs\\a", "repo\\logs", "c:")).toBe(false);
  });

  it("reads POSIX paths", () => {
    expect(isUnder("/home/u/x", "/home/u", undefined)).toBe(true);
    expect(isUnder("/home/u2/x", "/home/u", undefined)).toBe(false);
  });
});

describe("driveOf", () => {
  it.each<[string | undefined, string | undefined]>([
    ["C:\\repo", "c:"],
    ["d:/x", "d:"],
    ["/c/Users/x", "c:"],
    ["/home/u", undefined],
    ["\\\\srv\\share\\x", undefined],
    ["repo", undefined],
    [undefined, undefined],
  ])("%s gives %s", (dir, expected) => {
    expect(driveOf(dir)).toBe(expected);
  });
});

describe("resolveField", () => {
  const enoent = (p: string) => new Error(`stat ${p} failed: ENOENT`);

  // A fake stat over a table of existing paths; every other path is ENOENT.
  const statOver =
    (existing: Record<string, string | undefined>): StatFn =>
    (p) => {
      const table = new Map(Object.entries(existing));
      return table.has(p) ? Promise.resolve({ realPath: table.get(p) }) : Promise.reject(enoent(p));
    };

  it("an existing path resolves to its realPath", async () => {
    const stat = statOver({ "C:\\repo\\link": "D:\\target" });
    expect(await resolveField("C:\\repo\\link", stat)).toEqual({ realPath: "D:\\target" });
  });

  it("a missing path walks up to the nearest existing folder", async () => {
    const stat = statOver({ "C:\\Users\\x\\proj\\link": "C:\\Users\\x\\.claude\\plugins" });
    expect(await resolveField("C:\\Users\\x\\proj\\link\\newdir\\hooks\\x.ts", stat)).toEqual({
      realPath: "C:\\Users\\x\\.claude\\plugins\\newdir\\hooks\\x.ts",
    });
  });

  it("a POSIX path walks with /", async () => {
    const stat = statOver({ "/home/u/link": "/etc/target" });
    expect(await resolveField("/home/u/link/new/x.ts", stat)).toEqual({
      realPath: "/etc/target/new/x.ts",
    });
  });

  it("a trailing separator adds no empty segment", async () => {
    const stat = statOver({ "C:\\repo": "C:\\real" });
    expect(await resolveField("C:\\repo\\new\\", stat)).toEqual({ realPath: "C:\\real\\new" });
  });

  it("a walk may stop at the root", async () => {
    const stat = statOver({ "C:\\": "C:\\" });
    expect(await resolveField("C:\\new\\x.ts", stat)).toEqual({ realPath: "C:\\new\\x.ts" });
  });

  it("an existing path without realPath is unverifiable", async () => {
    const stat = statOver({ "C:\\repo\\x": undefined });
    expect(await resolveField("C:\\repo\\x", stat)).toEqual({ unverifiable: "no realPath" });
  });

  it.each([
    ["ENOTDIR", new Error("stat C:\\f\\x failed: ENOTDIR")],
    ["EACCES", new Error("stat C:\\f\\x failed: EACCES")],
    ["ENOENT not at the end", new Error("stat C:\\f\\x failed: ENOENT (retry)")],
    ["a non-Error rejection", "boom"],
  ])("%s is unverifiable", async (_name, error) => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- one row rejects with a string on purpose
    const stat: StatFn = () => Promise.reject(error);
    expect(await resolveField("C:\\f\\x", stat)).toEqual({ unverifiable: "cannot look at it" });
  });

  it("a stat that throws at once is unverifiable", async () => {
    const stat: StatFn = () => {
      throw new Error("sync");
    };
    expect(await resolveField("C:\\f\\x", stat)).toEqual({ unverifiable: "cannot look at it" });
  });

  it.each([
    ["C:\\a\\b", ["C:\\a\\b", "C:\\a", "C:\\"]],
    ["c:/a", ["c:/a", "c:/"]],
    ["/a/b", ["/a/b", "/a", "/"]],
    ["\\\\srv\\share\\a", ["\\\\srv\\share\\a", "\\\\srv\\share\\"]],
    ["\\\\srv\\share", ["\\\\srv\\share"]],
    ["C:x", ["C:x"]],
  ])("a walk from %s that finds nothing stops at the root", async (p, visited) => {
    const seen: string[] = [];
    const stat: StatFn = (q) => {
      seen.push(q);
      return Promise.reject(enoent(q));
    };
    expect(await resolveField(p, stat)).toEqual({
      unverifiable: "no existing folder above it",
    });
    expect(seen).toEqual(visited);
  });
});
