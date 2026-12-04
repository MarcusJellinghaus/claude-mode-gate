// The engine's contract for $.state key `gate`. It must be self-contained (no import),
// so it copies GateState and the types it carries from hooks/. Code imports the
// originals; tests/commands-types.test.ts fails when this copy differs from them.
export type ModeGateRule =
  | { tool: string; kind: "whole"; raw: string }
  | { tool: "Bash"; kind: "exact" | "prefix"; arg: string; raw: string };

export interface ModeGateRuleSet {
  name: string;
  allow: ModeGateRule[];
  ask: ModeGateRule[];
  deny: ModeGateRule[];
}

export interface ModeGateProfile extends ModeGateRuleSet {
  description: string;
  delegable: boolean;
}

export interface ModeGateIssue {
  severity: "error" | "warning";
  source: "builtin" | "user" | "project" | "env";
  path: string;
  message: string;
}

export interface ModeGateConfig {
  baseline: ModeGateRuleSet;
  profiles: Record<string, ModeGateProfile>;
  proposals: Record<string, ModeGateProfile>;
  redirectHints: Record<string, string>;
}

export type ModeGateLoadResult =
  | {
      ok: true;
      setUp: true;
      config: ModeGateConfig;
      configPath?: string;
      logDir: string;
      startProfiles: string[];
      warnings: ModeGateIssue[];
    }
  | {
      ok: true;
      setUp: false;
      config: ModeGateConfig;
      configPath: string;
      logDir: string;
      startProfiles: [];
      warnings: ModeGateIssue[];
    }
  | {
      ok: false;
      errors: ModeGateIssue[];
      baseline: ModeGateRuleSet;
      configPath?: string;
      logDir: string;
      startProfiles: [];
      warnings: ModeGateIssue[];
    };

export interface ModeGateState {
  config?: ModeGateLoadResult;
  active: string[];
  started: boolean;
  headless?: boolean;
  logFailing?: boolean;
  seenIds?: string[];
  assignments?: Record<string, { parent: string; profiles: string[] }>;
  pending?: Record<string, { requested: string[]; caller: string }>;
  versionOk?: boolean;
}

declare module "claude-code" {
  interface PluginState {
    "mode-gate": { gate: ModeGateState };
  }
}
