import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import {
  createBridge,
  parseSseJsonPayloads,
  resolveEndpoint,
  resolveMode,
} from "../bin/slatekb-mcp.mjs";

test("resolveMode selects local SQLite by default and remote when token or URL is set", () => {
  assert.equal(resolveMode([], {}), "local");
  assert.equal(resolveMode(["--local"], { SLATEKB_TOKEN: "skb_abc" }), "local");
  assert.equal(resolveMode([], { SLATEKB_TOKEN: "skb_abc" }), "remote");
  assert.equal(resolveMode([], { SLATEKB_URL: "https://hub.slatekb.com/aideepdive/mcp" }), "remote");
});

test("resolveEndpoint normalizes base URLs", () => {
  assert.equal(resolveEndpoint({}), "https://slatekb.com/mcp");
  assert.equal(resolveEndpoint({ SLATEKB_TOKEN: "skb_abc" }), "https://slatekb.com/mcp");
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

    // Tokenless read-only mode omits Authorization header
    const pubOut = [];
    const pubHandle = createBridge({
      endpoint: `http://127.0.0.1:${port}/mcp`,
      token: "",
      writeOut: (line) => pubOut.push(JSON.parse(line)),
    });
    await pubHandle(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }));
    assert.equal(pubOut.length, 1);
    assert.equal(seen[2].auth, undefined);
  } finally {
    server.close();
  }
});
