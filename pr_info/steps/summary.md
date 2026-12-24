# Summary: Docs: Quick start, user guides and design split (#99)

## Goal

A new user installs the mod, sees that it runs and finds the config and the logs in a few minutes. Each behaviour is explained once for users (README.md, `docs/guide/`, SECURITY.md) and specified once for developers (`docs/design.md`, `docs/design/`). No doc file is over about 300 lines and about 3,000 words.

This is a docs-only change: no behaviour changes and no production code changes beyond comments that point at moved design sections.

## Architectural / design changes

The doc architecture changes from two long files to an entry point plus topic files, each topic with two homes:

| Reader            | Entry point      | Topic files                                                                                        |
| ----------------- | ---------------- | -------------------------------------------------------------------------------------------------- |
| Users             | `README.md`      | `docs/guide/configuration.md`, `commands.md`, `logging.md`, `subagents-headless.md`; `SECURITY.md` |
| Mod developers    | `README.md`      | `docs/guide/development.md`                                                                        |
| Developers/agents | `docs/design.md` | `docs/design/*.md` (the exact spec, moved unchanged)                                               |

- **`README.md`** becomes: what the mod is, a short overview (goals, status, minimum Claude Code version, auto and bypass mode out of scope), a Quick start and a `## Documentation` list of links. It restates no detail.
- **`docs/design.md`** keeps Summary, Goals and non-goals, Working principles, Later and Open items, plus a `## Spec files` index. `.claude/CLAUDE.md`'s "Read it first" still holds.
- **`docs/design/`** holds the detail sections, moved unchanged:

  | File                    | Sections of today's `docs/design.md`                              | Paired user doc                    |
  | ----------------------- | ----------------------------------------------------------------- | ---------------------------------- |
  | `concepts.md`           | Concepts, Where profiles live, Baseline, Decision order, Matching | `docs/guide/configuration.md`      |
  | `commands.md`           | Commands, Lifetimes                                               | `docs/guide/commands.md`           |
  | `subagents-headless.md` | Subagents, Headless runs, Permission modes                        | `docs/guide/subagents-headless.md` |
  | `protected-paths.md`    | Protected paths                                                   | `SECURITY.md`                      |
  | `logging.md`            | Decision log (band included, as on `main`)                        | `docs/guide/logging.md`            |
  | `security-model.md`     | Threat model, Failure, Security model (current order)             | `SECURITY.md`                      |
  | `code-structure.md`     | Code structure, Events, Repo layout, Testing                      | `docs/guide/development.md`        |
  | `assumptions.md`        | Assumptions with its probe subsections                            | –                                  |
  | `history.md`            | Prior art, Work plan                                              | –                                  |

- **SECURITY.md** becomes the home of README's "What it can reach" (with the scripts list), the path guards' reach and the known limits. README's copies go.
- **The docs-example test** (`tests/readme-examples.test.ts`) reads a list of (file, fixture) pairs and finds the scripts list and the metacharacter table in the file that holds them. A new fixture `tests/fixtures/readme-gate-status-native.txt` pins the native `/gate-status` text shown in the Quick start.
- **CI link check** (lychee) widens from `./*.md` to `./**/*.md` and excludes `pr_info`, so every doc and every moved anchor is checked on each branch push. The job name stays.

## Conventions every step follows

- **Move, don't copy.** When a section moves, the old copy goes in the same step, so no behaviour is described twice among the user docs.
- **Links follow the move.** In the same step, search the repo (`search_files`) for the old anchor (`#<anchor>`, `README.md#<anchor>`, `design.md#<anchor>`) and for its section name in plain text, and update every holder. Relative paths: from `docs/guide/` or `docs/design/` to the root is `../../`, to `docs/design.md` is `../design.md`.
- **Design text is unchanged.** Only links, headings and statements about where docs live (for example "copied in README.md") may change. Each design file starts with a distinct H1 (`# Design: <topic>`, so it never repeats a section heading) and the line `Part of the [design](../design.md).`; the section headings keep their text and level, so anchors keep their names.
- **Guides are plain.** Guides may be rewritten in plain language without changing behaviour; the design files are the reference. Drop a detail from the user docs only when a design file holds it; otherwise keep it in the user doc. Prefer a three-line example to a paragraph, and link to Claude Code's docs instead of repeating them.
- **Two homes link each other.** When a guide is written, its paired design file gets the line `Users: see [<guide title>](../guide/<file>.md).` under its H1, and the guide links to the design file.
- **Interim README.** Until step 10, each move replaces the README section with one bullet in a `## Documentation` list near the top of README.md.
- **Size check** for every doc a step writes: `check_file_size(max_lines=300)` and a word-count probe. Create `.scratch/probe_99_doc_size.mjs` with the code below, run `node .scratch/probe_99_doc_size.mjs`, then delete the probe:

  ```js
  import { existsSync, readdirSync, readFileSync } from "node:fs";
  const dirs = ["docs/guide", "docs/design"].filter((d) => existsSync(d));
  const files = ["README.md", "SECURITY.md", "docs/design.md"].concat(
    dirs.flatMap((d) =>
      readdirSync(d)
        .filter((f) => f.endsWith(".md"))
        .map((f) => `${d}/${f}`),
    ),
  );
  for (const f of files) {
    const t = readFileSync(f, "utf8");
    const lines = t.split("\n").length;
    const words = t.split(/\s+/).filter(Boolean).length;
    console.log(
      `${lines > 300 || words > 3000 ? "OVER" : "ok"} ${lines} lines, ${words} words: ${f}`,
    );
  }
  ```

## Files created or modified

Created:

- `docs/design/concepts.md`, `commands.md`, `subagents-headless.md`, `protected-paths.md`, `logging.md`, `security-model.md`, `code-structure.md`, `assumptions.md`, `history.md` (plus a split file only if a size fallback in step 2 applies)
- `docs/guide/configuration.md`, `commands.md`, `logging.md`, `subagents-headless.md`, `development.md`
- `tests/fixtures/readme-gate-status-native.txt`

Modified:

- `README.md`, `SECURITY.md`, `CHANGELOG.md` (one Unreleased entry; old entries unchanged)
- `docs/design.md`, `docs/mods-api-notes.md`, `docs/architecture/architecture.md`
- `.claude/CLAUDE.md`, `.claude/README.md`, `.claude/knowledge_base/planning_principles.md`
- `.github/workflows/ci.yml` (link-check args only)
- `tests/readme-examples.test.ts`, `tests/commands-status.test.ts`
- comments only: `plugin/hooks/policy.ts`, `plugin/hooks/builtin-profiles.ts`, `scripts/check-gating-catch.mjs`, `scripts/lay-types.mjs`

Unchanged: `docs/repo-settings.md`, all fixture names (`readme-*.txt`), every production behaviour.

## Steps

1. Widen the CI link check.
2. Split `docs/design.md` into `docs/design/`.
3. Generalise the docs-example test; add the native `/gate-status` fixture.
4. Logging guide.
5. Commands guide.
6. Subagents and headless guide.
7. Configuration guide.
8. SECURITY.md takes "What it can reach", the path guards and the known limits.
9. Development guide.
10. README overview and Quick start; CHANGELOG entry.
11. "Behaviour change updates README.md" becomes "README.md or the guide that describes it".
