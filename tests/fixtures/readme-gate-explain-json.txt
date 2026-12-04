verdict: deny
source: guard
rule: -
profile: -
message: mode-gate: .claude/settings*.json is protected: Claude Code settings can run hooks
chain:
  2 deny .claude/settings*.json is protected: Claude Code settings can run hooks
notes: -