// The logging wiring: the write queue, the file lookup, the /gate-why reads, the session facts and
// the settings reads. Only register.ts imports it, and it touches `gate` only through the wiring
// register.ts hands it.
import type { EngineInterface, SessionInfo, SettingsSource } from "claude-code";
import { modeOf, withLogFailing, withSkill } from "./commands";
import type { GateState, LoadedGate } from "./commands";
import type { LoadDeps } from "./config";
import { MAX_PART_BYTES, currentPart, logFileName, packLines, sessionFiles } from "./log-format";
import { agentFields, checkFields, machineName, maskDeep, sessionFields } from "./log-lines";
import type { OriginLike, SessionFacts } from "./log-lines";
import { joinPath } from "./paths";
import type { SetupInput, SourceRead } from "./setup";

type Fields = Record<string, unknown>;

/**
 * The queue's callbacks, bound to one hook's `$` by register.ts, which nothing may import. The
 * engine lets `$` reach only top-level functions, so a line's fields read `$` through these.
 */
export interface LogWiring {
  /** Wraps register.ts's transact, the one writer of `gate`. */
  transact: (step: (g: GateState | undefined) => GateState) => Promise<void>;
  /** register.ts's loadedGate($): the stored gate, or a lazy load; logDir comes from its config. */
  gate: () => Promise<LoadedGate>;
  /** The session root; undefined when it cannot be read. */
  root: () => Promise<string | undefined>;
  /** The trusted env (a repo-set name is dropped), read only when a session line is built. */
  env: () => Promise<LoadDeps["env"]>;
}

type Trigger = SessionFacts["trigger"];

/** A state step a line applies in the drain, such as a skill going into its loop's history. */
type Step = (g: GateState | undefined) => GateState;

/** What a line is stamped with, started in the hook, so the drain cannot see a later session. */
interface Stamp {
  time: Promise<number | undefined>;
  session: Promise<string | undefined>;
}

/** One queued event line. `fields` runs in the drain, in queue order, with the round's wiring and gate. */
interface EventLine {
  kind: string;
  stamp: Stamp;
  fields: (g: LoadedGate, wiring: LogWiring) => Fields | Promise<Fields>;
  after?: Step;
  trigger?: undefined;
}

/** One queued session line: its facts are read in the drain with the round's `$`, which a line may not hold. */
interface SessionLine {
  kind: "session";
  stamp: Stamp;
  trigger: Trigger;
  after?: undefined;
}

type QueuedLine = EventLine | SessionLine;

// The engine refuses `$` held in an object, so a queued line keeps a call of `round` with it.
interface Queued {
  run: (lines: readonly QueuedLine[]) => Promise<void>;
  line: QueuedLine;
}

// Module variables: a hot reload empties them. That loses the agent types already noted and
// the session ids already seen, so the next line under the same id repeats its `new-session`
// session line.
let queue: Queued[] = [];
let chain: Promise<void> = Promise.resolve();
// Agent id to type, from the agent lines, in queue order: tool.check carries no type.
const agentTypes = new Map<string, string>();
// The session ids a session line was written under; /clear, /resume and /branch raise no start.
const seen = new Set<string>();
// Per skill name, how often skill.prompt expanded it: a command that ran a skill raised one.
const expansions = new Map<string, number>();

/** How often a skill's prompt was expanded; a command compares it before and after next(e). */
export function expansionsOf(skill: string): number {
  return expansions.get(skill) ?? 0;
}

/** Counts one expansion of a skill's prompt, so the command that typed it knows it ran a skill. */
export function noteExpansion(skill: string): void {
  expansions.set(skill, expansionsOf(skill) + 1);
}

// The type of an agent whose start was logged, for its check lines; undefined when unknown.
function agentTypeOf(agentId: string | undefined): string | undefined {
  return agentId === undefined ? undefined : agentTypes.get(agentId);
}

function noteAgentType(kind: string, fields: Fields): void {
  const { agent, agentType } = fields;
  if (kind === "agent" && typeof agent === "string" && typeof agentType === "string")
    agentTypes.set(agent, agentType);
}

const messageOf = (e: unknown, fallback: string): string =>
  e instanceof Error ? e.message : fallback;

// Started now; a missing `$` op throws inside the then, so it only blanks the value.
function started<T>(call: () => Promise<T>): Promise<T | undefined> {
  return Promise.resolve()
    .then(call)
    .catch(() => undefined);
}

/** The clock and session id promises, started now; a rejection or a missing op is undefined. */
export function stampOf($: EngineInterface): Stamp {
  return { time: started(() => $.clock.now()), session: started(() => $.session.id()) };
}

/** What a check line records about the moment of its call, read when the call is checked. */
export interface CheckContext {
  promptId: Promise<string | undefined>;
  permissionMode: Promise<string | undefined>;
}

/** The current prompt id and permission mode, started now; each undefined on a rejection or a missing op. */
export function checkContextOf($: EngineInterface): CheckContext {
  return {
    promptId: started(async () => (await $.session.info()).promptId),
    permissionMode: started(async () => {
      const { value } = await $.state.get({ plugin: "engine", key: "mode" });
      return typeof value === "string" ? value : undefined;
    }),
  };
}

// A missing folder lists as empty; a rejected call rejects.
async function listOrEmpty($: EngineInterface, dir: string): Promise<string[]> {
  if (!(await $.fs.exists(dir))) return [];
  return (await $.fs.list(dir)).map((entry) => entry.name);
}

// A missing file reads as empty; a rejected call rejects.
async function readOrEmpty($: EngineInterface, path: string): Promise<string> {
  return (await $.fs.exists(path)) ? $.fs.read(path) : "";
}

interface Written {
  day: string;
  session: string;
  text: string;
  /** A session line: its id counts as seen only once this write lands. */
  opens: boolean;
}

// One file group: the current part read once, then rewritten, continuing in new parts past the limit.
async function writeGroup(
  $: EngineInterface,
  logDir: string,
  day: string,
  session: string,
  lines: readonly string[],
): Promise<void> {
  let part = currentPart(await listOrEmpty($, logDir), session, day);
  let existing = await readOrEmpty($, joinPath(logDir, logFileName(day, session, part)));
  let rest = lines;
  while (rest.length > 0) {
    const packed = packLines(existing, rest, MAX_PART_BYTES);
    if (packed.text !== existing)
      await $.fs.write(joinPath(logDir, logFileName(day, session, part)), packed.text);
    rest = packed.rest;
    part++;
    existing = "";
  }
}

// What a queued line writes under its session id, given whether the id has a session line
// (written, or built earlier this round). A start whose id has one writes nothing; the first
// other line under an id without one, of a started gate, writes a new-session line first. A line
// drained before the start finds the gate not started, and the start's own follows.
function linesUnder(line: QueuedLine, opened: boolean, started: boolean): QueuedLine[] {
  if (line.trigger !== undefined) return line.trigger === "start" && opened ? [] : [line];
  if (!started || opened) return [line];
  return [{ kind: "session", stamp: line.stamp, trigger: "new-session" }, line];
}

async function fieldsOf(
  $: EngineInterface,
  wiring: LogWiring,
  g: LoadedGate,
  line: QueuedLine,
): Promise<Fields> {
  if (line.trigger === undefined) return line.fields(g, wiring);
  return sessionFields(await sessionFacts($, g, wiring.env, line.trigger));
}

// Each line's text, masked whole; a line without a clock, a session id or its fields is skipped.
async function textsOf(
  $: EngineInterface,
  wiring: LogWiring,
  g: LoadedGate,
  lines: readonly QueuedLine[],
): Promise<{ out: Written[]; reason: string | undefined }> {
  let reason: string | undefined;
  let gate = g;
  const out: Written[] = [];
  // The ids given a session line this round; `seen` takes them only once their write lands.
  const opened = new Set<string>();
  for (const queued of lines) {
    const time = await queued.stamp.time;
    const session = await queued.stamp.session;
    if (time === undefined) reason = "no clock";
    else if (session === undefined) reason = "no session id";
    else {
      const has = seen.has(session) || opened.has(session);
      for (const line of linesUnder(queued, has, gate.started)) {
        try {
          const iso = new Date(time).toISOString();
          const fields = await fieldsOf($, wiring, gate, line);
          noteAgentType(line.kind, fields);
          const entry = { kind: line.kind, time: iso, session, ...fields };
          const opens = line.trigger !== undefined;
          const text = JSON.stringify(maskDeep(entry));
          out.push({ day: iso.slice(0, 10), session, text, opens });
          if (opens) opened.add(session);
        } catch (e) {
          reason = messageOf(e, "line failed");
        }
      }
    }
    // Locally too, so a later line of the same round sees the history.
    if (queued.after !== undefined) gate = { ...gate, ...queued.after(gate) };
  }
  return { out, reason };
}

// Writes one round; the reason of the last failure, undefined when every line landed.
async function writeRound(
  $: EngineInterface,
  wiring: LogWiring,
  g: LoadedGate,
  lines: readonly QueuedLine[],
): Promise<string | undefined> {
  const logDir = g.config.logDir;
  const { out, reason: skipped } = await textsOf($, wiring, g, lines);
  let reason = skipped;
  const groups = new Map<string, Written[]>();
  for (const w of out) {
    const key = `${w.day}\n${w.session}`;
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  for (const group of groups.values()) {
    const first = group[0];
    if (first === undefined) continue;
    try {
      const texts = group.map((w) => w.text);
      await writeGroup($, logDir, first.day, first.session, texts);
      if (group.some((w) => w.opens)) seen.add(first.session);
    } catch (e) {
      reason = messageOf(e, "write failed");
    }
  }
  return reason;
}

// A round uses the `$` and wiring of its last enqueue.
async function drain(): Promise<void> {
  const items = queue;
  queue = [];
  const last = items.at(-1);
  if (last === undefined) return;
  await last.run(items.map((i) => i.line));
}

// A gate that cannot be loaded rejects, so the round is dropped without a state write.
async function round(
  $: EngineInterface,
  wiring: LogWiring,
  lines: readonly QueuedLine[],
): Promise<void> {
  const g = await wiring.gate();
  const reason = g.config.logDir === "" ? undefined : await writeRound($, wiring, g, lines);
  await wiring.transact((g0) => {
    const after = lines.reduce<GateState | undefined>(
      (acc, l) => (l.after === undefined ? acc : l.after(acc)),
      g0,
    );
    return withLogFailing(after, reason);
  });
}

/** Queues a line behind the earlier ones; never awaited by a hook, never throws or rejects. */
export function enqueue($: EngineInterface, wiring: LogWiring, line: QueuedLine): void {
  queue.push({ run: (lines) => round($, wiring, lines), line });
  chain = chain.then(drain).catch(() => undefined);
  try {
    $.session.waitUntil(chain, { label: "mode-gate log" });
  } catch {
    // enqueue never throws: the line is still written; only a headless exit may cut the round.
  }
}

/** What a logging hook's builder hands back: the line's own fields and, maybe, a state step. */
type Built = { fields: Fields; after?: Step | undefined } | undefined;

// A floor without next.origin, or a getter that throws, reads as unknown.
function originOf(next: { readonly origin?: OriginLike }): OriginLike | undefined {
  try {
    return next.origin;
  } catch {
    return undefined;
  }
}

/**
 * The body of a pass-through logging hook: starts the clock, awaits next(e), queues the line
 * `build` returns (none for undefined) and returns next(e)'s own object. The engine takes only a
 * function literal as a hook, so each hook in register.ts is a literal that calls this.
 */
export async function logged<E, R>(
  $: EngineInterface,
  wiring: LogWiring,
  e: E,
  next: ((e: E) => Promise<R>) & { readonly origin?: OriginLike },
  kind: string,
  build: (r: R, origin: OriginLike | undefined) => Built,
): Promise<R> {
  const stamp = stampOf($);
  const r = await next(e);
  try {
    const q = build(r, originOf(next));
    if (q !== undefined) {
      const { fields, after } = q;
      const line = { kind, stamp, fields: () => fields };
      enqueue($, wiring, after === undefined ? line : { ...line, after });
    }
  } catch {
    // A builder fault costs the line, never the event's answer.
  }
  return r;
}

// Own keys only, and state read from disk is not trusted to hold an array.
function skillsOf(g: LoadedGate, loop: string): string[] {
  const skills = new Map(Object.entries(g.skills ?? {})).get(loop);
  return Array.isArray(skills) ? skills : [];
}

// The skill a Skill call runs; undefined for any other call.
function skillOf(toolName: unknown, input: unknown): string | undefined {
  if (toolName !== "Skill" || typeof input !== "object" || input === null) return undefined;
  const skill: unknown = new Map(Object.entries(input)).get("skill");
  return typeof skill === "string" ? skill : undefined;
}

/**
 * The state step of a call that ran: a Skill call goes first in its loop's skill history. Taken
 * from the call's end, not its check, so an ask the person refuses never counts as run.
 */
export function ranSkill(e: {
  tool_name: string;
  tool_input: unknown;
  agent_id?: string | undefined;
}): Step | undefined {
  const skill = skillOf(e.tool_name, e.tool_input);
  if (skill === undefined) return undefined;
  const loop = e.agent_id ?? "main";
  return (g) => withSkill(g, loop, skill);
}

type CheckFacts = Parameters<typeof checkFields>[0];
type HookFacts = Omit<
  CheckFacts,
  "active" | "skills" | "root" | "promptId" | "permissionMode" | "agentType"
> & {
  active?: readonly string[];
};

/**
 * One check line; its fields are built in the drain, with the round's wiring and gate, so the root
 * and the agent type are read there. Without `active` the line takes the drain's.
 */
export function checkLine(stamp: Stamp, context: CheckContext, facts: HookFacts): QueuedLine {
  const loop = facts.call.agentId ?? "main";
  return {
    kind: "check",
    stamp,
    fields: async (g, wiring) =>
      checkFields({
        ...facts,
        active: facts.active ?? g.active,
        skills: skillsOf(g, loop),
        root: await wiring.root(),
        promptId: await context.promptId,
        permissionMode: await context.permissionMode,
        agentType: agentTypeOf(facts.call.agentId),
      }),
  };
}

type AgentFacts = Parameters<typeof agentFields>[0];

/** One agent line from a spawn; its profiles are read in the drain, after the spawn's bind. */
export function spawnLine(stamp: Stamp, facts: Omit<AgentFacts, "profiles">): QueuedLine {
  return {
    kind: "agent",
    stamp,
    fields: (g) => {
      const id = facts.agentId;
      const bound =
        id === undefined ? undefined : new Map(Object.entries(g.assignments ?? {})).get(id);
      return agentFields({ ...facts, profiles: bound?.profiles });
    },
  };
}

/** Queues a session line; its facts are gathered inside the queue, so the caller awaits nothing. */
export function logSession($: EngineInterface, wiring: LogWiring, trigger: Trigger): void {
  enqueue($, wiring, { kind: "session", stamp: stampOf($), trigger });
}

const ETC_HOSTNAME = "/etc/hostname";
const CONTAINER_MARKERS = ["/.dockerenv", "/run/.containerenv"];

// A failed check reads as no marker.
async function existsOrFalse($: EngineInterface, path: string): Promise<boolean> {
  return (await started(() => $.fs.exists(path))) === true;
}

async function etcHostname($: EngineInterface): Promise<string | undefined> {
  return started(async () =>
    (await $.fs.exists(ETC_HOSTNAME)) ? $.fs.read(ETC_HOSTNAME) : undefined,
  );
}

// The version in the mod's own manifest; null when it cannot be read or names none.
async function modVersion($: EngineInterface): Promise<string | null> {
  const text = await started(() => $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`));
  if (text === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    const version: unknown = new Map(Object.entries(parsed)).get("version");
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

function pluginRootOf($: EngineInterface): string | null {
  try {
    return $.plugin.root;
  } catch {
    return null;
  }
}

// Only the fields the engine answered: an absent one stays out of the line.
function hostingOf(info: SessionInfo | undefined): Pick<SessionFacts, "platform" | "hosted"> {
  return {
    ...(info?.platform === undefined ? {} : { platform: info.platform }),
    ...(info?.isHosted === undefined ? {} : { hosted: info.isHosted }),
  };
}

// Every fact of the session line; each read is guarded alone, so one failure only nulls its field.
async function sessionFacts(
  $: EngineInterface,
  g: LoadedGate,
  env: LogWiring["env"],
  trigger: Trigger,
): Promise<SessionFacts> {
  const { config } = g;
  const os = await started(() => $.session.machine());
  const names = await started(env);
  const markers = await Promise.all(CONTAINER_MARKERS.map((p) => existsOrFalse($, p)));
  const machine = machineName({
    envMachine: names?.MODE_GATE_MACHINE,
    configMachine: config.ok ? config.machine : undefined,
    computerName: names?.COMPUTERNAME,
    hostName: names?.HOSTNAME,
    etcHostname: await etcHostname($),
  });
  return {
    trigger,
    machine,
    ...hostingOf(await started(() => $.session.info())),
    os: { name: os?.sysname ?? null, release: os?.release ?? null, arch: os?.machine ?? null },
    container: markers.includes(true),
    interactive: g.headless !== true,
    versions: {
      claudeCode: (await started(() => $.session.version()))?.version ?? null,
      mod: await modVersion($),
      model: (await started(() => $.session.model())) ?? null,
    },
    pluginRoot: pluginRootOf($),
    cwd: (await started(() => $.session.cwd())) ?? null,
    root: (await started(() => $.session.root())) ?? null,
    repo: (await started(() => $.session.repo())) ?? null,
    mod: {
      base: modeOf(config),
      configPath: config.configPath ?? null,
      active: [...g.active],
      startProfiles: [...config.startProfiles],
      repoProfiles: Object.keys(g.repoProfiles ?? {}),
    },
    settings: await readSettings($),
  };
}

// Never rejects: the caller decides what a failed read means for each source.
async function readSource($: EngineInterface, source: SettingsSource): Promise<SourceRead> {
  try {
    return { value: await $.settings.read({ source }) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Reads one layer per settings source, for /gate-setup and the session line; a failed read is an error entry, never a rejection. */
export async function readSettings($: EngineInterface): Promise<SetupInput["settings"]> {
  return {
    user: await readSource($, "user"),
    policy: await readSource($, "policy"),
    project: await readSource($, "project"),
    local: await readSource($, "local"),
    flag: await readSource($, "flag"),
  };
}

/** Resolves once the lines queued so far are handled; for commands, never for a permission check. */
export function logFlushed(): Promise<void> {
  return chain;
}

/** This session's newest file of today, or undefined (also when the folder does not exist yet or cannot be read); never rejects. */
export async function currentLogFile(
  $: EngineInterface,
  logDir: string,
): Promise<string | undefined> {
  if (logDir === "") return undefined;
  try {
    const session = await $.session.id();
    const day = new Date(await $.clock.now()).toISOString().slice(0, 10);
    const names = await listOrEmpty($, logDir);
    const name = logFileName(day, session, currentPart(names, session, day));
    return names.includes(name) ? joinPath(logDir, name) : undefined;
  } catch {
    return undefined;
  }
}

/** The texts of this session's files, oldest first; none when the folder does not exist yet. */
export async function sessionLogTexts(
  $: EngineInterface,
  logDir: string,
  session: string,
): Promise<string[]> {
  const texts: string[] = [];
  for (const name of sessionFiles(await listOrEmpty($, logDir), session))
    texts.push(await readOrEmpty($, joinPath(logDir, name)));
  return texts;
}
