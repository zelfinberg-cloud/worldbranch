import type { Effect, Policy, PolicyFinding, Statement, UnmanagedWrite } from "./types.js";
import { matchGlob, matchHost } from "./util.js";

/** Extracts (verb, table) for UPDATE/DELETE statements that carry no WHERE clause. */
export function unboundedWrites(sql: string): { verb: "DELETE" | "UPDATE"; table: string }[] {
  const out: { verb: "DELETE" | "UPDATE"; table: string }[] = [];
  const cleaned = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''");
  for (const stmt of cleaned.split(";")) {
    const m = /^\s*(DELETE\s+FROM|UPDATE(?:\s+OR\s+\w+)?)\s+["\x60[]?([A-Za-z_][\w]*)/i.exec(stmt);
    if (!m) continue;
    if (/\bWHERE\b/i.test(stmt)) continue;
    out.push({ verb: m[1]!.toUpperCase().startsWith("DELETE") ? "DELETE" : "UPDATE", table: m[2]! });
  }
  return out;
}

/** Evaluates a policy against a run's effects. "block" findings prevent promotion of the listed effects. */
export function evaluatePolicy(policy: Policy, input: { effects: Effect[]; statements: Statement[]; unmanaged_writes?: UnmanagedWrite[] }): PolicyFinding[] {
  const r = policy.rules;
  const findings: PolicyFinding[] = [];
  const { effects } = input;
  const sqlRows = effects.filter((e) => e.kind === "sql.insert" || e.kind === "sql.update" || e.kind === "sql.delete");
  if (r.sql_no_unbounded_write) {
    const seen = new Set<string>();
    for (const s of input.statements) {
      for (const w of unboundedWrites(s.sql)) {
        const tag = s.db + "|" + w.verb + "|" + w.table;
        if (seen.has(tag)) continue;
        seen.add(tag);
        const ids = sqlRows.filter((e) => e.adapter === "sqlite" && "table" in e && e.table === w.table && e.db === s.db && e.kind === (w.verb === "DELETE" ? "sql.delete" : "sql.update")).map((e) => e.id);
        findings.push({ rule: "sql_no_unbounded_write", severity: "block", message: w.verb + " on " + w.table + " without a WHERE clause (" + ids.length + " rows affected).", effect_ids: ids });
      }
    }
  }
  if (r.sql_max_rows_per_table !== undefined) {
    const by = new Map<string, string[]>();
    for (const e of sqlRows) if ("table" in e) by.set(e.db + "#" + e.table, [...(by.get(e.db + "#" + e.table) ?? []), e.id]);
    for (const [t, ids] of [...by.entries()].sort()) if (ids.length > r.sql_max_rows_per_table) findings.push({ rule: "sql_max_rows_per_table", severity: "block", message: ids.length + " rows changed in " + t + " (limit " + r.sql_max_rows_per_table + ").", effect_ids: ids });
  }
  for (const t of r.sql_protected_tables ?? []) {
    const ids = effects.filter((e) => e.adapter === "sqlite" && "table" in e && e.table === t).map((e) => e.id);
    if (ids.length) findings.push({ rule: "sql_protected_tables", severity: "block", message: "Protected table " + t + " was modified.", effect_ids: ids });
  }
  if (!r.sql_allow_schema_changes) {
    const ids = effects.filter((e) => e.kind === "sql.schema").map((e) => e.id);
    if (ids.length) findings.push({ rule: "sql_allow_schema_changes", severity: "block", message: ids.length + " schema change(s) detected; V1 never promotes DDL automatically.", effect_ids: ids });
  }
  const http = effects.filter((e) => e.kind === "http.request");
  for (const pat of r.http_deny_hosts ?? []) {
    const ids = http.filter((e) => e.kind === "http.request" && matchHost(pat, e.host)).map((e) => e.id);
    if (ids.length) findings.push({ rule: "http_deny_hosts", severity: "block", message: ids.length + " request(s) to denied host pattern " + pat + ".", effect_ids: ids });
  }
  if (r.http_max_requests !== undefined && http.length > r.http_max_requests) findings.push({ rule: "http_max_requests", severity: "block", message: http.length + " mutating HTTP requests (limit " + r.http_max_requests + ").", effect_ids: http.map((e) => e.id) });
  const fsx = effects.filter((e) => e.adapter === "fs");
  for (const g of r.fs_deny_paths ?? []) {
    const ids = fsx.filter((e) => "path" in e && (matchGlob(g, e.path) || matchGlob(g, e.path.split("/").pop() ?? ""))).map((e) => e.id);
    if (ids.length) findings.push({ rule: "fs_deny_paths", severity: "block", message: ids.length + " change(s) to denied path " + g + ".", effect_ids: ids });
  }
  if (r.fs_max_files_changed !== undefined && fsx.length > r.fs_max_files_changed) findings.push({ rule: "fs_max_files_changed", severity: "block", message: fsx.length + " files changed (limit " + r.fs_max_files_changed + ").", effect_ids: fsx.map((e) => e.id) });
  if (r.warn_unmanaged_writes && input.unmanaged_writes?.length) findings.push({ rule: "warn_unmanaged_writes", severity: "warn", message: input.unmanaged_writes.length + " write(s) outside declared roots were not isolated: " + [...new Set(input.unmanaged_writes.map((w) => w.path))].slice(0, 3).join(", "), effect_ids: [] });
  return findings;
}

export function blockedIds(findings: PolicyFinding[]): Set<string> {
  return new Set(findings.filter((f) => f.severity === "block").flatMap((f) => f.effect_ids));
}
