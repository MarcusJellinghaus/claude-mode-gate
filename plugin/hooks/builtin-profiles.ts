/**
 * The one shipped profile, keyed by name. Commit is `-m` only and push is exact-only:
 * see docs/design/concepts.md, "Baseline". No `as const`: loadConfig's default needs mutable lists.
 */
export const builtinProfiles = {
  "git-write": {
    description: "Commit and push with git",
    delegable: true,
    allow: [
      "Bash(git add *)",
      "Bash(git commit -m *)",
      "Bash(git checkout -b *)",
      "Bash(git push)",
    ],
    ask: [],
    deny: [],
  },
};
