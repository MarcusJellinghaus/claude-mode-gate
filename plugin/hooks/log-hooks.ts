// The logging wiring: the write queue, the file lookup and the /gate-why reads. Only register.ts
// imports it, and it touches `gate` only through the wiring register.ts hands it.
import type { EngineInterface } from "claude-code";
import { withLogFailing } from "./commands";
import type { GateState, LoadedGate } from "./commands";
import { MAX_PART_BYTES, currentPart, logFileName, packLines, sessionFiles } from "./log-format";
import { maskDeep } from "./log-lines";
import { joinPath } from "./paths";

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
}

/** What a line is stamped with, started in the hook, so the drain cannot see a later session. */
interface Stamp {
  time: Promise<number | undefined>;
  session: Promise<string | undefined>;
}

/** One queued line. `fields` runs in the drain, in queue order, with the round's wiring and gate. */
interface QueuedLine {
  kind: string;
  stamp: Stamp;
  fields: (g: LoadedGate, wiring: LogWiring) => Fields | Promise<Fields>;
  after?: (g: GateState | undefined) => GateState;
}

// The engine refuses `$` held in an object, so a queued line keeps a call of `round` with it.
interface Queued {
  run: (lines: readonly QueuedLine[]) => Promise<void>;
  line: QueuedLine;
}

// The floor (2.1.331) has no session.waitUntil: typed here so typecheck passes there, and the catch
// covers a call there. The engine takes only a plain $.noun.event(...) call, so no `?.`.
interface WaitUntilSession {
  readonly waitUntil: (work: PromiseLike<unknown>, options?: { label?: string }) => void;
}

// Module variables: a hot reload empties them, and they hold nothing that must survive one.
let queue: Queued[] = [];
let chain: Promise<void> = Promise.resolve();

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

/** The current prompt id, started now; undefined on a rejection or a missing op. */
export function promptIdOf($: EngineInterface): Promise<string | undefined> {
  return started(async () => (await $.session.info()).promptId);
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

// Each line's text, masked whole; a line without a clock, a session id or its fields is skipped.
async function textsOf(
  wiring: LogWiring,
  g: LoadedGate,
  lines: readonly QueuedLine[],
): Promise<{ out: Written[]; reason: string | undefined }> {
  let reason: string | undefined;
  let gate = g;
  const out: Written[] = [];
  for (const line of lines) {
    const time = await line.stamp.time;
    const session = await line.stamp.session;
    if (time === undefined) reason = "no clock";
    else if (session === undefined) reason = "no session id";
    else {
      try {
        const iso = new Date(time).toISOString();
        const fields = await line.fields(gate, wiring);
        const entry = { kind: line.kind, time: iso, session, ...fields };
        out.push({ day: iso.slice(0, 10), session, text: JSON.stringify(maskDeep(entry)) });
      } catch (e) {
        reason = messageOf(e, "line failed");
      }
    }
    // Locally too, so a later line of the same round sees the history.
    if (line.after !== undefined) gate = { ...gate, ...line.after(gate) };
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
  const { out, reason: skipped } = await textsOf(wiring, g, lines);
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
    ($.session as unknown as WaitUntilSession).waitUntil(chain, { label: "mode-gate log" });
  } catch {
    // An engine without waitUntil still writes; only a headless exit may cut the round.
  }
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
