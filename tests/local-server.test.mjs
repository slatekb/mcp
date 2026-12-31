import test from "node:test";
import assert from "node:assert/strict";

import { LocalKnowledgeStore } from "../lib/local-store.mjs";
import { createLocalMcpHandler, TOOLS } from "../lib/local-mcp.mjs";

test("LocalKnowledgeStore lifecycle verdicts: valid, stale TTL, and atomic supersede", () => {
  const store = new LocalKnowledgeStore(":memory:");
  try {
    const t0 = 1_700_000_000_000;
    const e1 = store.remember({
      title: "Integration tests require Postgres 16",
      body: "Run docker compose up postgres before pytest.",
      project: "backend",
      tags: ["rule", "testing"],
      paths: ["tests/integration"],
      nowMs: t0,
    });
    assert.equal(e1.stored, true);
    assert.equal(e1.entry.verdict, "valid");

    const freeze = store.remember({
      title: "Staging DB frozen for 2h migration",
      body: "Do not deploy until 18:00 UTC.",
      project: "backend",
      tags: ["status"],
      paths: ["tests/integration/db.py"],
      expires_in: 60,
      nowMs: t0,
    });
    assert.equal(freeze.entry.verdict, "valid");

    // Supersede entry 1 with SQLite rule
    const e3 = store.remember({
      title: "Integration tests run on SQLite",
      body: "Use pytest -q directly with no Postgres container.",
      project: "backend",
      tags: ["rule", "testing"],
      paths: ["tests/integration"],
      supersedes: e1.id,
      nowMs: t0 + 10_000,
    });
    assert.equal(e3.entry.verdict, "valid");

    // After 120s, freeze is auto-expired to stale and e1 is superseded -> e3
    const tLater = t0 + 120_000;
    const aboutRes = store.about("tests/integration/db.py", { nowMs: tLater });
    assert.equal(aboutRes.count, 3);
    const byId = new Map(aboutRes.entries.map((x) => [x.id, x]));
    assert.equal(byId.get(e3.id).verdict, "valid");
    assert.equal(byId.get(freeze.id).verdict, "stale");
    assert.equal(byId.get(e1.id).verdict, "superseded");
    assert.equal(byId.get(e1.id).superseded_by, e3.id);

    // BM25 recall with include_stale=false returns only valid entries
    const onlyValid = store.recall({ query: "integration tests", include_stale: false, nowMs: tLater });
    assert.equal(onlyValid.count, 1);
    assert.equal(onlyValid.entries[0].id, e3.id);

    // Stats reflect 1 valid, 1 stale, 1 superseded
    const stats = store.stats(tLater);
    assert.equal(stats.total, 3);
    assert.equal(stats.valid, 1);
    assert.equal(stats.stale, 1);
    assert.equal(stats.superseded, 1);

    // Forget deletes cleanly
    const del = store.forget(freeze.id);
    assert.equal(del.deleted, true);
    assert.equal(store.get(freeze.id), null);
  } finally {
    store.close();
  }
});

test("Local MCP stdio handler speaks MCP 2025-03-26 initialize, tools/list, and tools/call", () => {
  const store = new LocalKnowledgeStore(":memory:");
  const out = [];
  const handle = createLocalMcpHandler({
    store,
    writeOut: (line) => out.push(JSON.parse(line)),
  });

  try {
    handle(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
    handle(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    handle(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }));
    handle(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "kb_remember",
          arguments: {
            title: "Use bun test for frontend",
            body: "Run bun test in web/.",
            tags: ["rule"],
            paths: ["web/"],
          },
        },
      })
    );
    handle(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "kb_recall", arguments: { query: "bun test" } },
      })
    );

    assert.equal(out.length, 4);
    assert.equal(out[0].result.serverInfo.name, "slatekb-mcp");
    assert.equal(out[1].result.tools.length, TOOLS.length);
    const remembered = JSON.parse(out[2].result.content[0].text);
    assert.equal(remembered.stored, true);
    const recalled = JSON.parse(out[3].result.content[0].text);
    assert.equal(recalled.count, 1);
    assert.equal(recalled.entries[0].verdict, "valid");
  } finally {
    store.close();
  }
});
