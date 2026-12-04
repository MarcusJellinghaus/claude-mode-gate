# Step 12: wiring, harness, kit rows, command pins, README and CHANGELOG

## LLM prompt

> Read `pr_info/steps/summary.md`, then `pr_info/steps/step_12.md`, and implement step 12 only.
> TDD:
>
> 1. Extend `plugin/tests/harness.ts`.
> 2. Write the kit rows and update the command pins in `plugin/tests/gate.test.ts`, and see them fail with `npm run plugin:test`.
> 3. Wire `plugin/hooks/register.ts`.
>
> `/gate-setup` now exists for users, so update `README.md` and `CHANGELOG.md` in the same commit.
> If a `{ deny }` answer from the harness `settings.read` hook does not make `$.settings.read` reject in the mod, write one line to `pr_info/.blocked.txt` and stop.
> Then run `npm run format`, `npm run check` and `git_commit` with `paths`, then `git_push`.
> Commit message: `feat(hooks): register /gate-setup`.

## WHERE

- `plugin/hooks/register.ts`
- `plugin/hooks/setup.ts` (add the `RELOAD_FAILED` export; `register.ts` is its first importer)
- `plugin/tests/harness.ts`
- `plugin/tests/gate.test.ts`
- `README.md`, `CHANGELOG.md`

## WHAT

`setup.ts`:

```ts
/** Shown when the file was written but the reload into the session failed. */
export const RELOAD_FAILED = "mode-gate: file written, reload failed: run /clear or /gate-status";
```

`register.ts`:

```ts
// appended to COMMANDS, after gate-explain; no `immediate`
{ name: "gate-setup", description: "Build a starter config from your Claude Code permission rules", argumentHint: "[write|add] [name]" }

async function readSource($: EngineInterface, source: SettingsSource): Promise<SourceRead>;   // never rejects
async function readSettings($: EngineInterface): Promise<SetupInput["settings"]>;            // five literal keys
async function reloadAfterWrite($: EngineInterface, shown: CommandRunResult): Promise<CommandRunResult>;
```

`harness.ts`:

```ts
settings?: Readonly<Partial<Record<SettingsSource, Settings>>> | null;   // was "project" | "local"
// Sources whose settings.read is answered with { deny }, so the mod's read rejects.
rejectSettings?: readonly SettingsSource[];
```

## ALGORITHM (handler)

```text
deps = await loadDeps($); texts = new Map()
load = await loadConfig({ ...deps, readFile: async p => { t = await deps.readFile(p); texts.set(p, t); return t } })
r = runSetup({ args: e.args, originKind: e.origin.kind, load, fileText: load.configPath && texts.get(load.configPath), settings: await readSettings($), root: deps.cwd })
shown = { text: r.text, exitCode: r.exitCode, isTextDisplayOnly: true }
if !r.write -> return shown
await $.fs.write(r.write.path, r.write.text); return reloadAfterWrite($, shown)
```

`reloadAfterWrite`:

```text
try { config = await loadConfig(await loadDeps($)); await transact($, g => ({ gate: replaceConfig(g, config), message: "" })); return shown }
catch { return { text: RELOAD_FAILED + "\n" + shown.text, exitCode: 1, isTextDisplayOnly: true } }
```

## HOW

- **Registration:**
  - `on("command.run", { command: "gate-setup" }, …).catch(() => ({ text: failureText("gate-setup"), exitCode: 1, isTextDisplayOnly: true }))`;
  - the `.catch` follows the closing parenthesis directly, as `check:catch` requires;
  - no prose strings in `register.ts`: the texts come from `setup.ts` (`RELOAD_FAILED`) and `commands.ts` (`failureText`);
  - `"mode-gate"` and `"gate"` stay only in `GATE_REF`.
- **`readSettings`:** returns `{ user: await readSource($, "user"), policy: …, project: …, local: …, flag: … }` with literal keys. `readSource` wraps `$.settings.read({ source })` in try/catch and returns `{ error: e instanceof Error ? e.message : String(e) }` on failure.
- **Imports:** `RELOAD_FAILED`, `runSetup` and the `SourceRead` and `SetupInput` types from `./setup`; `replaceConfig` from `./commands`; the `CommandRunResult` and `SettingsSource` types from `claude-code`.
- **Harness:** in the `settings.read` hook, a source in `rejectSettings` answers `{ deny: "test: settings refused" }`; anything else answers as today (`{ value: settings.get(source) ?? {} }`). Existing tests keep `settings: null`.

## Kit tests (`plugin/tests/gate.test.ts`, harness options only, no direct `on(...)`)

**Command pins:**

- `NAMES` and `hinted` end with `"gate-setup"`;
- the `startLoads` loop expects `toHaveLength(7)`;
- the test is renamed "session.start registers the seven commands, all but gate-setup immediate". Its loop expects `immediate` to be `true` for every command except `gate-setup` (`undefined`).

**New rows:**

| Test                                                  | Setup                                                                                                     | Expectation                                                                                                                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `write` from the composer writes, reloads and redraws | `files: {}`, `settings: { local: { permissions: { allow: ["Bash(npm run check)"] } } }`; mount the band   | band "not set up" before; after `write`: `h.file(USER_CONFIG)` set, `result.text` contains it, `isTextDisplayOnly` true, `exitCode` 0, band `mode-gate: baseline`, `h.gate()?.config` set up |
| `add` from the composer adds the profile              | `files: { [USER_CONFIG]: "{}" }`, same `local` allow                                                      | the file has `profiles["x"]` after `add x`; `h.gate()?.config` holds profile `x`                                                                                                             |
| `write` from a plugin origin is refused               | `{ ...run("gate-setup", "write"), origin: { kind: "plugin", name: "x" } }`                                | `exitCode` 1, no `fs.write` in `h.log`                                                                                                                                                       |
| the preview reads all five sources                    | `settings` for `user`, `policy`, `project`, `local`, `flag` (a `{ value }` per source; `{}` where absent) | `h.log` has `settings.read` for each; the text shows the `user` rule in the baseline, the `local` rule in the profile, and the `flag` note; no `fs.write`                                    |
| a rejected `user` read shows the error                | `rejectSettings: ["user"]`                                                                                | preview `exitCode` 1, error text, no `fs.write`                                                                                                                                              |
| reload failed after the write                         | `files: {}`, `stateDeny: (g) => g.config?.ok === true && g.config.setUp`                                  | file written; text starts with `RELOAD_FAILED`; `exitCode` 1                                                                                                                                 |
| the `.catch` text                                     | `root: null`                                                                                              | `mode-gate: /gate-setup failed, nothing changed.`, `exitCode` 1, `isTextDisplayOnly` true, no `fs.write`                                                                                     |

The regression rows of Drafts 04, 05, 07, 08 and 12 must stay green unchanged: the not-set-up band, `/gate-status`, `/gate-check`, `/gate-on`, `/gate-off`, `/gate-why` and `/gate-explain`, and "with no config file, a Bash call Claude Code allows stays allowed".

## README and CHANGELOG

- **README:** add `/gate-setup [write|add] [name]` to Commands, with a short setup section. It covers:
  - the preview, `write` and `add [name]`, and numbered clones sharing one profile;
  - where each scope's rules go;
  - that imported asks are the mod's own asks and become denies in headless and SDK runs;
  - the remaining ask gaps (asks added later, `flag` asks, plugin rules, other mods);
  - `MODE_GATE_PROFILES=<profile>` for headless runs (mcp-coder, Jenkins);
  - the `MODE_GATE_CONFIG` workaround: unset it, run `/gate-setup write`, move the file;
  - that `add` rewrites the file's formatting.

  Change Goals line 122 to "started from your Claude Code allow and ask rules".

- **CHANGELOG:** one bullet under Unreleased.

## DATA

The handler returns a `CommandRunResult`: `{ text, exitCode, isTextDisplayOnly: true }`.
