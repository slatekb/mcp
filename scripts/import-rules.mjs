#!/usr/bin/env node
/**
 * Import sections of a CLAUDE.md, AGENTS.md, or .cursorrules file into SlateKB
 * as searchable rule entries via POST /v1/remember.
 *
 * Usage:
 *   SLATEKB_TOKEN=skb_... node scripts/import-rules.mjs ./CLAUDE.md --project my-app --dry-run
 *   SLATEKB_TOKEN=skb_... node scripts/import-rules.mjs ./CLAUDE.md --project my-app
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function parseMarkdownSections(content, fallbackTitle = "Project Rules") {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let currentTitle = null;
  let currentLines = [];
  let inFence = false;

  const flush = () => {
    const body = currentLines.join("\n").trim();
    if (!body) return;
    sections.push({
      title: (currentTitle || fallbackTitle).trim(),
      body,
    });
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }
    const m = !inFence ? line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/) : null;
    if (m) {
      flush();
      currentTitle = m[2];
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  flush();
  return sections;
}

export async function importRules({
  filePath,
  baseUrl = "https://slatekb.com",
  token = "",
  project = "",
  tags = ["rule"],
  paths = [],
  dryRun = false,
  fetchImpl = fetch,
}) {
  const raw = fs.readFileSync(filePath, "utf8");
  const fallbackTitle = path.basename(filePath);
  const sections = parseMarkdownSections(raw, fallbackTitle);
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/v1/remember`;
  const results = [];

  for (const sec of sections) {
    const payload = {
      title: sec.title,
      body: sec.body,
      tags,
      agent: "import-rules",
    };
    if (project) payload.project = project;
    if (paths.length > 0) payload.paths = paths;

    if (dryRun) {
      results.push({ title: sec.title, bytes: sec.body.length, dryRun: true });
      continue;
    }

    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} storing "${sec.title}": ${text.trim()}`);
    }
    let parsed = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      // ignore non-JSON body
    }
    results.push({ title: sec.title, id: parsed.id ?? null, status: res.status });
  }

  return results;
}

function parseArgs(argv) {
  const opts = {
    file: "",
    project: "",
    tags: ["rule"],
    paths: [],
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      opts.help = true;
    } else if (a === "--dry-run") {
      opts.dryRun = true;
    } else if (a === "--project") {
      opts.project = argv[++i] || "";
    } else if (a === "--tags") {
      const extra = (argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      opts.tags = Array.from(new Set([...opts.tags, ...extra]));
    } else if (a === "--paths") {
      opts.paths = (argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (!a.startsWith("-") && !opts.file) {
      opts.file = a;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.file) {
    process.stderr.write(
      [
        "Usage: slatekb-import-rules <file> [--project NAME] [--tags a,b] [--paths dir/] [--dry-run]",
        "",
        "Splits a CLAUDE.md, AGENTS.md, or .cursorrules file by headings and stores",
        "each section as a tagged rule entry in SlateKB via POST /v1/remember.",
        "",
        "Environment:",
        "  SLATEKB_TOKEN  API key with write scope (not required for --dry-run)",
        "  SLATEKB_URL    Base URL (default: https://slatekb.com)",
        "",
      ].join("\n")
    );
    process.exit(opts.help ? 0 : 1);
  }

  const token = (process.env.SLATEKB_TOKEN || "").trim();
  if (!opts.dryRun && !token) {
    process.stderr.write(
      "slatekb-import-rules: SLATEKB_TOKEN is required (or pass --dry-run to preview)\n"
    );
    process.exit(1);
  }

  const results = await importRules({
    filePath: opts.file,
    baseUrl: process.env.SLATEKB_URL || "https://slatekb.com",
    token,
    project: opts.project,
    tags: opts.tags,
    paths: opts.paths,
    dryRun: opts.dryRun,
  });

  for (const r of results) {
    if (r.dryRun) {
      process.stdout.write(`[dry-run] ${r.title} (${r.bytes} bytes)\n`);
    } else {
      process.stdout.write(`stored #${r.id ?? "?"}: ${r.title}\n`);
    }
  }
  process.stdout.write(`Total: ${results.length} section(s)\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    process.stderr.write(`slatekb-import-rules: ${err.message}\n`);
    process.exit(1);
  });
}
