import { DatabaseSync } from "node:sqlite";
import { base64urlEncode, base64urlDecodeStrict } from "./crypto/encoding.js";
import { canonicalize } from "./crypto/jcs.js";
import type { Row, SqlRowEffect, SqlSchemaEffect, SqlValue } from "./types.js";
import { effectId } from "./util.js";

const quoteIdent = (s: string) => '"' + s.replace(/"/g, '""') + '"';

function toSqlValue(v: unknown): SqlValue {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Uint8Array) return { $blob: base64urlEncode(v) };
  return String(v);
}

export function fromSqlValue(v: SqlValue): string | number | null | Uint8Array {
  if (v !== null && typeof v === "object") return base64urlDecodeStrict(v.$blob);
  return v;
}

interface TableInfo { name: string; sql: string; pk: string[] }

function tables(db: DatabaseSync): Map<string, TableInfo> {
  const out = new Map<string, TableInfo>();
  const rows = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string; sql: string }[];
  for (const r of rows) {
    const cols = db.prepare("SELECT name, pk FROM pragma_table_info(?) ORDER BY pk").all(r.name) as { name: string; pk: number }[];
    const pk = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    out.set(r.name, { name: r.name, sql: r.sql, pk });
  }
  return out;
}

function readRows(db: DatabaseSync, t: TableInfo): Map<string, { key: Row; row: Row }> {
  const keyCols = t.pk.length ? t.pk : ["rowid"];
  const select = t.pk.length ? "SELECT * FROM " + quoteIdent(t.name) : "SELECT rowid AS rowid, * FROM " + quoteIdent(t.name);
  const out = new Map<string, { key: Row; row: Row }>();
  for (const raw of db.prepare(select).all() as Record<string, unknown>[]) {
    const row: Row = {};
    for (const [k, v] of Object.entries(raw)) row[k] = toSqlValue(v);
    const key: Row = {};
    for (const k of keyCols) key[k] = row[k] ?? null;
    if (!t.pk.length) delete row.rowid;
    out.set(canonicalize(key), { key, row });
  }
  return out;
}

const keyLabel = (key: Row) => Object.entries(key).map(([k, v]) => k + "=" + (v !== null && typeof v === "object" ? "<blob>" : String(v))).join(",");

/** Row-level diff of two SQLite databases (base snapshot vs. branch). Deterministic ordering. */
export function diffSqlite(dbLabel: string, basePath: string, branchPath: string): (SqlRowEffect | SqlSchemaEffect)[] {
  const base = new DatabaseSync(basePath, { readOnly: true });
  const branch = new DatabaseSync(branchPath, { readOnly: true });
  try {
    const bt = tables(base);
    const nt = tables(branch);
    const names = [...new Set([...bt.keys(), ...nt.keys()])].sort();
    const effects: (SqlRowEffect | SqlSchemaEffect)[] = [];
    for (const name of names) {
      const a = bt.get(name);
      const b = nt.get(name);
      if (!a || !b || a.sql !== b.sql) {
        effects.push({ id: effectId("sql.schema", dbLabel, name), kind: "sql.schema", adapter: "sqlite", target: dbLabel + "#" + name, db: dbLabel, table: name, summary: !a ? "CREATE TABLE " + name : !b ? "DROP TABLE " + name : "ALTER TABLE " + name, promotable: false, before_sql: a?.sql ?? null, after_sql: b?.sql ?? null });
        if (!a || !b) continue;
        if (a.pk.join() !== b.pk.join()) continue;
      }
      const ra = readRows(base, a);
      const rb = readRows(branch, b);
      const keys = [...new Set([...ra.keys(), ...rb.keys()])].sort();
      for (const k of keys) {
        const x = ra.get(k);
        const y = rb.get(k);
        if (x && y) {
          const cols = [...new Set([...Object.keys(x.row), ...Object.keys(y.row)])];
          const changed = cols.filter((c) => canonicalize(x.row[c] ?? null) !== canonicalize(y.row[c] ?? null)).sort();
          if (!changed.length) continue;
          effects.push({ id: effectId("sql.update", dbLabel, name, k), kind: "sql.update", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(x.key) + "]", db: dbLabel, table: name, key: x.key, before: x.row, after: y.row, changed, summary: "UPDATE " + name + " SET " + changed.join(", ") + " WHERE " + keyLabel(x.key), promotable: true });
        } else if (y) {
          effects.push({ id: effectId("sql.insert", dbLabel, name, k), kind: "sql.insert", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(y.key) + "]", db: dbLabel, table: name, key: y.key, before: null, after: y.row, changed: Object.keys(y.row).sort(), summary: "INSERT INTO " + name + " (" + keyLabel(y.key) + ")", promotable: Boolean(b.pk.length) });
        } else if (x) {
          effects.push({ id: effectId("sql.delete", dbLabel, name, k), kind: "sql.delete", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(x.key) + "]", db: dbLabel, table: name, key: x.key, before: x.row, after: null, changed: [], summary: "DELETE FROM " + name + " WHERE " + keyLabel(x.key), promotable: true });
        }
      }
    }
    return effects;
  } finally {
    base.close();
    branch.close();
  }
}

function currentRow(db: DatabaseSync, table: string, key: Row): Row | null {
  const where = Object.keys(key).map((k) => quoteIdent(k) + " IS ?").join(" AND ");
  const usesRowid = Object.keys(key).length === 1 && "rowid" in key;
  const raw = db.prepare("SELECT " + (usesRowid ? "rowid AS rowid, *" : "*") + " FROM " + quoteIdent(table) + " WHERE " + where).get(...Object.values(key).map(fromSqlValue)) as Record<string, unknown> | undefined;
  if (!raw) return null;
  const row: Row = {};
  for (const [k, v] of Object.entries(raw)) row[k] = toSqlValue(v);
  if (usesRowid) delete row.rowid;
  return row;
}

/**
 * Applies one approved row effect to the real database with an optimistic-concurrency check:
 * the live row must still equal the snapshot "before" image (or be absent for inserts).
 */
export function applySqlRowEffect(db: DatabaseSync, e: SqlRowEffect): { ok: true } | { ok: false; conflict: boolean; detail: string } {
  const live = currentRow(db, e.table, e.key);
  const expected = e.before;
  if (canonicalize(live) !== canonicalize(expected)) {
    return { ok: false, conflict: true, detail: expected === null ? "Row already exists in production." : live === null ? "Row no longer exists in production." : "Row changed in production since the branch was taken." };
  }
  const t = quoteIdent(e.table);
  const keyCols = Object.keys(e.key);
  const where = keyCols.map((k) => quoteIdent(k) + " IS ?").join(" AND ");
  const keyVals = Object.values(e.key).map(fromSqlValue);
  if (e.kind === "sql.insert") {
    const cols = Object.keys(e.after!);
    db.prepare("INSERT INTO " + t + " (" + cols.map(quoteIdent).join(", ") + ") VALUES (" + cols.map(() => "?").join(", ") + ")").run(...cols.map((c) => fromSqlValue(e.after![c] ?? null)));
  } else if (e.kind === "sql.update") {
    db.prepare("UPDATE " + t + " SET " + e.changed.map((c) => quoteIdent(c) + " = ?").join(", ") + " WHERE " + where).run(...e.changed.map((c) => fromSqlValue(e.after![c] ?? null)), ...keyVals);
  } else {
    db.prepare("DELETE FROM " + t + " WHERE " + where).run(...keyVals);
  }
  return { ok: true };
}

/** Consistent point-in-time copy of a SQLite database (VACUUM INTO), safe while the source is in WAL mode. */
export function snapshotSqlite(src: string, dest: string): void {
  const db = new DatabaseSync(src, { readOnly: true });
  try {
    db.prepare("VACUUM INTO ?").run(dest);
  } finally {
    db.close();
  }
}
