import type { Profile } from "./policy";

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
