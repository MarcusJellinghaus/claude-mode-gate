import type { SetupInput } from "../../../plugin/hooks/setup";
import { perms } from "./inputs";

export const EXAMPLES_URL =
  "https://github.com/MarcusJellinghaus/claude-mode-gate/blob/main/examples/config.json";
export const LEFT_OUT_MEANING =
  "A left-out Bash rule asks (denied in subagents and headless runs); a left-out rule for another tool keeps Claude Code's own verdict.";
export const ASK_GAPS = "Claude Code asks added after setup and `flag` asks are not imported";
export const LOCAL_SETTINGS =
  'Most everyday allows ("don\'t ask again") are saved in local settings, so they land in the project profile.';
export const SUBAGENT_NOTE = "mode-gate-profiles: claude-mode-gate";
export const NO_BASH_ALLOW = "No Bash allow in the baseline: every Bash call will ask.";
export const ISSUES_HINT = "`issues` profile";

// A trimmed copy of this repo's .claude/settings.json permissions.
export const WORKED_EXAMPLE: Partial<SetupInput["settings"]> = {
  project: perms({
    allow: [
      "Bash(npm run check)",
      "Bash(npm run test -- *)",
      "Bash(python tools/jenkins_watch.py *)",
      "mcp__mcp-workspace__read_file",
      "mcp__mcp-workspace__git",
      "WebFetch(domain:*)",
      "mcp__obsidian-wiki__obsidian_read_note",
      "Skill(rebase)",
    ],
    ask: [
      "Bash(git push --force *)",
      "Bash(git push -f *)",
      "Bash(git push * --force)",
      "Bash(git push * -f)",
    ],
  }),
};

export const WORKED_PROFILE = [
  "Bash(npm run check)",
  "Bash(npm run test -- *)",
  "Bash(python tools/jenkins_watch.py *)",
  "mcp__mcp-workspace__read_file",
  "mcp__mcp-workspace__git",
  "mcp__obsidian-wiki__obsidian_read_note",
];
