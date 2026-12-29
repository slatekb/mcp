import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

import {
  createBridge,
  parseSseJsonPayloads,
  resolveEndpoint,
} from "../bin/slatekb-mcp.mjs";
import {
  importRules,
  parseMarkdownSections,
} from "../scripts/import-rules.mjs";

test("resolveEndpoint normalizes base URLs", () => {
  assert.equal(resolveEndpoint({}), "https://slatekb.com/mcp");
  assert.equal(resolveEndpoint({ SLATEKB_URL: "https://slatekb.com/" }), "https://slatekb.com/mcp");
  assert.equal(resolveEndpoint({ SLATEKB_URL: "http://127.0.0.1:7778/mcp" }), "http://127.0.0.1:7778/mcp");
  assert.throws(() => resolveEndpoint({ SLATEKB_URL: "ftp://example.com" }));
});

test("parseSseJsonPayloads extracts JSON messages from SSE frames", () => {
  const sse = [
    "event: message",
    'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    "",
    "event: message",
    'data: {"jsonrpc":"2.0","id":2,"result":{"count":3}}',
    "",
  ].join("\n");
  const out = parseSseJsonPayloads(sse);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 1);
  assert.equal(out[1].result.count, 3);
});

test("createBridge forwards JSON-RPC over HTTP and preserves MCP-Session-Id", async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({
        auth: req.headers.authorization,
        session: req.headers["mcp-session-id"] || null,
        body: JSON.parse(body),
      });
      res.writeHead(200, {
        "Content-Type": "application/json",
        "MCP-Session-Id": "sess-42",
      });
      const parsed = JSON.parse(body);
      res.end(JSON.stringify({ jsonrpc: "2.0", id: parsed.id, result: { echo: parsed.method } }));
    });
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  try {
    const out = [];
    const handle = createBridge({
      endpoint: `http://127.0.0.1:${port}/mcp`,
      token: "skb_test_token",
      writeOut: (line) => out.push(JSON.parse(line)),
    });

    await handle(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }));
    await handle(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));

    assert.equal(out.length, 2);
    assert.equal(out[0].result.echo, "initialize");
    assert.equal(out[1].result.echo, "tools/list");
    assert.equal(seen[0].auth, "Bearer skb_test_token");
    assert.equal(seen[0].session, null);
    assert.equal(seen[1].session, "sess-42");
  } finally {
    server.close();
  }
});

test("parseMarkdownSections splits headings and ignores headings inside code fences", () => {
  const md = [
    "# Shared Rules",
    "",
    "## Deployment",
    "Always run migrations before restarting.",
    "",
    "```bash",
    "# Not a heading",
    "echo deploy",
    "```",
    "",
    "## Testing",
    "Run integration tests locally first.",
  ].join("\n");

  const secs = parseMarkdownSections(md);
  assert.equal(secs.length, 2);
  assert.equal(secs[0].title, "Deployment");
  assert.match(secs[0].body, /# Not a heading/);
  assert.equal(secs[1].title, "Testing");
});

test("importRules posts each section to /v1/remember", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slatekb-import-"));
  const filePath = path.join(tmpDir, "CLAUDE.md");
  fs.writeFileSync(filePath, "## Auth\nUse OAuth 2.1 PKCE.\n\n## Releases\nSign checksums.\n");

  const posted = [];
  const fakeFetch = async (url, init) => {
    posted.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: posted.length }),
    };
  };

  try {
    const res = await importRules({
      filePath,
      baseUrl: "https://slatekb.com",
      token: "skb_demo",
      project: "api",
      tags: ["rule", "backend"],
      paths: ["server/"],
      fetchImpl: fakeFetch,
    });
    assert.equal(res.length, 2);
    assert.equal(posted[0].url, "https://slatekb.com/v1/remember");
    assert.equal(posted[0].auth, "Bearer skb_demo");
    assert.deepEqual(posted[0].body.tags, ["rule", "backend"]);
    assert.deepEqual(posted[0].body.paths, ["server/"]);
    assert.equal(posted[0].body.project, "api");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
