/**
 * Standalone MCP JSON-RPC 2.0 server backed by LocalKnowledgeStore (SQLite FTS5).
 * Implements verdict-tracked memory (valid / stale / superseded) over stdio.
 */

export const SERVER_VERSION = "2.0.0";
export const PROTOCOL_VERSION = "2025-03-26";

export const TOOLS = [
  {
    name: "kb_recall",
    title: "Search knowledge with lifecycle verdicts",
    description:
      "Search stored engineering notes, decisions, and standing rules using BM25 full-text search. Returns each matching entry with an explicit lifecycle verdict: 'valid' (trust), 'stale' (TTL expired; re-verify before relying), or 'superseded' (replaced; follow superseded_by).",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Keywords or question to match via BM25 full-text search. Omit to return recent entries.",
        },
        project: {
          type: "string",
          description: "Optional project namespace filter (for example 'backend' or 'infra').",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of tags that every returned entry must contain.",
        },
        include_stale: {
          type: "boolean",
          description: "Include stale and superseded entries so you can inspect history (default true).",
          default: true,
        },
        limit: {
          type: "integer",
          description: "Maximum number of entries to return (1 to 100, default 20).",
          minimum: 1,
          maximum: 100,
          default: 20,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_about",
    title: "Recall knowledge attached to a file or directory path",
    description:
      "Retrieve all knowledge entries anchored to a specific repository file or directory path (exact match, child path, or parent directory rule) with their current valid, stale, or superseded verdicts.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "string",
          description: "Relative or repository file/directory path (for example 'tests/integration' or 'src/auth/jwt.ts').",
        },
        project: {
          type: "string",
          description: "Optional project filter.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of entries to return (1 to 100, default 20).",
          minimum: 1,
          maximum: 100,
          default: 20,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_remember",
    title: "Store a knowledge entry with optional TTL or supersession",
    description:
      "Persist a non-obvious engineering decision, standing rule, gotcha, or timed status fact. Set expires_in (seconds) for temporary facts so they auto-expire to 'stale', or pass supersedes (old entry ID) to atomically retire an outdated fact instead of appending conflicting notes.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["title", "body"],
      properties: {
        title: {
          type: "string",
          description: "Searchable question or statement title summarizing the fact.",
        },
        body: {
          type: "string",
          description: "Full Markdown body with concrete details, commands, or exact error messages.",
        },
        project: {
          type: "string",
          description: "Optional project namespace (for example 'payments' or 'global').",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Searchable tags (for example ['rule', 'database'] or ['status', 'incident']).",
        },
        paths: {
          type: "array",
          items: { type: "string" },
          description: "File or directory paths this entry applies to (indexed for kb_about).",
        },
        expires_in: {
          type: "integer",
          description: "Optional TTL in seconds after which the entry verdict automatically becomes 'stale'.",
          minimum: 1,
        },
        supersedes: {
          type: "integer",
          description: "Optional ID of an outdated entry to atomically mark 'superseded' pointing to this new entry.",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_supersede",
    title: "Supersede an outdated entry with a replacement",
    description:
      "Atomically mark an outdated entry as 'superseded' and point superseded_by to either an existing replacement entry ID (new_id) or a newly created replacement entry (title + body).",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["old_id"],
      properties: {
        old_id: {
          type: "integer",
          description: "ID of the outdated entry to retire.",
          minimum: 1,
        },
        new_id: {
          type: "integer",
          description: "Existing entry ID that replaces old_id. Omit if supplying title/body to create a new entry.",
          minimum: 1,
        },
        title: {
          type: "string",
          description: "Title for a new replacement entry (required if new_id is omitted).",
        },
        body: {
          type: "string",
          description: "Body for a new replacement entry.",
        },
        project: {
          type: "string",
          description: "Optional project namespace for the new replacement entry.",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Optional tags for the new replacement entry.",
        },
        paths: {
          type: "array",
          items: { type: "string" },
          description: "Optional file paths for the new replacement entry.",
        },
        expires_in: {
          type: "integer",
          description: "Optional TTL in seconds for the new replacement entry.",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_get",
    title: "Fetch a single knowledge entry by ID",
    description:
      "Retrieve the full contents, tags, paths, and current lifecycle verdict of a specific knowledge entry by its numeric ID.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: {
        id: {
          type: "integer",
          description: "Numeric ID of the entry to fetch.",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_list",
    title: "List recent knowledge entries",
    description:
      "List entries ordered by most recently updated, optionally filtered by project, tag, or verdict ('valid', 'stale', or 'superseded').",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Optional project filter." },
        tag: { type: "string", description: "Optional single tag filter." },
        verdict: {
          type: "string",
          enum: ["valid", "stale", "superseded"],
          description: "Optional lifecycle verdict filter.",
        },
        limit: {
          type: "integer",
          description: "Maximum number of entries to return (1 to 100, default 30).",
          minimum: 1,
          maximum: 100,
          default: 30,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_forget",
    title: "Permanently delete a knowledge entry",
    description:
      "Permanently delete a knowledge entry by ID. Prefer kb_supersede for outdated facts so history stays auditable; use kb_forget only for accidental or unwanted entries.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: {
        id: {
          type: "integer",
          description: "Numeric ID of the entry to delete.",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kb_stats",
    title: "Get knowledge base verdict statistics",
    description:
      "Return counts of total, valid, stale, and superseded entries, distinct projects, and distinct tags in the local knowledge base.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "kb_health",
    title: "Check local knowledge server health",
    description: "Verify the local SQLite FTS5 knowledge server is reachable and report entry counts.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

function toolResult(payload, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

export function createLocalMcpHandler({ store, writeOut }) {
  return function handleLine(line) {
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
    if (isNotification) {
      return;
    }

    const reply = (result) => writeOut(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
    const fail = (code, message) =>
      writeOut(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code, message } }));

    const method = msg.method;
    const params = msg.params || {};

    if (method === "initialize") {
      reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "slatekb-mcp",
          title: "SlateKB Verdict-Tracked Memory MCP Server",
          version: SERVER_VERSION,
        },
        instructions:
          "Persistent coding-agent knowledge base with explicit lifecycle verdicts. Always inspect each entry's verdict: trust 'valid', re-verify 'stale' before acting, and follow 'superseded_by' on 'superseded' entries. Use kb_supersede instead of appending conflicting notes.",
      });
      return;
    }

    if (method === "ping") {
      reply({});
      return;
    }

    if (method === "tools/list") {
      reply({ tools: TOOLS });
      return;
    }

    if (method === "resources/list") {
      reply({ resources: [] });
      return;
    }

    if (method === "prompts/list") {
      reply({ prompts: [] });
      return;
    }

    if (method === "tools/call") {
      const name = params.name;
      const args = params.arguments || {};
      try {
        switch (name) {
          case "kb_recall":
            reply(toolResult(store.recall(args)));
            return;
          case "kb_about":
            reply(toolResult(store.about(args.path, args)));
            return;
          case "kb_remember":
            reply(toolResult(store.remember(args)));
            return;
          case "kb_supersede": {
            const replacement = args.new_id != null ? args.new_id : args;
            reply(toolResult(store.supersede(args.old_id, replacement)));
            return;
          }
          case "kb_get": {
            const entry = store.get(args.id);
            if (!entry) {
              reply(toolResult({ error: `Entry #${args.id} not found` }, true));
              return;
            }
            reply(toolResult(entry));
            return;
          }
          case "kb_list":
            reply(toolResult(store.list(args)));
            return;
          case "kb_forget":
            reply(toolResult(store.forget(args.id)));
            return;
          case "kb_stats":
            reply(toolResult(store.stats()));
            return;
          case "kb_health":
            reply(toolResult(store.health()));
            return;
          default:
            fail(-32602, `Unknown tool: ${name}`);
            return;
        }
      } catch (err) {
        reply(toolResult({ error: err.message }, true));
        return;
      }
    }

    fail(-32601, `Method not found: ${method}`);
  };
}
