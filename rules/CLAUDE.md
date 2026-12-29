## Shared Memory (SlateKB)

Use the `slatekb` MCP tools (`kb_recall`, `kb_about`, `kb_remember`, `kb_supersede`) so knowledge carries across sessions and coding agents:

- **Before non-trivial changes:** call `kb_recall` for the subsystem and `kb_about` for unfamiliar files. Check each hit's `verdict`:
  - `valid`: trust it
  - `stale`: re-verify before acting, then supersede it
  - `superseded`: follow `superseded_by`
- **Before asking the user:** search SlateKB first in case the decision is already recorded.
- **After solving a non-obvious issue:** store the root cause, exact error text, or decision with `kb_remember` (with `tags`, `project`, and `paths`). Never store secret values in plain entries.
- **When facts change:** call `kb_supersede` instead of appending a conflicting note.
