/**
 * Local-first SQLite + FTS5 persistent knowledge store with explicit lifecycle verdicts.
 * Zero external npm dependencies (uses Node.js built-in node:sqlite).
 *
 * Every entry carries a computed verdict:
 *   - "valid"      current, non-expired, not superseded
 *   - "stale"      valid_until_ms has passed (auto-expired)
 *   - "superseded" replaced by a newer entry (follow superseded_by)
 */

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  project TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'current',
  valid_until_ms INTEGER,
  superseded_by INTEGER,
  created_ms INTEGER NOT NULL,
  updated_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS entry_tags (
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (entry_id, tag)
);

CREATE TABLE IF NOT EXISTS entry_paths (
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  PRIMARY KEY (entry_id, path)
);

CREATE INDEX IF NOT EXISTS idx_entries_project ON entries(project);
CREATE INDEX IF NOT EXISTS idx_entry_tags_tag ON entry_tags(tag);
CREATE INDEX IF NOT EXISTS idx_entry_paths_path ON entry_paths(path);

CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
  title,
  body,
  tags,
  paths,
  content=''
);
`;

export function computeVerdict(row, nowMs = Date.now()) {
  if (row.superseded_by != null || row.status === "superseded") {
    return "superseded";
  }
  if (
    row.status === "stale" ||
    (row.valid_until_ms != null && Number(row.valid_until_ms) <= nowMs)
  ) {
    return "stale";
  }
  return "valid";
}

function normalizeList(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const val = String(raw || "").trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

function buildFtsQuery(raw) {
  const tokens = String(raw || "")
    .trim()
    .split(/[^A-Za-z0-9_./:-]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"`).join(" OR ");
}

export class LocalKnowledgeStore {
  constructor(dbPath = ":memory:") {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec(SCHEMA_SQL);
  }

  close() {
    this.db.close();
  }

  _hydrate(row, nowMs = Date.now()) {
    if (!row) return null;
    const tags = this.db
      .prepare("SELECT tag FROM entry_tags WHERE entry_id = ? ORDER BY tag")
      .all(row.id)
      .map((r) => r.tag);
    const paths = this.db
      .prepare("SELECT path FROM entry_paths WHERE entry_id = ? ORDER BY path")
      .all(row.id)
      .map((r) => r.path);
    const verdict = computeVerdict(row, nowMs);
    const out = {
      id: Number(row.id),
      title: row.title,
      body: row.body,
      project: row.project,
      status: verdict === "valid" ? "current" : verdict,
      verdict,
      tags,
      paths,
      created_ms: Number(row.created_ms),
      updated_ms: Number(row.updated_ms),
    };
    if (row.valid_until_ms != null) {
      out.valid_until_ms = Number(row.valid_until_ms);
    }
    if (row.superseded_by != null) {
      out.superseded_by = Number(row.superseded_by);
    }
    return out;
  }

  _indexFts(id, title, body, tags, paths) {
    this.db
      .prepare("INSERT INTO entries_fts(rowid, title, body, tags, paths) VALUES (?, ?, ?, ?, ?)")
      .run(id, title, body, tags.join(" "), paths.join(" "));
  }

  _deleteFts(id, title, body, tags, paths) {
    this.db
      .prepare(
        "INSERT INTO entries_fts(entries_fts, rowid, title, body, tags, paths) VALUES ('delete', ?, ?, ?, ?, ?)"
      )
      .run(id, title, body, tags.join(" "), paths.join(" "));
  }

  remember({
    title,
    body = "",
    project = "",
    tags = [],
    paths = [],
    expires_in = null,
    supersedes = null,
    nowMs = Date.now(),
  }) {
    const cleanTitle = String(title || "").trim();
    if (!cleanTitle) {
      throw new Error("title is required");
    }
    const cleanBody = String(body || "");
    const cleanProject = String(project || "").trim();
    const cleanTags = normalizeList(tags);
    const cleanPaths = normalizeList(paths);
    let validUntil = null;
    if (expires_in != null && Number(expires_in) > 0) {
      validUntil = Math.floor(nowMs + Number(expires_in) * 1000);
    }

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const info = this.db
        .prepare(
          `INSERT INTO entries (title, body, project, status, valid_until_ms, superseded_by, created_ms, updated_ms)
           VALUES (?, ?, ?, 'current', ?, NULL, ?, ?)`
        )
        .run(cleanTitle, cleanBody, cleanProject, validUntil, nowMs, nowMs);
      const id = Number(info.lastInsertRowid);

      const insTag = this.db.prepare("INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)");
      for (const tag of cleanTags) insTag.run(id, tag);

      const insPath = this.db.prepare("INSERT OR IGNORE INTO entry_paths (entry_id, path) VALUES (?, ?)");
      for (const p of cleanPaths) insPath.run(id, p);

      this._indexFts(id, cleanTitle, cleanBody, cleanTags, cleanPaths);

      if (supersedes != null) {
        const oldId = Number(supersedes);
        const oldRow = this.db.prepare("SELECT id FROM entries WHERE id = ?").get(oldId);
        if (!oldRow) {
          throw new Error(`Entry #${oldId} not found for supersedes`);
        }
        this.db
          .prepare("UPDATE entries SET status = 'superseded', superseded_by = ?, updated_ms = ? WHERE id = ?")
          .run(id, nowMs, oldId);
      }

      this.db.exec("COMMIT");
      return { stored: true, id, entry: this.get(id, nowMs) };
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  get(id, nowMs = Date.now()) {
    const row = this.db.prepare("SELECT * FROM entries WHERE id = ?").get(Number(id));
    return this._hydrate(row, nowMs);
  }

  supersede(oldId, replacementInput, nowMs = Date.now()) {
    const oldNum = Number(oldId);
    const oldRow = this.db.prepare("SELECT * FROM entries WHERE id = ?").get(oldNum);
    if (!oldRow) {
      throw new Error(`Entry #${oldNum} not found`);
    }
    if (typeof replacementInput === "number" || /^\d+$/.test(String(replacementInput))) {
      const newNum = Number(replacementInput);
      const newRow = this.db.prepare("SELECT id FROM entries WHERE id = ?").get(newNum);
      if (!newRow) {
        throw new Error(`Replacement entry #${newNum} not found`);
      }
      this.db
        .prepare("UPDATE entries SET status = 'superseded', superseded_by = ?, updated_ms = ? WHERE id = ?")
        .run(newNum, nowMs, oldNum);
      return { superseded: true, old_id: oldNum, new_id: newNum, entry: this.get(newNum, nowMs) };
    }
    const res = this.remember({ ...replacementInput, supersedes: oldNum, nowMs });
    return { superseded: true, old_id: oldNum, new_id: res.id, entry: res.entry };
  }

  forget(id) {
    const num = Number(id);
    const existing = this.get(num);
    if (!existing) {
      return { deleted: false, id: num };
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this._deleteFts(num, existing.title, existing.body, existing.tags, existing.paths);
      this.db.prepare("DELETE FROM entries WHERE id = ?").run(num);
      this.db.exec("COMMIT");
      return { deleted: true, id: num };
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  recall({
    query = "",
    project = "",
    tags = [],
    include_stale = true,
    limit = 20,
    nowMs = Date.now(),
  } = {}) {
    const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    const cleanProject = String(project || "").trim();
    const cleanTags = normalizeList(tags);
    const ftsQuery = buildFtsQuery(query);

    let rows;
    if (ftsQuery) {
      rows = this.db
        .prepare(
          `SELECT e.*, bm25(entries_fts, 4.0, 1.0, 2.0, 2.5) AS rank
           FROM entries_fts
           JOIN entries e ON e.id = entries_fts.rowid
           WHERE entries_fts MATCH ?
           ORDER BY rank ASC, e.updated_ms DESC
           LIMIT 200`
        )
        .all(ftsQuery);
    } else {
      rows = this.db
        .prepare("SELECT * FROM entries ORDER BY updated_ms DESC, id DESC LIMIT 200")
        .all();
    }

    const entries = [];
    for (const row of rows) {
      if (cleanProject && row.project !== cleanProject) continue;
      const hydrated = this._hydrate(row, nowMs);
      if (!include_stale && hydrated.verdict !== "valid") continue;
      if (cleanTags.length > 0 && !cleanTags.every((t) => hydrated.tags.includes(t))) continue;
      entries.push(hydrated);
      if (entries.length >= cleanLimit) break;
    }

    return { entries, count: entries.length };
  }

  about(targetPath, { project = "", limit = 20, nowMs = Date.now() } = {}) {
    const needle = String(targetPath || "").trim().replace(/^\/+/, "");
    if (!needle) {
      throw new Error("path is required");
    }
    const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    const cleanProject = String(project || "").trim();

    const rows = this.db
      .prepare(
        `SELECT DISTINCT e.*
         FROM entries e
         JOIN entry_paths p ON p.entry_id = e.id
         WHERE p.path = ? OR p.path LIKE ? OR ? LIKE p.path || '/%'
         ORDER BY e.updated_ms DESC, e.id DESC
         LIMIT 200`
      )
      .all(needle, `${needle}/%`, needle);

    const entries = [];
    for (const row of rows) {
      if (cleanProject && row.project !== cleanProject) continue;
      entries.push(this._hydrate(row, nowMs));
      if (entries.length >= cleanLimit) break;
    }
    return { path: needle, entries, count: entries.length };
  }

  list({ project = "", tag = "", verdict = "", limit = 30, nowMs = Date.now() } = {}) {
    const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const cleanProject = String(project || "").trim();
    const cleanTag = String(tag || "").trim();
    const cleanVerdict = String(verdict || "").trim();

    const rows = this.db
      .prepare("SELECT * FROM entries ORDER BY updated_ms DESC, id DESC LIMIT 500")
      .all();

    const entries = [];
    for (const row of rows) {
      if (cleanProject && row.project !== cleanProject) continue;
      const hydrated = this._hydrate(row, nowMs);
      if (cleanTag && !hydrated.tags.includes(cleanTag)) continue;
      if (cleanVerdict && hydrated.verdict !== cleanVerdict) continue;
      entries.push(hydrated);
      if (entries.length >= cleanLimit) break;
    }
    return { entries, count: entries.length };
  }

  stats(nowMs = Date.now()) {
    const rows = this.db.prepare("SELECT * FROM entries").all();
    let valid = 0;
    let stale = 0;
    let superseded = 0;
    const projects = new Set();
    for (const row of rows) {
      const v = computeVerdict(row, nowMs);
      if (v === "valid") valid += 1;
      else if (v === "stale") stale += 1;
      else superseded += 1;
      if (row.project) projects.add(row.project);
    }
    const tagCount = Number(this.db.prepare("SELECT COUNT(DISTINCT tag) AS c FROM entry_tags").get().c);
    return {
      total: rows.length,
      valid,
      stale,
      superseded,
      projects: projects.size,
      distinct_tags: tagCount,
      storage: this.dbPath,
    };
  }

  health(nowMs = Date.now()) {
    const s = this.stats(nowMs);
    return {
      ok: true,
      mode: "local-sqlite",
      entries: s.total,
      valid: s.valid,
      stale: s.stale,
      superseded: s.superseded,
    };
  }
}
