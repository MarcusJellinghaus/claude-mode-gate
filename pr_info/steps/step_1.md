# Step 1: Band (probe first), `log-format.ts` and its gates

## LLM prompt

> Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_1.md`. Implement only this step, test first. Create `plugin/hooks/log-format.ts` with `bandText`, wire the `ui.render` band in `plugin/hooks/register.ts`, add the module's gates (dependency-cruiser, repo-structure row, coverage, `.claude/CLAUDE.md`) and update the docs listed below. The first kit row is the redraw probe: if it cannot pass, write one line to `pr_info/.blocked.txt` and stop. Finish in this order: `npm run format`, `npm run check`, one `git_commit` with explicit `paths`, `git_push`, then the floor check below with `check_branch_status`.

## Acceptance criteria covered

- The first kit row probes that a mounted `AbovePrompt` redraws on a state write.
- With profiles active the band reads `mode-gate: baseline + <names>` in switch-on order, and it redraws after `/gate-on` and `/gate-off` without an invalidate call.
- The baseline, config-invalid, not-set-up and version-suffix texts.
- After `session.end` the band shows the neutral text; after a lazy load that fails it reads `(config invalid)`.
- The band draws only in the mod's own `AbovePrompt` slot and passes with `next(e)` while `hasSurvey` is true.
- `log-format.ts` gates: purity, doc comments, coverage, dependency-cruiser rules, repo-structure row, `.claude/CLAUDE.md`.
- The floor (2.1.326) has `AbovePrompt`: the `floor-checks` CI job is green (see "Floor check").

## WHERE

- New: `plugin/hooks/log-format.ts`, `tests/log-format.test.ts`.
- Modified:
  - `plugin/hooks/register.ts` and `plugin/tests/gate.test.ts` (kit rows at the top of the file, probe first).
  - `.dependency-cruiser.cjs`, `tests/repo-structure.test.ts`, `vitest.config.ts`, `.claude/CLAUDE.md`.
  - `README.md`, `CHANGELOG.md`, `docs/design.md`, `docs/architecture/architecture.md`.

## WHAT

```ts
// plugin/hooks/log-format.ts
/** The band line above the prompt: the rule sets in force, so a forgotten profile stays visible. */
export function bandText(input: {
  config: "unset" | "notSetUp" | "failed" | "ok";
  active: readonly string[];
  versionOk: boolean | undefined;
}): string;
```

Add the header comment `// Pure: no `$`, no I/O.` to the new file. It has no imports yet; step 4 adds `import type` from `./policy`.

In `register.ts`:

```ts
// Maps the stored gate to the band's plain input; ui.render cannot write state, so no lazy load.
function bandInput(g: GateState | undefined): Parameters<typeof bandText>[0];

on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => { ... });  // no .catch
```

## HOW

- Import `bandText` from `./log-format` in `register.ts`.
- Leave the matcher's `plugin` key out: the default scopes the hook to the mod's own per-plugin slot. Use `"mode-gate"` and `"gate"` only through `GATE_REF`.
- If `{ component: "AbovePrompt" }` does not narrow `e.props`, add `if (e.component !== "AbovePrompt") return next(e);`.
- Draw with `$.ui.resolve(e).Text({ children: text })`; `register.ts` stays `.ts`.
- `ui.render` is not a gating hook: no `.catch`, and `check:catch` does not require one.

## ALGORITHM

```text
bandText:
  base = unset    -> "mode-gate: config not loaded yet"
         notSetUp -> "mode-gate: not set up — run /gate-setup"
         failed   -> "mode-gate: baseline (config invalid)"
         ok       -> active empty ? "mode-gate: baseline" : "mode-gate: baseline + " + active.join(", ")
  return versionOk === true ? base : base + " (version check failed)"

bandInput(g): c = g?.config
  config = c undefined ? "unset" : notSetUp(c) ? "notSetUp" : c.ok ? "ok" : "failed"
  return { config, active: g?.active ?? [], versionOk: g?.versionOk }

ui.render: if e.props.hasSurvey return next(e)
  { value } = await $.state.get(GATE_REF); return Text({ children: bandText(bandInput(value)) })
```

## DATA

- `bandText` returns one line of plain text.
- The hook returns one `Text` element, or `next(e)`'s result during a survey.

## Tests first

`tests/log-format.test.ts` (vitest): one table row per band state:

- unset
- not set up
- failed
- ok with none, one, and two profiles (order kept)
- each of those with `versionOk` `false` and `undefined` getting the ` (version check failed)` suffix

The unset row asserts the text contains no `baseline`, no `(config invalid)` and no `not set up`.

`plugin/tests/gate.test.ts`: kit rows. Mount with:

```ts
const BAND = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 5,
  bodyColumns: 80,
  scroll: { offset: 0, bodyRows: 5 },
  view: {},
};
const ui = await $.ui.mount({
  plugin: "mode-gate",
  surface: "terminal",
  component: "AbovePrompt",
  props: BAND,
});
```

Read the text with `(await ui.find({ type: "Text" }))?.text`, or `await ui.drawn()`.

1. **Probe, the first row of the file.**
   - Start the session, mount, and expect `mode-gate: baseline`.
   - `/gate-on git-write`: expect `mode-gate: baseline + git-write`.
   - `/gate-off git-write`: expect `mode-gate: baseline`.
   - No `$.ui.invalidate` anywhere.
   - If the drawing does not change after the state write, and neither `ui.drawn()` nor a fresh `find` shows it, write one line to `pr_info/.blocked.txt` naming the probe and stop.
2. **Two profiles in switch-on order:** define a second profile in the user file, switch on `b` then `a`, and expect `baseline + b, a`.
3. **Not set up:** `harness(on, { files: {} })` and a session start give `mode-gate: not set up — run /gate-setup`.
4. **Failed config:** `files: { [USER_CONFIG]: "{" }` and a session start give `mode-gate: baseline (config invalid)`.
5. **Version below the floor:** `version: { version: "2.1.300", base: "2.1.300" }` gives text that ends with ` (version check failed)`.
6. **After `session.end`:** a `read` returning a mutable `content` (start with `"{}"`), then start and `$.session.end(clear)`, show the neutral text (no `baseline`, no `(config invalid)`, no `not set up`). Set `content = "{"`, run `/gate-status` (lazy load), and the band then contains `(config invalid)`.
7. **Survey:** mount with `{ ...BAND, hasSurvey: true }` and find no Text containing `mode-gate:`.
8. **Own slot only:** start the session, mount `{ plugin: "other", surface: "terminal", component: "AbovePrompt", props: BAND }`, and find no Text containing `mode-gate:`. If the kit cannot mount a plugin that is not loaded, note that in the commit message and cover the criterion instead with the `mode-gate` mount of row 1 plus the matcher without a `plugin` key (the default scopes it to the mod's own slot).

`tests/repo-structure.test.ts`: add a row like the `assignment.ts` one, "keeps plugin/hooks/log-format.ts free of the `$` runtime and of runtime imports". It is outside the shared `it.each`.

## Gates and docs

- `.dependency-cruiser.cjs`: copy the two `assignment-*` rules as `log-format-imports-only-policy` (comment "log-format.ts is pure: it may import only types from policy.ts.", `to: { pathNot: "^plugin/hooks/policy\\.ts$" }`) and `log-format-imports-only-types` (`to: { dependencyTypesNot: ["type-only"] }`), with `from: { path: "^plugin/hooks/log-format\\.ts$" }`.
- `vitest.config.ts`: add `"plugin/hooks/log-format.ts"` to `coverage.include`.
- `.claude/CLAUDE.md`:
  - Add `log-format.ts` to the `test:coverage` row.
  - Add the architecture rule after the `assignment.ts` line: "`plugin/hooks/log-format.ts` is pure: it imports only types from `policy.ts` and uses no `$`. It holds the decision-log line, the bounded append, the `/gate-why` text and the band text."
- `docs/architecture/architecture.md`: a module-table row and the same rule line.
- `docs/design.md`:
  - Events table, `ui.render` row: "Draws the band in the mod's own `AbovePrompt` slot; passes with `next(e)` during a survey." Drop "keeps other mods' content".
  - Decision log section: add "the band prefix is `mode-gate:`" with the band text table.
- `README.md`: a short "Band" section with the five states and the version suffix.
- `CHANGELOG.md` under `## Unreleased`: "Band above the prompt shows the baseline and active profiles."

## Commit

`feat(band): show the active profiles above the prompt`

## Floor check (after the push)

This step is the first to use `AbovePrompt` (the `ui.render` hook) and `$.ui.mount` (the probe). The issue asks to confirm that the floor in `plugin.json` (2.1.326) has them.

1. After `git_push`, call `check_branch_status` with a `ci_timeout` long enough for the run to finish.
2. Wait for the `floor-checks` job. It is not a required check, so a green required set is not enough: read that job's own result.
3. If `floor-checks` is red because the floor lacks `AbovePrompt`, the `ui.render` matcher or `$.ui.mount`, write one line to `pr_info/.blocked.txt` naming the missing API and stop. Report it; do not work around it.
