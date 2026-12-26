import type {
  CommandRunInput,
  CommandSpec,
  EventOf,
  On,
  ResultOf,
  SessionEndInput,
  SessionMachine,
  SessionRepo,
  SessionStartInput,
  Settings,
  SettingsSource,
} from "claude-code";
import { mock } from "claude-code/testing";
import type { GateState } from "../hooks/commands";
import { FLOOR } from "../hooks/engine-version";

// Answers the `$` calls the kit leaves to the test, beneath the plugin. Not a *.test.ts, so the kit does not run it.

export const HOME = "/home/u";
const ROOT = "/repo";
export const USER_CONFIG = `${HOME}/.config/mode-gate/config.json`;

// On Windows the engine hands hooks `/home/u/x` as `C:\home\u\x`; tests name files the POSIX way.
const posix = (path: string): string => path.replace(/^[A-Za-z]:/, "").replaceAll("\\", "/");

export interface HarnessOptions {
  env?: Readonly<Record<string, string>>;
  files?: Readonly<Record<string, string>>;
  // Overrides fs.read per call (POSIX `path`, `call` from 0): hold it, reject it, or vary the content.
  // A file fs.write stored is read back without it. Without it, a path `files` lacks is refused.
  read?: (path: string, call: number) => Promise<string>;
  // Gates each fs.write (POSIX `path`, `call` from 0): true answers { deny }, so the mod's $.fs.write rejects; false stores it.
  // A Promise holds the write until it resolves, then gates it the same way.
  write?: (path: string, text: string, call: number) => boolean | Promise<boolean>;
  // true answers every fs.list with { deny }, so the mod's $.fs.list rejects.
  refuseList?: boolean;
  // The answer to $.session.id(); default "s1". null leaves it unanswered, so the call rejects.
  // A function is asked at each call, so a test can change the id, say after /clear.
  sessionId?: string | null | (() => string);
  // The promptId of $.session.info(); default "p1", asked at each call when a function.
  promptId?: string | (() => string);
  // The engine's permission mode, as $.state.get({ plugin: "engine", key: "mode" }) reads it; default unanswered.
  permissionMode?: string;
  // Where mock.clock starts, in ms; default 0. false leaves clock.now unanswered, so it rejects.
  clock?: number | false;
  // null leaves settings.read unanswered, so every read rejects.
  settings?: Readonly<Partial<Record<SettingsSource, Settings>>> | null;
  // Sources whose settings.read is answered with { deny }, so the mod's read rejects.
  rejectSettings?: readonly SettingsSource[];
  // null leaves session.root unanswered, so the kit's bottom hook throws.
  root?: string | null;
  // false leaves command.register unanswered, so the registration rejects.
  register?: boolean;
  // Forced miss: the first write of `gate` lets this value land through `next`, then misses ours.
  competing?: GateState;
  // Merged into the first write of `gate` only, so a reset cannot bring it back.
  seed?: Partial<GateState>;
  // Answers a `gate` write this predicate matches with { deny }, so the mod's $.state.set rejects.
  stateDeny?: (value: GateState) => boolean;
  // The answer to $.session.version(); "unanswered" leaves it to the kit, so the call rejects.
  version?: { version: string; base?: string } | "unanswered";
  // Answers $.session.version() with this value instead of `version`, as another plugin could.
  versionAnswer?: null | number | string;
  // Claude Code's own verdict beneath the mod; default allow.
  check?: (e: EventOf["tool.check"]) => ResultOf["tool.check"];
  // The tool's run, behind the permission check; its log line shows the call got through.
  run?: (e: EventOf["tool.run"]) => ResultOf["tool.run"];
  // Claude Code's answer to a spawn beneath the mod; default { model: "m", agentId: `agent-${e.tool_use_id}` }.
  spawn?: (e: EventOf["agent.spawn"]) => ResultOf["agent.spawn"];
  // Answers $.fs.stat per POSIX path; default: the path exists and resolves to itself, spelled POSIX.
  // A throwing test hook is skipped by the kit, so a missing path is a `{ deny }`.
  stat?: (path: string) => { realPath?: string } | { deny: string };
  // The answer to $.session.cwd(); default ROOT.
  cwd?: string;
  // "deny" makes the ui.toast hook beneath answer { deny }.
  toast?: "record" | "deny";
  // The answer to $.session.machine(); null leaves it unanswered, so the call rejects.
  machine?: SessionMachine | null;
  // The answer to $.session.repo(); default a repo at ROOT without a remote.
  repo?: SessionRepo | null;
  // The text of the mod's own .claude-plugin/plugin.json under $.plugin.root.
  pluginJson?: string;
}

const MACHINE: SessionMachine = {
  sysname: "Linux",
  release: "6.8.0",
  machine: "x86_64",
  packageManagers: [],
  runtimes: [],
};
export const MOD_VERSION = "9.9.9";
const PLUGIN_JSON = "/.claude-plugin/plugin.json";

// No bottom tool.call: in the kit, $.tool.call never reaches the test's own tool.call hook.
const allowAll = (): ResultOf["tool.check"] => ({ decision: "allow" });
const ran = (): ResultOf["tool.run"] => ({ result: "bottom: ran" });
const started = (e: EventOf["agent.spawn"]): ResultOf["agent.spawn"] => ({
  model: "m",
  agentId: `agent-${e.tool_use_id}`,
});

export interface Harness {
  envNames: string[];
  commands: CommandSpec[];
  // Every value of `gate` handed to the kit's store, in order.
  writes: GateState[];
  // The calls answered, in order: `fs.read <path>`, `settings.read <source>`, `state.set gate`, ...
  log: string[];
  gate: () => GateState | undefined;
  // A file's current text, POSIX path: what the config seed or the last fs.write left.
  file: (path: string) => string | undefined;
  // Every $.ui.log text, in order.
  uiLogs: string[];
  // Resolves with the n-th $.ui.log text (from 0) once it is recorded; $.ui.log returns no promise to await.
  loggedAt: (n: number) => Promise<string>;
  // Every $.ui.toast text, in order.
  toasts: string[];
  // Resolves with the n-th $.ui.toast text (from 0) once it is recorded.
  toastedAt: (n: number) => Promise<string>;
  // Lets the log queue run: the kit clock's settle(). Without a clock it rejects: run /gate-status instead.
  drained: () => Promise<void>;
}

export function harness(on: On, options: HarnessOptions = {}): Harness {
  const env = new Map(Object.entries(options.env ?? { HOME }));
  const files = new Map(Object.entries(options.files ?? { [USER_CONFIG]: "{}" }));
  const { root = ROOT, register = true, competing, seed } = options;
  const { version = { version: FLOOR, base: FLOOR } } = options;
  let waiters: { texts: string[]; n: number; resolve: (text: string) => void }[] = [];
  const wake = (): void => {
    const ready = waiters.filter((w) => w.texts.length > w.n);
    waiters = waiters.filter((w) => w.texts.length <= w.n);
    for (const w of ready) w.resolve(w.texts[w.n] ?? "");
  };
  const textAt = (texts: string[], n: number): Promise<string> =>
    new Promise((resolve) => {
      waiters.push({ texts, n, resolve });
      wake();
    });
  const h: Harness = {
    envNames: [],
    commands: [],
    writes: [],
    log: [],
    gate: () => h.writes.at(-1),
    file: (path) => files.get(path),
    uiLogs: [],
    loggedAt: (n) => textAt(h.uiLogs, n),
    toasts: [],
    toastedAt: (n) => textAt(h.toasts, n),
    drained: () => Promise.reject(new Error("no clock: run /gate-status instead")),
  };
  let reads = 0;
  let missed = competing === undefined;
  let seeded = seed === undefined;

  on("env.get", (_$, e) => {
    h.envNames.push(e.name);
    return { value: env.get(e.name) };
  });
  if (options.settings !== null) {
    const settings = new Map(Object.entries(options.settings ?? {}));
    const rejected = options.rejectSettings ?? [];
    on("settings.read", (_$, e) => {
      h.log.push(`settings.read ${String(e.source)}`);
      if (e.source !== undefined && rejected.includes(e.source))
        return { deny: "test: settings refused" };
      return { value: e.source === undefined ? {} : (settings.get(e.source) ?? {}) };
    });
  }
  // The entries directly in a folder of the file map: a file, or a folder that holds one.
  const entriesOf = (dir: string): Map<string, "file" | "dir"> => {
    const prefix = dir.endsWith("/") ? dir : `${dir}/`;
    const entries = new Map<string, "file" | "dir">();
    for (const key of files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const [name = "", ...below] = key.slice(prefix.length).split("/");
      entries.set(name, below.length === 0 ? "file" : "dir");
    }
    return entries;
  };
  on("fs.exists", (_$, e) => {
    const path = posix(e.path);
    h.log.push(`fs.exists ${path}`);
    return { value: files.has(path) || entriesOf(path).size > 0 || path.endsWith(PLUGIN_JSON) };
  });
  // A throwing test hook is skipped by the kit, so a refusal is a `{ deny }`.
  on("fs.list", (_$, e) => {
    const path = posix(e.path);
    h.log.push(`fs.list ${path}`);
    const entries = entriesOf(path);
    if (options.refuseList === true) return { deny: "test: list refused" };
    if (entries.size === 0) return { deny: `test: no folder ${path}` };
    const value = [...entries].map(([name, kind]) => ({
      name,
      kind,
      size: kind === "file" ? (files.get(`${path}/${name}`) ?? "").length : 0,
      mtimeMs: 0,
      isLink: false,
    }));
    return { value };
  });
  // A written file skips the read override and its counter, so call-indexed overrides keep their meaning.
  const written = new Set<string>();
  // The plugin root is the kit's, so the manifest is matched by its tail; it skips the counter too.
  const { pluginJson = JSON.stringify({ name: "mode-gate", version: MOD_VERSION }) } = options;
  on("fs.read", async (_$, e) => {
    const path = posix(e.path);
    h.log.push(`fs.read ${path}`);
    if (path.endsWith(PLUGIN_JSON)) return { value: pluginJson };
    if (written.has(path)) return { value: files.get(path) ?? "" };
    if (options.read !== undefined) return { value: await options.read(path, reads++) };
    const text = files.get(path);
    return text === undefined ? { deny: `test: no file ${path}` } : { value: text };
  });
  let writeCalls = 0;
  on("fs.write", async (_$, e) => {
    const path = posix(e.path);
    h.log.push(`fs.write ${path}`);
    if ((await options.write?.(path, e.text, writeCalls++)) === true)
      return { deny: "test: write refused" };
    files.set(path, e.text);
    written.add(path);
    return { value: undefined };
  });
  const { sessionId = "s1", promptId = "p1", clock = 0 } = options;
  const answer = (v: string | (() => string)): string => (typeof v === "function" ? v() : v);
  if (sessionId !== null) on("session.id", () => ({ value: answer(sessionId) }));
  on("session.info", () => ({
    value: { transcriptPath: "", promptId: answer(promptId), platform: "linux", isHosted: false },
  }));
  const { permissionMode } = options;
  if (permissionMode !== undefined) {
    on("state.get", { plugin: "engine", key: "mode" }, () => ({
      value: { value: permissionMode, version: 1 },
    }));
  }
  const { machine = MACHINE, repo = { root: ROOT, remote: null, internal: false, name: null } } =
    options;
  if (machine !== null) on("session.machine", () => ({ value: machine }));
  if (repo !== null) on("session.repo", () => ({ value: repo }));
  on("session.model", () => ({ value: "test-model" }));
  // The event carries only the label, never the work.
  on("session.waitUntil", (_$, e) => {
    h.log.push(`session.waitUntil ${e.label ?? ""}`);
    return { value: undefined };
  });
  if (clock !== false) {
    const kitClock = mock.clock(on, { now: clock });
    h.drained = () => kitClock.settle();
  }
  const { stat = (): { realPath?: string } => ({}), cwd = ROOT } = options;
  on("fs.stat", (_$, e) => {
    h.log.push(`fs.stat ${posix(e.path)} resolve=${String(e.resolve)}`);
    const answer = stat(posix(e.path));
    if ("deny" in answer) return { deny: answer.deny };
    // POSIX like the stub's own answers: on Windows e.path carries a drive they lack.
    const realPath = answer.realPath ?? posix(e.path);
    return { value: { kind: "file", size: 0, mtimeMs: 0, isLink: false, realPath } };
  });
  on("session.cwd", () => {
    h.log.push("session.cwd");
    return { value: cwd };
  });
  on("ui.toast", (_$, e) => {
    h.toasts.push(e.text);
    wake();
    return options.toast === "deny" ? { deny: "no toast" } : { value: undefined };
  });
  if (root !== null)
    on("session.root", () => {
      h.log.push("session.root");
      return { value: root };
    });
  if (register)
    on("command.register", (_$, e) => {
      h.log.push(`command.register ${e.name}`);
      h.commands.push(e);
      return { value: { command: e.name } };
    });
  const { versionAnswer } = options;
  if (versionAnswer !== undefined) {
    // Not the declared shape on purpose: checkVersion must treat it as no version.
    const value = versionAnswer as unknown as { version: string };
    on("session.version", () => ({ value }));
  } else if (version !== "unanswered") on("session.version", () => ({ value: version }));
  on("ui.log", (_$, e) => {
    h.uiLogs.push(e.text);
    wake();
    return { value: undefined };
  });
  const { check = allowAll, run: runTool = ran, spawn = started } = options;
  on("tool.check", (_$, e) => {
    h.log.push(`tool.check ${e.tool}`);
    return check(e);
  });
  on("tool.run", (_$, e) => {
    h.log.push(`tool.run ${e.tool}`);
    return runTool(e);
  });
  on("agent.spawn", (_$, e) => {
    h.log.push(`agent.spawn ${e.tool_use_id}`);
    return spawn(e);
  });
  on("session.start", (_$, e) => ({ cwd: e.cwd }));
  on("session.end", (_$, e) => ({ sessionId: e.sessionId }));
  on("state.set", { plugin: "mode-gate", key: "gate" }, async (_$, e, next) => {
    h.log.push("state.set gate");
    if (options.stateDeny?.(e.value) === true) {
      h.log.push("state.set gate denied");
      return { deny: "test: write refused" };
    }
    if (!missed && competing !== undefined) {
      missed = true;
      h.writes.push(competing);
      const landed = await next({ ...e, value: competing });
      if (landed.value === undefined) return landed;
      return { value: { isSet: false, version: landed.value.version } };
    }
    if (!seeded) {
      seeded = true;
      const value = { ...e.value, ...seed };
      h.writes.push(value);
      return next({ ...e, value });
    }
    h.writes.push(e.value);
    return next(e);
  });
  return h;
}

/** The default log folder, and the s1 file of the test clock's day. */
export const LOG_DIR = `${HOME}/.claude/mode-gate/logs`;
export const LOG = `${LOG_DIR}/tool-calls-1970-01-01-s1.jsonl`;

// The lines of one kind in a log file, in order; await drained() first.
export function linesOf(h: Harness, kind: string, path = LOG): Record<string, unknown>[] {
  return (h.file(path) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e["kind"] === kind);
}

// A promise the test releases by hand; `reached` resolves once a call is waiting on it.
export interface Hold {
  reached: Promise<void>;
  release: () => void;
  wait: () => Promise<void>;
}

export function hold(): Hold {
  let release = (): void => undefined;
  let arrive = (): void => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrive = resolve));
  return {
    reached,
    release: () => {
      release();
    },
    wait: () => {
      arrive();
      return released;
    },
  };
}

export function run(
  command: string,
  args = "",
  kind: "composer" | "bridge" | "sdk" = "composer",
): CommandRunInput {
  return { command, args, origin: { kind }, presentation: { isFullscreen: false, columns: 80 } };
}

export const clear: SessionEndInput = { reason: "clear", sessionId: "s1", resume: { id: "s1" } };

export function begin(isInteractive = true): SessionStartInput {
  return { cwd: ROOT, surface: null, isInteractive };
}
