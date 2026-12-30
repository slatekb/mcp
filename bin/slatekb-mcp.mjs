#!/usr/bin/env node
/**
 * Stdio-to-Streamable-HTTP bridge for the SlateKB MCP server (https://slatekb.com/mcp).
 *
 * Clients with native Streamable HTTP support (Claude Code, Cursor, Codex, Gemini CLI)
 * can connect directly to https://slatekb.com/mcp with OAuth 2.1 or a Bearer token.
 * Use this bridge for stdio-only MCP clients.
 *
 * Environment:
 *   SLATEKB_TOKEN  API key from https://slatekb.com/settings (optional; omit for public read-only Hub)
 *   SLATEKB_URL    Server base URL (default: https://slatekb.com when SLATEKB_TOKEN is set,
 *                  otherwise https://hub.slatekb.com/aideepdive/mcp)
 */

import readline from "node:readline";
import { fileURLToPath } from "node:url";

const VERSION = "1.1.0";
const PUBLIC_DEFAULT_URL = "https://hub.slatekb.com/aideepdive/mcp";

export function resolveEndpoint(env = process.env) {
  const hasToken = Boolean((env.SLATEKB_TOKEN || "").trim());
  const raw = (env.SLATEKB_URL || (hasToken ? "https://slatekb.com" : PUBLIC_DEFAULT_URL)).trim();
  const base = raw.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error(`SLATEKB_URL must start with http:// or https:// (got: ${base})`);
  }
  return base.endsWith("/mcp") ? base : `${base}/mcp`;
}

export function parseSseJsonPayloads(bodyText) {
  const messages = [];
  let dataLines = [];
  for (const rawLine of bodyText.split(/\r?\n/)) {
    if (rawLine.startsWith("data:")) {
      dataLines.push(rawLine.slice(5).trimStart());
    } else if (rawLine.trim() === "" && dataLines.length > 0) {
      const payload = dataLines.join("\n").trim();
      dataLines = [];
      if (payload && payload !== "[DONE]") {
        messages.push(JSON.parse(payload));
      }
    }
  }
  if (dataLines.length > 0) {
    const payload = dataLines.join("\n").trim();
    if (payload && payload !== "[DONE]") {
      messages.push(JSON.parse(payload));
    }
  }
  return messages;
}

export function createBridge({ endpoint, token, fetchImpl = fetch, writeOut }) {
  let sessionId = null;

  return async function handleLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      writeOut(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON on stdin" },
        })
      );
      return;
    }

    const isNotification = msg.id === undefined;
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `slatekb-mcp/${VERSION}`,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (sessionId) {
      headers["MCP-Session-Id"] = sessionId;
    }

    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(msg),
      });
    } catch (err) {
      if (!isNotification) {
        writeOut(
          JSON.stringify({
            jsonrpc: "2.0",
            id: msg.id,
            error: {
              code: -32000,
              message: `Network error reaching ${endpoint}: ${err.message}`,
            },
          })
        );
      }
      return;
    }

    const nextSession = res.headers.get("mcp-session-id");
    if (nextSession) {
      sessionId = nextSession;
    }

    if (res.status === 202 || res.status === 204) {
      return;
    }

    const text = await res.text();
    if (!res.ok) {
      if (!isNotification) {
        let detail = text.trim();
        try {
          const parsed = JSON.parse(text);
          if (parsed && parsed.error && parsed.error.message) {
            detail = parsed.error.message;
          }
        } catch {
          // keep plain text detail
        }
        writeOut(
          JSON.stringify({
            jsonrpc: "2.0",
            id: msg.id,
            error: {
              code: -32000,
              message: `HTTP ${res.status} from ${endpoint}: ${detail || res.statusText}`,
            },
          })
        );
      }
      return;
    }

    if (!text.trim()) return;

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/event-stream")) {
      for (const payload of parseSseJsonPayloads(text)) {
        writeOut(JSON.stringify(payload));
      }
      return;
    }

    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        writeOut(JSON.stringify(item));
      }
    } else {
      writeOut(JSON.stringify(parsed));
    }
  };
}

function usage() {
  process.stderr.write(
    [
      `slatekb-mcp ${VERSION}`,
      "",
      "Stdio-to-Streamable-HTTP MCP bridge for SlateKB (https://slatekb.com/mcp).",
      "",
      "Usage:",
      "  SLATEKB_TOKEN=skb_... npx -y slatekb-mcp",
      "  npx -y slatekb-mcp  # zero-signup read-only mode (hub.slatekb.com/aideepdive/mcp)",
      "",
      "Environment:",
      "  SLATEKB_TOKEN  Scoped API key from https://slatekb.com/settings (optional for public hubs)",
      "  SLATEKB_URL    Base URL (default: https://slatekb.com with token, or https://hub.slatekb.com/aideepdive/mcp)",
      "",
      "Flags:",
      "  -h, --help     Show this help",
      "  -v, --version  Print version",
      "",
    ].join("\n")
  );
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    usage();
    process.exit(0);
  }
  if (args.includes("-v") || args.includes("--version")) {
    process.stdout.write(`${VERSION}\n`);
    process.exit(0);
  }

  const token = (process.env.SLATEKB_TOKEN || "").trim();
  const endpoint = resolveEndpoint(process.env);
  if (!token) {
    process.stderr.write(
      `slatekb-mcp: no SLATEKB_TOKEN set; connecting read-only to ${endpoint}\n`
    );
  }
  const handleLine = createBridge({
    endpoint,
    token,
    writeOut: (line) => process.stdout.write(`${line}\n`),
  });

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    await handleLine(line);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    process.stderr.write(`slatekb-mcp: ${err.message}\n`);
    process.exit(1);
  });
}
