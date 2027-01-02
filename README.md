# SlateKB MCP Server

[![slatekb/mcp MCP server](https://glama.ai/mcp/servers/slatekb/mcp/badges/score.svg)](https://glama.ai/mcp/servers/slatekb/mcp)
[![SlateKB MCP connector](https://glama.ai/mcp/connectors/com.slatekb/slatekb/badges/score.svg)](https://glama.ai/mcp/connectors/com.slatekb/slatekb)

**Safe, verdict-tracked shared memory MCP server** for Claude Code, Cursor, Codex, ChatGPT, and Gemini CLI, with zero external npm dependencies.

Every stored note returns an explicit lifecycle verdict:
- **`valid`**: active decision, standing rule, or current fact (trust it)
- **`stale`**: timed status fact whose `expires_in` TTL elapsed (re-verify before relying)
- **`superseded`**: retired fact replaced by a newer entry (follow `superseded_by`)

Run it **100% locally** out of the box (SQLite + FTS5 BM25 via Node's built-in `node:sqlite`, zero account or network required), or connect to **[SlateKB Cloud](https://slatekb.com)** (free for individuals and teams) for cross-agent sync, clean vs. untrusted memory isolation, fail-closed sink protection, anomaly alerts, snapshots and rollback, live dashboards, and page-searchable PDFs.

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

## Hosted SlateKB Cloud (Free for Individuals & Teams)

Need safe shared memory across Claude Code, Cursor, Codex, ChatGPT, and Gemini, clean vs. untrusted isolation, fail-closed tool-call sink gating, Merkle-pinned snapshots and rollback, team workspaces, live dashboards, or page-searchable PDFs? Connect directly over Streamable HTTP MCP:

```bash
# Personal or team workspace (OAuth 2.1 PKCE)
claude mcp add --transport http slatekb https://slatekb.com/mcp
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

## Local Agent Scanner & Protection CLI (`kb`)

Audit your repo's `CLAUDE.md`, `AGENTS.md`, Cursor rules, hooks, and MCP configs offline with zero account required, or install the fail-closed Claude Code sink-gate hook in one command:

```bash
curl -fsSL https://slatekb.com/install.sh | sh   # or: brew install slatekb/tap/kb
kb scan .
kb protect --claude
```

See [`github.com/slatekb/cli`](https://github.com/slatekb/cli) for the full CLI, OWASP ASI06 / MITRE AML.T0080 reference monitor controls (`kb policy`, `kb snapshot`, `kb rollback`, `kb anomalies`, `kb segment-schema`, `kb verify-log`), and pre-commit / SARIF CI integration.

## Agent Rule Templates

Drop-in instruction snippets in [`rules/`](./rules/):
- [`rules/CLAUDE.md`](./rules/CLAUDE.md)
- [`rules/AGENTS.md`](./rules/AGENTS.md)
- [`rules/cursor-slatekb.mdc`](./rules/cursor-slatekb.mdc)
- [`rules/GEMINI.md`](./rules/GEMINI.md)

## Benchmarks

- Stale-memory benchmark (100% verdict-tracked vs. 29.2% dense RAG top-1): [`github.com/slatekb/stale-memory-bench`](https://github.com/slatekb/stale-memory-bench)
- OWASP ASI06 / MITRE AML.T0080 memory-poisoning benchmark: [`github.com/slatekb/asi06-bench`](https://github.com/slatekb/asi06-bench)

## Tests

```bash
npm test
```
