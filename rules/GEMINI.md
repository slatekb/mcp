## Shared Knowledge Base (SlateKB)

Use the `slatekb` MCP tools (`kb_recall`, `kb_about`, `kb_remember`, `kb_supersede`) to share memory with Claude Code, Cursor, and Codex:

- At the start of non-trivial work, call `kb_recall` and `kb_about` and inspect each entry's `verdict` (`valid`, `stale`, `superseded`).
- Store standing rules with tag `rule`, and store current-state notes with `expires_in`.
- Supersede outdated entries instead of creating conflicting duplicates. Never write secret values into plain entries.
