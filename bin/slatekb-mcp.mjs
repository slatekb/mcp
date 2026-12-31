#!/usr/bin/env node
/**
 * SlateKB MCP Server (https://slatekb.com)
 *
 * Runs in two modes with zero external npm dependencies:
 *   1. Local-first SQLite + FTS5 MCP server (default when SLATEKB_TOKEN and SLATEKB_URL are unset,
 *      or when --local / --db <path> is passed). Persists verdict-tracked entries (valid / stale /
 *      superseded) locally in ~/.slatekb/local.db with zero account or network required.
 *   2. Hosted Streamable HTTP bridge (when SLATEKB_TOKEN or SLATEKB_URL is set). Connects stdio-only
 *      clients to https://slatekb.com/mcp or public read-only hubs like https://hub.slatekb.com/aideepdive/mcp.
 */

import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

import { createLocalMcpHandler, SERVER_VERSION } from "../lib/local-mcp.mjs";
import { LocalKnowledgeStore } from "../lib/local-store.mjs";

const VERSION = SERVER_VERSION;

export function resolveEndpoint(env = process.env) {
  const raw = (env.SLATEKB_URL || "https://slatekb.com").trim();
  const base = raw.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error(`SLATEKB_URL must start with http:// or https:// (got: ${base})`);
  }
  return base.endsWith("/mcp") ? base : `${base}/mcp`;
}

export function resolveMode(args = [], env = process.env) {
  if (args.includes("--local") || args.includes("--db") || env.SLATEKB_DB_PATH) {
    return "local";
  }
  if ((env.SLATEKB_TOKEN || "").trim() || (env.SLATEKB_URL || "").trim()) {
    return "remote";
  }
  return "local";
}

export function resolveDbPath(args = [], env = process.env) {
  const idx = args.indexOf("--db");
  if (idx >= 0 && args[idx + 1]) {
    return args[idx + 1];
  }
  if ((env.SLATEKB_DB_PATH || "").trim()) {
    return env.SLATEKB_DB_PATH.trim();
  }
  return path.join(os.homedir(), ".slatekb", "local.db");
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
      "Verdict-tracked persistent memory MCP server (local SQLite FTS5 or hosted SlateKB Cloud).",
      "",
      "Usage:",
      "  npx -y slatekb-mcp                         # local SQLite FTS5 server (~/.slatekb/local.db)",
      "  npx -y slatekb-mcp --db ./project.db       # local server with custom SQLite file",
      "  SLATEKB_TOKEN=skb_... npx -y slatekb-mcp   # bridge to hosted https://slatekb.com/mcp",
      "",
      "Environment:",
      "  SLATEKB_DB_PATH  SQLite database path for local mode (default: ~/.slatekb/local.db)",
      "  SLATEKB_TOKEN    Scoped API key from https://slatekb.com/settings (enables remote bridge)",
      "  SLATEKB_URL      Remote MCP URL (default: https://slatekb.com/mcp when SLATEKB_TOKEN is set)",
      "",
      "Flags:",
      "  --local          Force standalone local SQLite FTS5 MCP server mode",
      "  --db <path>      SQLite database path for local mode (use :memory: for ephemeral)",
      "  -h, --help       Show this help",
      "  -v, --version    Print version",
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

  const mode = resolveMode(args, process.env);
  let handleLine;
  let cleanup = () => {};

  if (mode === "local") {
    const dbPath = resolveDbPath(args, process.env);
    const store = new LocalKnowledgeStore(dbPath);
    cleanup = () => store.close();
    handleLine = createLocalMcpHandler({
      store,
      writeOut: (line) => process.stdout.write(`${line}\n`),
    });
  } else {
    const token = (process.env.SLATEKB_TOKEN || "").trim();
    const endpoint = resolveEndpoint(process.env);
    handleLine = createBridge({
      endpoint,
      token,
      writeOut: (line) => process.stdout.write(`${line}\n`),
    });
  }

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  try {
    for await (const line of rl) {
      await handleLine(line);
    }
  } finally {
    cleanup();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    process.stderr.write(`slatekb-mcp: ${err.message}\n`);
    process.exit(1);
  });
}
