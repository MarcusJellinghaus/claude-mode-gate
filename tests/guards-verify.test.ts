import { describe, expect, it } from "vitest";
import {
  checkPaths,
  guardTargets,
  toastFor,
  type GuardContext,
  type PathHit,
} from "../plugin/hooks/guards";
import { joinPath, resolveField, type Resolved, type StatFn } from "../plugin/hooks/paths";
import type { Call, Decision, GuardResult } from "../plugin/hooks/policy";
import { CTX, edit, HOME, PROJECT, ws } from "./guards-fixtures";

const deny = (message: string): GuardResult => ({ kind: "deny", message });
const ask = (message: string): GuardResult => ({ kind: "ask", message });

const SETTINGS = deny(".claude/settings*.json is protected: Claude Code settings can run hooks");
const PLUGINS = deny("~/.claude/plugins/** is protected: installed plugins run as code");
const BASHRC = deny("~/.bashrc is protected: the shell runs it at start");
const CONFIG = deny("the mod's config file is protected: it holds the mod's rules");
const LOG = deny("the mod's log file is protected: it records the mod's decisions");
const PACKAGE = ask("package.json needs approval: npm runs its scripts");
const NO_HOME = "no home folder to check a path outside the project";
const CONFIG_FILE = `${HOME}\\.config\\mode-gate\\config.json`;

const cannot = (path: string, reason: string, kind: "ask" | "deny" = "ask"): PathHit => ({
  result: { kind, message: `cannot verify ${path}: ${reason}` },
  path,
});

interface Run {
  /** The resolved input of each path field; a path not listed resolves to nothing. */
  resolved?: Record<string, readonly Resolved[]>;
  ctx?: GuardContext;
  setUp?: boolean;
}

/** Runs a call through guardTargets and checkPaths with the given resolved paths. */
function run(call: Call, { resolved = {}, ctx = CTX, setUp = true }: Run = {}) {
  const targets = guardTargets(call);
  if (targets === undefined) throw new Error("not a covered call");
  const pathTargets = targets.paths.map((path) => ({
    path,
    resolved: Object.entries(resolved).find(([p]) => p === path)?.[1] ?? [],
  }));
  return checkPaths({ targets: pathTargets, asks: targets.asks, ctx, setUp });
}

const real = (realPath: string): Resolved[] => [{ realPath }];

/** A stat that knows the given folders and reports ENOENT, as the engine does, for the rest. */
function fakeStat(known: Record<string, string>): StatFn {
  return (p) => {
    const hit = Object.entries(known).find(([k]) => k === p);
    if (hit === undefined) return Promise.reject(new Error(`stat ${p} failed: ENOENT`));
    return Promise.resolve({ realPath: hit[1] });
  };
}

async function walked(path: string, known: Record<string, string>): Promise<string> {
  const r = await resolveField(path, fakeStat(known));
  if (!("realPath" in r)) throw new Error(`walk of ${path} failed`);
  return r.realPath;
}

describe("checkPaths: undecoded forms ask", () => {
  it.each([
    ["\\\\?\\C:\\Users\\x\\proj\\a.md", "an extended-length or device path"],
    ["//?/C:/Users/x/proj/a.md", "an extended-length or device path"],
    ["\\\\.\\C:\\Users\\x\\proj\\a.md", "an extended-length or device path"],
    ["//./C:/Users/x/proj/a.md", "an extended-length or device path"],
    ["a.txt:stream", "an alternate data stream"],
    ["config.json.", "a trailing dot or space"],
    ["a.txt ", "a trailing dot or space"],
    ["C:x", "a drive-relative path"],
    ["///x", "more than two leading separators"],
  ])("Edit of %j, resolved []", (path, reason) => {
    expect(run(edit(path))).toStrictEqual(cannot(path, reason));
  });

  it.each(["src/./a.md", "src/../a.md", "./a.md"])("%s is not a trailing-dot form", (path) => {
    expect(run(edit(path))).toBeUndefined();
  });

  it("asks for an 8.3 name without a resolved realPath", () => {
    const path = "CLAUDE~1/a.md";
    expect(run(edit(path))).toStrictEqual(cannot(path, "a short 8.3 name it cannot resolve"));
  });

  it("does not ask for an 8.3 name with a resolved realPath", () => {
    const path = "CLAUDE~1/a.md";
    const resolved = { [path]: real(`${PROJECT}\\docs\\a.md`) };
    expect(run(edit(path), { resolved })).toBeUndefined();
  });

  it("lets a deny on the other move_file field win", () => {
    const call = ws("move_file", {
      source_path: "a.txt:s",
      destination_path: ".claude/settings.json",
    });
    expect(run(call)).toStrictEqual({ result: SETTINGS, path: ".claude/settings.json" });
  });

  it("lets a deny on the resolved path win", () => {
    const path = "x.txt.";
    const resolved = { [path]: real(`${HOME}\\.bashrc`) };
    expect(run(edit(path), { resolved })).toStrictEqual({ result: BASHRC, path });
  });
});

describe("checkPaths: resolved paths", () => {
  it("denies a harmless spelling with a protected realPath", () => {
    const resolved = { "docs/a.md": real(`${HOME}\\.claude\\settings.json`) };
    expect(run(edit("docs/a.md"), { resolved })).toStrictEqual({
      result: SETTINGS,
      path: "docs/a.md",
    });
  });

  it("denies a protected spelling with a harmless realPath", () => {
    const path = ".claude/settings.json";
    const resolved = { [path]: real(`${PROJECT}\\docs\\a.md`) };
    expect(run(edit(path), { resolved })).toStrictEqual({ result: SETTINGS, path });
  });

  it.each([
    ["package.json", `${HOME}\\.bashrc`],
    ["~/.bashrc", `${PROJECT}\\package.json`],
  ])("lets a deny beat an ask across spelling %s and realPath %s", (path, realPath) => {
    expect(run(edit(path), { resolved: { [path]: real(realPath) } })).toStrictEqual({
      result: BASHRC,
      path,
    });
  });

  it("denies a new file under a link into ~/.claude/plugins", async () => {
    const path = "link/newdir/hooks/x.ts";
    const realPath = await walked(joinPath(PROJECT, path), {
      [`${PROJECT}\\link`]: `${HOME}\\.claude\\plugins`,
    });
    expect(realPath).toBe(`${HOME}\\.claude\\plugins\\newdir\\hooks\\x.ts`);
    expect(run(edit(path), { resolved: { [path]: real(realPath) } })).toStrictEqual({
      result: PLUGINS,
      path,
    });
  });

  it("matches a symlinked config folder through its walked realPath, file missing", async () => {
    const realConfig = await walked(CONFIG_FILE, {
      [`${HOME}\\.config\\mode-gate`]: "D:\\sync\\mode-gate",
    });
    const ctx = { ...CTX, configFiles: [CONFIG_FILE, realConfig] };
    const path = "D:\\sync\\mode-gate\\config.json";
    expect(run(edit(path), { ctx })).toStrictEqual({ result: CONFIG, path });
  });

  it("matches a symlinked log folder through its walked realPath, file missing", async () => {
    const logFile = `${PROJECT}\\logs\\mode-gate.log.jsonl`;
    const realLog = await walked(logFile, { [`${PROJECT}\\logs`]: "E:\\logs" });
    const ctx = { ...CTX, logFiles: [logFile, realLog] };
    const path = "E:\\logs\\mode-gate.log.jsonl";
    expect(run(edit(path), { ctx })).toStrictEqual({ result: LOG, path });
  });

  it("asks when the resolved entry is unverifiable", () => {
    const resolved = { "docs/a.md": [{ unverifiable: "cannot look at it" }] };
    expect(run(edit("docs/a.md"), { resolved })).toStrictEqual(
      cannot("docs/a.md", "cannot look at it"),
    );
  });
});

describe("checkPaths: field asks", () => {
  const fieldAsk = (tool: string, field: string): PathHit => ({
    path: field,
    result: ask(`${tool} has no string ${field}: cannot check its path`),
  });

  it("does not let a field ask hide a deny on the other field", () => {
    const call = ws("move_file", { source_path: 5, destination_path: ".claude/settings.json" });
    expect(run(call)).toStrictEqual({ result: SETTINGS, path: ".claude/settings.json" });
  });

  it.each([true, false])("returns the ordinary field ask, set up %s", (setUp) => {
    const call: Call = { toolName: "mcp__other__edit_file", input: {} };
    expect(run(call, { setUp })).toStrictEqual(fieldAsk("mcp__other__edit_file", "file_path"));
  });

  it("returns the field ask next to a harmless string field", () => {
    const call = ws("move_file", { source_path: null, destination_path: "a.md" });
    expect(run(call)).toStrictEqual(fieldAsk("mcp__mcp-workspace__move_file", "source_path"));
  });
});

describe("checkPaths: not set up", () => {
  const trailing = `${CONFIG_FILE}.`;
  const reason = "a trailing dot or space";

  it("denies a cannot-verify path while not set up", () => {
    expect(run(edit(trailing), { setUp: false })).toStrictEqual(cannot(trailing, reason, "deny"));
  });

  it("asks for the same path when set up", () => {
    expect(run(edit(trailing))).toStrictEqual(cannot(trailing, reason));
  });

  it("never converts an ordinary ask", () => {
    expect(run(edit("package.json"), { setUp: false })).toStrictEqual({
      result: PACKAGE,
      path: "package.json",
    });
  });

  it.each([
    [true, "ask"],
    [false, "deny"],
  ] as const)("ranks cannot verify above an ask on move_file, set up %s", (setUp, kind) => {
    const call = ws("move_file", { source_path: "package.json", destination_path: trailing });
    expect(run(call, { setUp })).toStrictEqual(cannot(trailing, reason, kind));
  });
});

describe.each([[[]], [[""]], [["   "]], [["relative/home"]]])(
  "checkPaths: missing home %j",
  (homeDirs: string[]) => {
    const ctx: GuardContext = { ...CTX, homeDirs };

    it.each(["/home/u/.bashrc", "../x"])("asks for %s outside the project", (path) => {
      expect(run(edit(path), { ctx })).toStrictEqual(cannot(path, NO_HOME));
    });

    it("still denies and asks inside the project", () => {
      expect(run(edit(".claude/settings.json"), { ctx })?.result).toStrictEqual(SETTINGS);
      expect(run(edit("package.json"), { ctx })?.result).toStrictEqual(PACKAGE);
    });

    it("denies the config file and a log file outside the project", () => {
      const logCtx = { ...ctx, logFiles: ["D:\\mg\\mode-gate.log.jsonl"] };
      expect(run(edit(CONFIG_FILE), { ctx })?.result).toStrictEqual(CONFIG);
      expect(run(edit("D:\\mg\\mode-gate.log.jsonl"), { ctx: logCtx })?.result).toStrictEqual(LOG);
    });

    it("asks for a ~ path", () => {
      expect(run(edit("~/x"), { ctx })).toStrictEqual(cannot("~/x", "~ without a home folder"));
    });

    it("asks for an absolute path under a second project folder outside the root", () => {
      const two = { ...ctx, projectDirs: [PROJECT, "D:\\work"] };
      const path = "D:\\work\\a.md";
      expect(run(edit(path), { ctx: two })).toStrictEqual(cannot(path, NO_HOME));
    });

    it("asks for any path without a project folder", () => {
      const none = { ...ctx, projectDirs: [] };
      expect(run(edit("a.md"), { ctx: none })).toStrictEqual(cannot("a.md", NO_HOME));
    });

    it("gives no result for a relative path joined to a second project folder", () => {
      const two = { ...ctx, projectDirs: [PROJECT, "D:\\work"] };
      expect(run(edit("src/a.ts"), { ctx: two })).toBeUndefined();
    });

    it("asks for a project path that resolves outside the project", () => {
      const resolved = { link: real("/home/u/.bashrc") };
      expect(run(edit("link"), { ctx, resolved })).toStrictEqual(cannot("link", NO_HOME));
    });

    it("gives no result for a project path that resolves inside the project", () => {
      const resolved = { link: real(`${PROJECT}\\src\\a.ts`) };
      expect(run(edit("link"), { ctx, resolved })).toBeUndefined();
    });

    describe("with a root that lands elsewhere", () => {
      const linked: GuardContext = {
        ...ctx,
        projectDirs: ["/tmp/proj"],
        rootRealPath: "/private/tmp/proj",
      };

      it("gives no result for a project path under the root's realPath", () => {
        const resolved = { "src/a.ts": real("/private/tmp/proj/src/a.ts") };
        expect(run(edit("src/a.ts"), { ctx: linked, resolved })).toBeUndefined();
      });

      it("asks for a project path that resolves outside both forms of the root", () => {
        const resolved = { link: real("/home/u/.bashrc") };
        expect(run(edit("link"), { ctx: linked, resolved })).toStrictEqual(cannot("link", NO_HOME));
      });
    });
  },
);

describe("toastFor", () => {
  const guardDeny: Decision = { verdict: "deny", source: "guard" };
  const denyHit: PathHit = { result: SETTINGS, path: ".claude/settings.json" };
  const askHit: PathHit = { result: PACKAGE, path: "package.json" };

  it("names the tool, the path and the message for a path-guard deny", () => {
    expect(toastFor(denyHit, [SETTINGS], guardDeny, "Edit")).toBe(
      `mode-gate denied Edit on .claude/settings.json: ${SETTINGS.message}`,
    );
  });

  it("toasts an ask hit that the decision turned into a deny", () => {
    expect(toastFor(askHit, [PACKAGE], guardDeny, "Write")).toBe(
      `mode-gate denied Write on package.json: ${PACKAGE.message}`,
    );
  });

  it("stays quiet for an ask hit when another guard denies", () => {
    expect(toastFor(askHit, [PACKAGE, deny("other guard")], guardDeny, "Edit")).toBeUndefined();
  });

  it.each<[string, PathHit | undefined, Decision]>([
    ["a rule deny", denyHit, { verdict: "deny", source: "rule" }],
    ["no hit", undefined, guardDeny],
    ["a guard ask", askHit, { verdict: "ask", source: "guard" }],
  ])("stays quiet for %s", (_name, hit, d) => {
    expect(toastFor(hit, hit === undefined ? [] : [hit.result], d, "Edit")).toBeUndefined();
  });
});
