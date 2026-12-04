import { ARG_ON_NON_BASH, STAR_POSITION } from "../../../plugin/hooks/config";
import type { SetupInput } from "../../../plugin/hooks/setup";
import { perms } from "./inputs";

type Sources = Partial<SetupInput["settings"]>;

const FORCE = "Bash(git push * --force)";

/** Shown in the preview for a repo's ask that now asks in every repo. */
export const BROAD_NOTE = "asks in every repo";

function narrowedLine(rule: string, source: string, ask: string): string {
  return `- ${rule} (${source}): narrowed by the ask \`${ask}\`, which mode-gate cannot express`;
}

const narrowedLines = (rules: readonly string[], ask: string): string[] =>
  rules.map((rule) => narrowedLine(rule, "user", ask));

// A write from the given sources: the baseline lists and profile allows the file must hold,
// and the lines its text must or must not show. profile null means the file has no profiles.
interface WriteCase {
  title: string;
  sources: Sources;
  allow?: string[];
  ask?: string[];
  profile?: string[] | null;
  shows?: string[];
  hides?: string[];
}

const ROUTING: WriteCase[] = [
  {
    title: "puts the user and policy allows into the baseline, in that order",
    sources: { user: perms({ allow: ["Read"] }), policy: perms({ allow: ["Grep"] }) },
    allow: ["Read", "Grep"],
    profile: null,
  },
  {
    title: "puts the project and local allows into the project profile",
    sources: {
      project: perms({ allow: ["Bash(npm run check)"] }),
      local: perms({ allow: ["Bash(npm test)"] }),
    },
    allow: [],
    ask: [],
    profile: ["Bash(npm run check)", "Bash(npm test)"],
  },
  {
    title: "writes an empty baseline when only the project has allows",
    sources: { local: perms({ allow: ["Read"] }) },
    allow: [],
    profile: ["Read"],
  },
];

const CONVERSION: WriteCase[] = [
  {
    title: "writes mcp__s__* as the bare server",
    sources: { user: perms({ allow: ["mcp__s__*"] }) },
    allow: ["mcp__s"],
  },
  {
    title: "writes Task as Agent and lists Task(x) by its original text",
    sources: { user: perms({ allow: ["Task", "Task(x)"] }) },
    allow: ["Agent"],
    shows: [`- Task(x) (user): ${ARG_ON_NON_BASH}`],
    hides: ["Agent(x)"],
  },
  {
    title: "lists a mapped mcp rule by its original text",
    sources: { user: perms({ allow: ["mcp___s__*"] }) },
    allow: [],
    shows: ["- mcp___s__* (user):"],
    hides: ["- mcp___s (user)"],
  },
  {
    title: "converts the project allows too",
    sources: { local: perms({ allow: ["Task", "Bash"] }) },
    profile: ["Agent"],
  },
];

const ASKS: WriteCase[] = [
  {
    title: "puts a project ask into the baseline",
    sources: { project: perms({ ask: ["Bash(git push --force *)"] }) },
    ask: ["Bash(git push --force *)"],
  },
  {
    title: "puts the asks of every scope into the baseline, in source order",
    sources: {
      local: perms({ ask: ["Bash(d)"] }),
      project: perms({ ask: ["Bash(c)"] }),
      policy: perms({ ask: ["Bash(b)"] }),
      user: perms({ ask: ["Bash(a)"] }),
    },
    ask: ["Bash(a)", "Bash(b)", "Bash(c)", "Bash(d)"],
  },
  {
    title: "drops an allow with the same pattern as an ask and lists it",
    sources: { user: perms({ allow: ["Bash(git push:*)", "Read"], ask: ["Bash(git push *)"] }) },
    allow: ["Read"],
    ask: ["Bash(git push *)"],
    shows: ["- Bash(git push:*) (user): same pattern as ask Bash(git push *); the ask wins"],
  },
  {
    title: "drops a project allow equal to a user ask from the profile",
    sources: {
      user: perms({ ask: ["Bash(npm publish)"] }),
      project: perms({ allow: ["Bash(npm publish)", "Bash(npm test)"] }),
    },
    profile: ["Bash(npm test)"],
    shows: ["- Bash(npm publish) (project): same pattern as ask"],
  },
  {
    title: "keeps an allow in the baseline only, not again in the profile",
    sources: { user: perms({ allow: ["Read"] }), local: perms({ allow: ["Read", "Grep"] }) },
    allow: ["Read"],
    profile: ["Grep"],
  },
  {
    title: "writes no profile when every project allow is already in the baseline",
    sources: { user: perms({ allow: ["Read"] }), local: perms({ allow: ["Read"] }) },
    profile: null,
  },
  {
    title: "keeps the first spelling of the same pattern",
    sources: { local: perms({ allow: ["Bash(x:*)", "Bash(x *)"] }) },
    profile: ["Bash(x:*)"],
  },
  {
    title: "writes the same ask once",
    sources: { project: perms({ ask: ["Bash(rm *)"] }), local: perms({ ask: ["Bash(rm:*)"] }) },
    ask: ["Bash(rm *)"],
  },
  {
    title: "drops an allow of a family member the expanded ask holds",
    sources: { user: perms({ allow: ["Write"], ask: ["Edit"] }) },
    allow: [],
    shows: ["- Write (user): same pattern as ask Edit; the ask wins"],
  },
  {
    title: "flags a project ask with an empty Bash prefix",
    sources: { project: perms({ ask: ["Bash(*)"] }) },
    shows: [BROAD_NOTE],
  },
  {
    title: "imports a user ask Bash without flagging it",
    sources: { user: perms({ ask: ["Bash"] }) },
    ask: ["Bash"],
    hides: [BROAD_NOTE],
  },
  {
    title: "maps the ask Task to Agent and drops the allow Agent",
    sources: { user: perms({ allow: ["Agent"], ask: ["Task"] }) },
    allow: [],
    ask: ["Agent"],
    shows: ["- Agent (user): same pattern as ask Task; the ask wins"],
  },
  {
    title: "leaves out an ask the config cannot express",
    sources: { project: perms({ ask: [FORCE] }) },
    ask: [],
    shows: [`- ${FORCE} (project): ${STAR_POSITION}`],
  },
  {
    title: "imports only the policy asks under managed-only",
    sources: {
      policy: { value: { allowManagedPermissionRulesOnly: true, permissions: {} } },
      project: perms({ ask: ["Bash(rm *)"] }),
    },
    ask: [],
  },
];

const NARROWED_BASH = ["Bash(git push *)", "Bash(git *)", "Bash(git push)"];
const EDIT_FAMILY = ["Edit", "Write", "NotebookEdit"];

const NARROWING: WriteCase[] = [
  {
    title: "drops the Bash allows the ask's head narrows and lists them",
    sources: { user: perms({ allow: NARROWED_BASH, ask: [FORCE] }) },
    allow: [],
    shows: narrowedLines(NARROWED_BASH, FORCE),
  },
  {
    title: "keeps a Bash allow the ask's head does not narrow",
    sources: { user: perms({ allow: ["Bash(npm run check)"], ask: [FORCE] }) },
    allow: ["Bash(npm run check)"],
    hides: ["narrowed by"],
  },
  {
    title: "narrows every Bash allow with an empty head",
    sources: {
      user: perms({
        allow: ["Bash(npm run check)", "Bash(git *)", "Read"],
        ask: ["Bash(* --force)"],
      }),
    },
    allow: ["Read"],
  },
  {
    title: "drops the family allows the ask Edit(.env) narrows",
    sources: { user: perms({ allow: [...EDIT_FAMILY, "Bash(x)"], ask: ["Edit(.env)"] }) },
    allow: ["Bash(x)"],
    shows: narrowedLines(EDIT_FAMILY, "Edit(.env)"),
  },
  {
    title: "drops the family allows the ask Read(secrets/**) narrows",
    sources: { user: perms({ allow: ["Grep", "Glob", "Bash(x)"], ask: ["Read(secrets/**)"] }) },
    allow: ["Bash(x)"],
    shows: narrowedLines(["Grep", "Glob"], "Read(secrets/**)"),
  },
  {
    title: "drops the bare server allow of the ask's server",
    sources: { user: perms({ allow: ["mcp__s", "mcp__other"], ask: ["mcp__s__t(x)"] }) },
    allow: ["mcp__other"],
  },
  {
    title: "keeps a bare server allow whose name only starts like the ask's server",
    sources: { user: perms({ allow: ["mcp__s-x"], ask: ["mcp__s__t(x)"] }) },
    allow: ["mcp__s-x"],
  },
  {
    title: "never drops an allow for an expressible ask",
    sources: { user: perms({ allow: ["Bash(git push *)"], ask: ["Bash(git push --force *)"] }) },
    allow: ["Bash(git push *)"],
    ask: ["Bash(git push --force *)"],
    hides: ["narrowed by"],
  },
  {
    title: "drops a user allow for a project ask",
    sources: { user: perms({ allow: ["Bash(git push *)"] }), project: perms({ ask: [FORCE] }) },
    allow: [],
    shows: [narrowedLine("Bash(git push *)", "user", FORCE)],
  },
  {
    title: "drops a profile allow too",
    sources: {
      user: perms({ ask: [FORCE] }),
      local: perms({ allow: ["Bash(git push *)", "Bash(npm test)"] }),
    },
    profile: ["Bash(npm test)"],
  },
  {
    title: "drops no allow in the worked example",
    sources: {
      project: perms({
        allow: ["Bash(npm run check)", "Bash(npm run test *)"],
        ask: [FORCE, "Bash(git push * -f)"],
      }),
    },
    profile: ["Bash(npm run check)", "Bash(npm run test *)"],
  },
];

/** The write plans checked by one table test: routing, conversion, asks and narrowing. */
export const WRITE_CASES: WriteCase[] = [...ROUTING, ...CONVERSION, ...ASKS, ...NARROWING];

/** The allows of the default profile, as write and add build it. */
export const PROFILE = (allow: string[]) => ({
  "claude-mode-gate": {
    description: "Rules from claude-mode-gate's Claude Code settings",
    delegable: true,
    allow,
  },
});

/** A user profile already in the file, which add must leave as it is. */
export const OTHER_PROFILE = { description: "Mine", allow: ["Grep"] };

/** A small existing config for the add cases. */
export const OLD = { baseline: { allow: ["Read"] } };

/** A repo allow, so add has a profile to write. */
export const LOCAL: Sources = { local: perms({ allow: ["Bash(npm test)"] }) };

// An add to the old file from the given sources: the whole file it writes and the lines it shows.
interface AddCase {
  title: string;
  old: unknown;
  sources: Sources;
  file: unknown;
  shows?: string[];
}

/** The add plans checked by one table test. */
export const ADD_CASES: AddCase[] = [
  {
    title: "adds the repo profile and leaves the rest untouched",
    old: OLD,
    sources: LOCAL,
    file: { ...OLD, profiles: PROFILE(["Bash(npm test)"]) },
  },
  {
    title: "appends a project ask to baseline.ask",
    old: OLD,
    sources: { project: perms({ ask: ["Bash(git push --force *)"] }) },
    file: { baseline: { allow: ["Read"], ask: ["Bash(git push --force *)"] } },
  },
  {
    title: "appends a user ask after the existing ones",
    old: { baseline: { ask: ["Bash(a)"] } },
    sources: { user: perms({ ask: ["Bash(b)"] }) },
    file: { baseline: { ask: ["Bash(a)", "Bash(b)"] } },
  },
  {
    title: "does not append an ask the file holds in another spelling",
    old: { baseline: { ask: ["Bash(git push:*)"] } },
    sources: { ...LOCAL, user: perms({ ask: ["Bash(git push *)"] }) },
    file: { baseline: { ask: ["Bash(git push:*)"] }, profiles: PROFILE(["Bash(npm test)"]) },
  },
  {
    title: "removes an existing allow with the same pattern as a new ask and lists it",
    old: { baseline: { allow: ["Bash(git push:*)", "Read"] } },
    sources: { user: perms({ ask: ["Bash(git push *)"] }) },
    file: { baseline: { allow: ["Read"], ask: ["Bash(git push *)"] } },
    shows: ["Removed from baseline.allow: Bash(git push:*) (an imported ask has the same pattern)"],
  },
  {
    title: "does not repeat an existing baseline allow in the profile",
    old: OLD,
    sources: { local: perms({ allow: ["Read", "Grep"] }) },
    file: { ...OLD, profiles: PROFILE(["Grep"]) },
  },
  {
    title: "does not put an existing baseline ask into the profile",
    old: { baseline: { ask: ["Bash(npm publish)"] } },
    sources: { local: perms({ allow: ["Bash(npm publish)", "Bash(npm test)"] }) },
    file: { baseline: { ask: ["Bash(npm publish)"] }, profiles: PROFILE(["Bash(npm test)"]) },
    shows: ["- Bash(npm publish) (local): same pattern as ask Bash(npm publish)"],
  },
  {
    title: "drops a new profile allow an inexpressible user ask narrows and lists it",
    old: OLD,
    sources: {
      user: perms({ ask: [FORCE] }),
      local: perms({ allow: ["Bash(git push *)", "Bash(npm test)"] }),
    },
    file: { ...OLD, profiles: PROFILE(["Bash(npm test)"]) },
    shows: [narrowedLine("Bash(git push *)", "local", FORCE)],
  },
  {
    title: "keeps an existing allow an inexpressible ask narrows and warns",
    old: { baseline: { allow: ["Bash(git push *)"] } },
    sources: { ...LOCAL, user: perms({ ask: [FORCE] }) },
    file: { baseline: { allow: ["Bash(git push *)"] }, profiles: PROFILE(["Bash(npm test)"]) },
    shows: [`existing allow Bash(git push *) is narrowed by ${FORCE}`],
  },
  {
    title: "writes the old file plus the additions minus the removed allows",
    old: {
      logDir: "logs",
      baseline: { allow: ["Read", "Bash(git push:*)"], ask: ["Bash(a)"], deny: ["Bash(rm *)"] },
      profiles: { mine: OTHER_PROFILE },
    },
    sources: { ...LOCAL, user: perms({ ask: ["Bash(git push *)", "Bash(rm *)", "Bash(a)"] }) },
    file: {
      logDir: "logs",
      baseline: { allow: ["Read"], ask: ["Bash(a)", "Bash(git push *)"], deny: ["Bash(rm *)"] },
      profiles: { mine: OTHER_PROFILE, ...PROFILE(["Bash(npm test)"]) },
    },
  },
];
