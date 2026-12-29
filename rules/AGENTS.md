## Shared Memory (SlateKB)

Use the `slatekb` MCP server (`kb_recall`, `kb_about`, `kb_remember`, `kb_supersede`) as shared project memory:

1. Query `kb_recall` and `kb_about <path>` before editing unfamiliar modules.
2. Obey entry verdicts: trust `valid`, re-verify `stale`, follow `superseded_by` on `superseded`.
3. Store non-obvious decisions, gotchas (with exact error text), and standing conventions using `kb_remember` with `tags`, `project`, and `paths`.
4. Tag standing rules with `rule`. Never store secret values in plain entries.
5. Supersede outdated entries with `kb_supersede` rather than leaving conflicting notes.
