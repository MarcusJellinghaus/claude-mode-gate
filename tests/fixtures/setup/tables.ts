import {
  ARG_ON_NON_BASH,
  METACHARACTER_WARNING,
  OVER_BROAD_ERROR,
  OVER_BROAD_WARNING,
  STAR_POSITION,
} from "../../../plugin/hooks/config";

// The session root and the profile name /gate-setup derives from it.
export const ROOT_NAMES: [string, string][] = [
  ["C:\\", "project"],
  ["C:/", "project"],
  ["/", "project"],
  ["/a/claude-mode-gate/", "claude-mode-gate"],
  ["C:\\a\\claude-mode-gate\\", "claude-mode-gate"],
  ["/a/claude-mode-gate_5", "claude-mode-gate-5"],
  ["/a/all", "project-all"],
  ["/a/5x", "project-5x"],
  ["/a/git-write", "project-git-write"],
];

// An allow the validator rejects, and its message.
export const LEFT_OUT_ALLOWS: [string, string][] = [
  ["Edit(src/**)", ARG_ON_NON_BASH],
  ["Bash(git*)", STAR_POSITION],
  ["Bash", OVER_BROAD_ERROR],
  ["Bash(*)", OVER_BROAD_ERROR],
  ["*", OVER_BROAD_ERROR],
];

// An allow the validator only warns on, and its warning.
export const WARNED_ALLOWS: [string, string][] = [
  ["mcp__s", OVER_BROAD_WARNING],
  ["Bash(a && b)", METACHARACTER_WARNING],
  ["Frobnicate", "unknown tool `Frobnicate`"],
];
