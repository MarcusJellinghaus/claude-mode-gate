import { loadConfig } from "../../../plugin/hooks/config";
import type { LoadDeps, LoadResult } from "../../../plugin/hooks/config";
import type { SetupInput, SourceRead } from "../../../plugin/hooks/setup";
import { DEFAULT_CONFIG, fakeDeps } from "../../config-fixtures";

const HOME: LoadDeps["env"] = { HOME: "/home/u" };
const EMPTY_SOURCE: SourceRead = { value: {} };

const NOT_SET_UP: LoadResult = {
  ok: true,
  setUp: false,
  base: "native",
  config: {
    baseline: { name: "baseline", allow: [], ask: [], deny: [] },
    profiles: {},
    proposals: {},
    redirectHints: {},
  },
  configPath: DEFAULT_CONFIG,
  logDir: "/repo/logs",
  startProfiles: [],
  warnings: [],
};

// The real loader over fake files, with DEFAULT_CONFIG as the default config path.
export function loaded(
  files: Record<string, string>,
  env: LoadDeps["env"] = HOME,
): Promise<LoadResult> {
  return loadConfig(fakeDeps(files, { env }));
}

// The text of a user file that asks for native mode.
export const NATIVE_FILE = JSON.stringify({ base: "native" });

// The real loader over a native user file at DEFAULT_CONFIG.
export function nativeLoad(): Promise<LoadResult> {
  return loaded({ [DEFAULT_CONFIG]: NATIVE_FILE });
}

// A settings source whose `permissions` key holds the given value.
export function perms(permissions: unknown): SourceRead {
  return { value: { permissions } };
}

// All five settings sources read as empty objects, with the given ones replaced.
export function settings(overrides: Partial<SetupInput["settings"]> = {}): SetupInput["settings"] {
  return {
    user: EMPTY_SOURCE,
    policy: EMPTY_SOURCE,
    project: EMPTY_SOURCE,
    local: EMPTY_SOURCE,
    flag: EMPTY_SOURCE,
    ...overrides,
  };
}

// A preview from the prompt while not set up, with the given fields replaced.
export function input(overrides: Partial<SetupInput> = {}): SetupInput {
  return {
    args: "",
    originKind: "composer",
    load: NOT_SET_UP,
    fileText: undefined,
    settings: settings(),
    root: "/work/claude-mode-gate",
    ...overrides,
  };
}
