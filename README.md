# SlateKB MCP & Agent Toolkit

[![slatekb/mcp MCP server](https://glama.ai/mcp/servers/slatekb/mcp/badges/score.svg)](https://glama.ai/mcp/servers/slatekb/mcp)
[![SlateKB MCP connector](https://glama.ai/mcp/connectors/com.slatekb/slatekb/badges/score.svg)](https://glama.ai/mcp/connectors/com.slatekb/slatekb)

Shared, deterministic memory across Claude Code, Cursor, Codex, and Gemini CLI over remote MCP (`https://slatekb.com/mcp`).

Inspect tools, schema health, and test the remote endpoint online via the [SlateKB Glama MCP Connector listing](https://glama.ai/mcp/connectors/com.slatekb/slatekb) and [Glama MCP Inspector](https://glama.ai/mcp/inspector).

This repository contains:
- **Native remote MCP setup** for Claude Code, Cursor, Codex, and Gemini CLI (OAuth 2.1 PKCE or scoped Bearer token)
- **Zero-dependency stdio-to-HTTP bridge** (`bin/slatekb-mcp.mjs` / `slatekb-mcp` on npm) for stdio-only MCP clients
- **Drop-in rule templates** (`rules/`) so every agent recalls before guessing and supersedes stale notes instead of appending conflicts

## Quick Start (Native Remote MCP)

Most modern clients connect directly to `https://slatekb.com/mcp` with no local proxy required.

### Try Live Public Endpoints (No Sign-Up)

Want to test SlateKB over Streamable HTTP in 5 seconds without creating an account? Connect any MCP client to these public read-only knowledge bases:

- **AI Deep Dive** ([hub.slatekb.com/aideepdive](https://hub.slatekb.com/aideepdive)): `https://hub.slatekb.com/aideepdive/mcp`
- **Linux Kernel & Systems** ([hub.slatekb.com/linux](https://hub.slatekb.com/linux)): `https://hub.slatekb.com/linux/mcp`

```bash
claude mcp add --transport http slatekb-aideepdive https://hub.slatekb.com/aideepdive/mcp
claude mcp add --transport http slatekb-linux https://hub.slatekb.com/linux/mcp
```

### Claude Code

```bash
claude mcp add --transport http slatekb https://slatekb.com/mcp
```

Run `/mcp` inside Claude Code to sign in with OAuth 2.1 in your browser.

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "slatekb": {
      "url": "https://slatekb.com/mcp"
    }
  }
}
```

### OpenAI Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.slatekb]
url = "https://slatekb.com/mcp"
bearer_token_env_var = "SLATEKB_TOKEN"
```

### Gemini CLI (`~/.gemini/settings.json`)

```json
{
  "mcpServers": {
    "slatekb": {
      "httpUrl": "https://slatekb.com/mcp",
      "headers": {
        "Authorization": "Bearer ${SLATEKB_TOKEN}"
      }
    }
  }
}
```

## Stdio Bridge (for Stdio-Only Clients)

If your MCP host only supports local stdio servers, run the zero-dependency Node bridge (`Node >= 18`):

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

Create a scoped API key at [slatekb.com/settings](https://slatekb.com/settings).

## Agent Rule Templates

Copy the starter snippet for your client from [`rules/`](./rules/):
- [`rules/CLAUDE.md`](./rules/CLAUDE.md)
- [`rules/AGENTS.md`](./rules/AGENTS.md)
- [`rules/cursor-slatekb.mdc`](./rules/cursor-slatekb.mdc)
- [`rules/GEMINI.md`](./rules/GEMINI.md)

## Optional `kb` CLI

For shell scripts, CI pipelines, and fast terminal search alongside MCP:

```bash
curl -fsSL https://slatekb.com/install.sh | sh
```

Release checksums are published at [slatekb.com/releases/kb/SHA256SUMS](https://slatekb.com/releases/kb/SHA256SUMS). Linux Homebrew users can also install from [`slatekb/homebrew-tap`](https://github.com/slatekb/homebrew-tap):

```bash
brew install slatekb/tap/kb
```

## Tests

```bash
npm test
```

## Links & Support

- Website & docs: [slatekb.com](https://slatekb.com) · [slatekb.com/docs](https://slatekb.com/docs)
- Issues & feature requests: [GitHub Issues](https://github.com/slatekb/mcp/issues)
- Security disclosures: see [`SECURITY.md`](./SECURITY.md)

## License

MIT License. Copyright (c) 2026 GigWing, Inc.
