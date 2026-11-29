# Step 4: the /gate-status text

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_4.md`) test-first. It builds on steps 1–3 in `plugin/hooks/commands.ts`. Use the mcp-workspace tools for every file and git operation. Write the failing tests, then the code, then run `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(commands): add the /gate-status text`.

## WHERE

- `plugin/hooks/config.ts`: add `export` to the `interface Issue` declaration (type-only). `issueLine` is its first user.
- `plugin/hooks/commands.ts`: `statusText` and `issueLine`.
- New `tests/commands-status.test.ts`.
- New `tests/fixtures/readme-gate-status.txt`, with no trailing newline:

  ```text
  Baseline: 3 allow, 1 ask, 1 deny rules
  Active profiles: git-write (Commit and push with git)
  Config: /home/me/.config/mode-gate/config.json (loaded)
  Warnings: none
  ```

  The fixture's `okResult` uses that baseline and `configPath`, and `gitWrite` has that description. If step 1's fixture differs, adjust it here.

## WHAT

```ts
export function statusText(gate: LoadedGate): string;
function issueLine(label: "Error" | "Warning", issue: Issue): string; // internal; tested through statusText
```

`statusText` takes no origin argument, because `/gate-status` gives the same output for every origin.

## ALGORITHM

```text
r = gate.config
baseline = notSetUp(r) ? "Baseline: none (not set up — run /gate-setup)"
         : !r.ok ? "Baseline: empty (config failed)" : `Baseline: ${a} allow, ${b} ask, ${c} deny rules`
active = gate.active empty ? "none" : each `${n} (${description, or "not defined"})` joined ", "
config = `Config: ${r.configPath ?? "unknown path"} (${notSetUp ? "not set up — run /gate-setup" : ok ? "loaded" : "failed"})`
lines(baseline, `Active profiles: ${active}`, config, ...errors as issueLine("Error"), ...warnings or "Warnings: none", logFailing ? "log: failing" : undefined)
```

`issueLine(label, i)` returns `${label}: ${i.source}: ${i.message}` when `i.path` is `""`, and `${label}: ${i.source} ${i.path}: ${i.message}` otherwise.

## DATA

- Descriptions come from `findProfile(r.config.profiles, name)` only when `r.ok` is true.
- The text never shows per-profile source files.

## Tests (tables)

- **Pinned output:** a loaded config with `git-write` active equals `tests/fixtures/readme-gate-status.txt`.
- **Active list:** several active profiles give `a (<desc>), b (<desc>)`; none active gives `Active profiles: none`.
- **Undefined name:** an active name the config does not define shows as `<name> (not defined)`.
- **Failed config:** `Baseline: empty (config failed)` and `Config: <path> (failed)`, followed by `Error:` lines; with `configPath` undefined, `Config: unknown path (failed)`.
- **Not set up:** both not-set-up lines.
- **Issue lines:** a warning with a path, a file-level error with an empty path, and a `MODE_GATE_PROFILES` unknown-name warning (`source` `env`).
- **Log flag:** `logFailing` true adds `log: failing` as the last line; unset or false adds nothing.

## Checks

- Coverage stays at 95% on `commands.ts`.
- `npm run check` passes.
