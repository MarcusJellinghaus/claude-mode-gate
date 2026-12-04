import type { Profile, RuleSet } from "./policy";

const MARKER = "mode-gate-profiles:";

/**
 * Reads the profile names a parent assigns to a subagent from the first line of its Agent prompt,
 * so a grant is explicit and a marker buried later in the text grants nothing.
 */
export function parseAssignmentMarker(prompt: unknown): string[] {
  if (typeof prompt !== "string" || !prompt.startsWith(MARKER)) return [];
  const end = prompt.search(/\r?\n/);
  const first = end === -1 ? prompt : prompt.slice(0, end);
  const names = first
    .slice(MARKER.length)
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return [...new Set(names)];
}

/**
 * Sorts each requested name by why the assignment must be refused, so authority only narrows:
 * a parent can hand on only defined, delegable profiles it holds itself.
 */
export function checkAssignment(
  requested: readonly string[],
  held: readonly string[],
  profiles: Readonly<Record<string, Profile>>,
): { notHeld: string[]; nonDelegable: string[]; unknown: string[] } {
  // Own keys only, so names such as __proto__ or constructor never resolve to a profile.
  const byName = new Map(Object.entries(profiles));
  const notHeld: string[] = [];
  const nonDelegable: string[] = [];
  const unknown: string[] = [];
  for (const name of requested) {
    const found = byName.get(name);
    if (found === undefined) unknown.push(name);
    else if (!found.delegable) nonDelegable.push(name);
    else if (!held.includes(name)) notHeld.push(name);
  }
  return { notHeld, nonDelegable, unknown };
}

/**
 * The rule sets a call is judged by: a subagent's assigned profiles in full, the main session's
 * restrictions always, so delegation can widen a subagent only by an explicit grant.
 */
export function effectiveSet(input: {
  baseline: RuleSet;
  profiles: Readonly<Record<string, Profile>>;
  active: readonly string[];
  assigned?: readonly string[];
}): RuleSet[] {
  const byName = new Map(Object.entries(input.profiles));
  const defined = input.active.flatMap((name) => byName.get(name) ?? []);
  const { baseline, assigned } = input;
  if (assigned === undefined) return [baseline, ...defined];
  // An assigned name no longer active never applies: only active profiles are walked.
  const granted = defined.filter((p) => assigned.includes(p.name));
  const inherited = defined
    .filter((p) => !assigned.includes(p.name))
    .map(({ name, ask, deny }) => ({ name, allow: [], ask, deny }));
  return [baseline, ...granted, ...inherited];
}

/**
 * Takes switched-off profiles away from every subagent and pending spawn, so /gate-off reaches
 * delegated copies. Returns the same gate when nothing changes, so a transaction writes nothing.
 */
export function revoke<
  T extends {
    assignments?: Record<string, { parent: string; profiles: string[] }>;
    pending?: Record<string, { requested: string[]; caller: string }>;
  },
>(gate: T, names: readonly string[]): T {
  // State read from disk is not trusted to hold arrays; such an entry is kept as it is.
  const hit = (list: string[]): boolean =>
    Array.isArray(list) && list.some((name) => names.includes(name));
  const strip = (list: string[]): string[] => list.filter((name) => !names.includes(name));
  const assignments = Object.entries(gate.assignments ?? {});
  const pending = Object.entries(gate.pending ?? {});
  if (!assignments.some(([, e]) => hit(e.profiles)) && !pending.some(([, e]) => hit(e.requested))) {
    return gate;
  }
  return {
    ...gate,
    ...(gate.assignments && {
      assignments: Object.fromEntries(
        assignments.map(([id, e]) => [
          id,
          hit(e.profiles) ? { ...e, profiles: strip(e.profiles) } : e,
        ]),
      ),
    }),
    ...(gate.pending && {
      pending: Object.fromEntries(
        pending
          .filter(([, e]) => !hit(e.requested) || strip(e.requested).length > 0)
          .map(([id, e]) => [id, hit(e.requested) ? { ...e, requested: strip(e.requested) } : e]),
      ),
    }),
  };
}
