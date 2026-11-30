import type { CommandRunInput, CommandSpec, On, SessionEndInput, Settings } from "claude-code";
import type { GateState } from "../hooks/commands";

// Answers the `$` calls the kit leaves to the test, beneath the plugin. Not a *.test.ts, so the kit does not run it.

const HOME = "/home/u";
const ROOT = "/repo";
export const USER_CONFIG = `${HOME}/.config/mode-gate/config.json`;

type Source = "project" | "local";

// On Windows the engine hands hooks `/home/u/x` as `C:\home\u\x`; tests name files the POSIX way.
const posix = (path: string): string => path.replace(/^[A-Za-z]:/, "").replaceAll("\\", "/");

export interface HarnessOptions {
  env?: Readonly<Record<string, string>>;
  files?: Readonly<Record<string, string>>;
  // Overrides fs.read per call (POSIX `path`, `call` from 0): hold it, reject it, or vary the content.
  read?: (path: string, call: number) => Promise<string>;
  settings?: Readonly<Partial<Record<Source, Settings>>>;
  // null leaves session.root unanswered, so the kit's bottom hook throws.
  root?: string | null;
  // Forced miss: the first write of `gate` lets this value land through `next`, then misses ours.
  competing?: GateState;
}

export interface Harness {
  envNames: string[];
  commands: CommandSpec[];
  // Every value of `gate` handed to the kit's store, in order.
  writes: GateState[];
  gate: () => GateState | undefined;
}

export function harness(on: On, options: HarnessOptions = {}): Harness {
  const env = new Map(Object.entries(options.env ?? { HOME }));
  const files = new Map(Object.entries(options.files ?? { [USER_CONFIG]: "{}" }));
  const settings = new Map(Object.entries(options.settings ?? {}));
  const { root = ROOT, competing } = options;
  const read =
    options.read ?? ((path: string) => Promise.resolve(files.get(path) ?? `missing ${path}`));
  const h: Harness = { envNames: [], commands: [], writes: [], gate: () => h.writes.at(-1) };
  let reads = 0;
  let missed = competing === undefined;

  on("env.get", (_$, e) => {
    h.envNames.push(e.name);
    return { value: env.get(e.name) };
  });
  on("settings.read", (_$, e) => ({
    value: e.source === undefined ? {} : (settings.get(e.source) ?? {}),
  }));
  on("fs.exists", (_$, e) => ({ value: files.has(posix(e.path)) }));
  on("fs.read", async (_$, e) => ({ value: await read(posix(e.path), reads++) }));
  if (root !== null) on("session.root", () => ({ value: root }));
  on("command.register", (_$, e) => {
    h.commands.push(e);
    return { value: { command: e.name } };
  });
  on("session.start", (_$, e) => ({ cwd: e.cwd }));
  on("session.end", (_$, e) => ({ sessionId: e.sessionId }));
  on("state.set", { plugin: "mode-gate", key: "gate" }, async (_$, e, next) => {
    if (!missed && competing !== undefined) {
      missed = true;
      h.writes.push(competing);
      const landed = await next({ ...e, value: competing });
      if (landed.value === undefined) return landed;
      return { value: { isSet: false, version: landed.value.version } };
    }
    h.writes.push(e.value);
    return next(e);
  });
  return h;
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
