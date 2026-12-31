# SlateKB MCP Server

[![slatekb/mcp MCP server](https://glama.ai/mcp/servers/slatekb/mcp/badges/score.svg)](https://glama.ai/mcp/servers/slatekb/mcp)
[![SlateKB MCP connector](https://glama.ai/mcp/connectors/com.slatekb/slatekb/badges/score.svg)](https://glama.ai/mcp/connectors/com.slatekb/slatekb)

**Verdict-tracked persistent memory MCP server** for Claude Code, Cursor, Codex, and Gemini CLI, with zero external npm dependencies.

Every stored note returns an explicit lifecycle verdict:
- **`valid`**: active decision, standing rule, or current fact (trust it)
- **`stale`**: timed status fact whose `expires_in` TTL elapsed (re-verify before relying)
- **`superseded`**: retired fact replaced by a newer entry (follow `superseded_by`)

Run it **100% locally** out of the box (SQLite + FTS5 BM25 via Node's built-in `node:sqlite`, zero account or network required), or connect to **[SlateKB Cloud](https://slatekb.com)** when you want cross-machine sync, team workspaces, OAuth 2.1, Live Apps, page-grounded PDFs, and public MCP Hubs.

## Tools Included (9 MCP Tools)

| Tool | Purpose |
| :--- | :--- |
| `kb_recall` | BM25 full-text search with `project`, `tags`, and `include_stale` filters; returns `valid`/`stale`/`superseded` verdicts |
| `kb_about` | File- and directory-path recall (exact, child, or parent path rules) |
| `kb_remember` | Store an entry with `tags`, `paths`, optional TTL (`expires_in`), and optional atomic `supersedes` |
| `kb_supersede` | Atomically retire an outdated entry and point `superseded_by` to its replacement |
| `kb_get` | Fetch full entry details and current verdict by numeric ID |
| `kb_list` | List recent entries filtered by `project`, `tag`, or `verdict` |
| `kb_forget` | Permanently delete an entry by ID |
| `kb_stats` | Counts of total, valid, stale, and superseded entries |
| `kb_health` | Health check and storage mode status |

## Quick Start: Local-First Mode (Zero Account, Zero Dependencies)

Requires `Node >= 22.5` (uses built-in `node:sqlite` + FTS5). Stores data locally at `~/.slatekb/local.db` (override with `--db <path>` or `SLATEKB_DB_PATH`).

### Claude Code
```bash
claude mcp add slatekb -- npx -y slatekb-mcp
```

### Cursor (`.cursor/mcp.json`) / Claude Desktop
```json
{
  "mcpServers": {
    "slatekb": {
      "command": "npx",
      "args": ["-y", "slatekb-mcp"]
    }
  }
}
```

### Docker
```bash
docker build -t slatekb-mcp .
docker run -i --rm -v slatekb-data:/data -e SLATEKB_DB_PATH=/data/local.db slatekb-mcp
```

## Hosted SlateKB Cloud & Public Read-Only Hubs (Optional)

Need multi-machine sync across Claude Code, Cursor, Codex, and Gemini, team workspaces, Live Apps, page-grounded PDFs, or public publications? Connect directly over Streamable HTTP MCP:

```bash
# Personal or team workspace (OAuth 2.1 PKCE)
claude mcp add --transport http slatekb https://slatekb.com/mcp

# Try live public read-only knowledge hubs in 5 seconds (no sign-up)
claude mcp add --transport http slatekb-aideepdive https://hub.slatekb.com/aideepdive/mcp
claude mcp add --transport http slatekb-linux https://hub.slatekb.com/linux/mcp
```

For stdio-only clients connecting to hosted SlateKB, set `SLATEKB_TOKEN` (from [slatekb.com/settings](https://slatekb.com/settings)):

```json
{
  "mcpServers": {
    "slatekb": {
      "command": "npx",
      "args": ["-y", "slatekb-mcp"],
      "env": {
        "SLATEKB_TOKEN": "skb_your_scoped_api_key"
      }
    }
  }
}
```

Inspect the hosted remote endpoint via the [SlateKB Glama MCP Connector](https://glama.ai/mcp/connectors/com.slatekb/slatekb) and [Glama MCP Inspector](https://glama.ai/mcp/inspector).

## Agent Rule Templates

Drop-in instruction snippets in [`rules/`](./rules/):
- [`rules/CLAUDE.md`](./rules/CLAUDE.md)
- [`rules/AGENTS.md`](./rules/AGENTS.md)
- [`rules/cursor-slatekb.mdc`](./rules/cursor-slatekb.mdc)
- [`rules/GEMINI.md`](./rules/GEMINI.md)

## Benchmark & Optional CLI

- Reproducible 24-scenario stale-memory benchmark (100% verdict-tracked vs 25% naive RAG): [`github.com/slatekb/stale-memory-bench`](https://github.com/slatekb/stale-memory-bench)
- Optional native `kb` CLI: `curl -fsSL https://slatekb.com/install.sh | sh` (or `brew install slatekb/tap/kb`)

## Tests

```bash
npm test
```
