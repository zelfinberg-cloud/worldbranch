import type { JsonValue } from "./crypto/jcs.js";

export type SqlValue = string | number | null | { $blob: string };
export type Row = Record<string, SqlValue>;

export type EffectKind = "sql.insert" | "sql.update" | "sql.delete" | "sql.schema" | "fs.add" | "fs.modify" | "fs.delete" | "http.request";
export type AdapterName = "sqlite" | "fs" | "http";

interface EffectBase {
  /** Stable id: derived from the effect's identity (kind + target + key), so approvals survive re-runs. */
  id: string;
  kind: EffectKind;
  adapter: AdapterName;
  /** Human-readable target, e.g. "data/shop.db#orders[id=1042]". */
  target: string;
  summary: string;
  /** False when V1 cannot promote this effect automatically (e.g. schema changes). */
  promotable: boolean;
}

export interface SqlRowEffect extends EffectBase {
  kind: "sql.insert" | "sql.update" | "sql.delete";
  adapter: "sqlite";
  db: string;
  table: string;
  key: Row;
  before: Row | null;
  after: Row | null;
  changed: string[];
}

export interface SqlSchemaEffect extends EffectBase {
  kind: "sql.schema";
  adapter: "sqlite";
  db: string;
  table: string;
  before_sql: string | null;
  after_sql: string | null;
}

export interface FsEffect extends EffectBase {
  kind: "fs.add" | "fs.modify" | "fs.delete";
  adapter: "fs";
  path: string;
  before_sha256: string | null;
  after_sha256: string | null;
  binary: boolean;
  size_before: number | null;
  size_after: number | null;
  /** Inline text for review (text files up to 256 KiB); null for binary or large files. */
  before_text: string | null;
  after_text: string | null;
  lines_added: number;
  lines_removed: number;
}

export interface HttpEffect extends EffectBase {
  kind: "http.request";
  adapter: "http";
  seq: number;
  method: string;
  url: string;
  host: string;
  /** Request headers with credentials redacted. */
  headers: Record<string, string>;
  body: string | null;
  body_sha256: string | null;
  simulated_response: { adapter: string; status: number; body: JsonValue };
}

export type Effect = SqlRowEffect | SqlSchemaEffect | FsEffect | HttpEffect;

export interface Statement { seq: number; db: string; sql: string }
export interface PassthroughRequest { seq: number; method: string; url: string; status: number }
export interface DeniedRequest { seq: number; method: string; url: string; reason: string }
export interface UnmanagedWrite { seq: number; op: string; path: string }

export type Severity = "block" | "warn";
export interface PolicyFinding { rule: string; severity: Severity; message: string; effect_ids: string[] }

export interface PolicyRules {
  sql_no_unbounded_write?: boolean;
  sql_max_rows_per_table?: number;
  sql_protected_tables?: string[];
  sql_allow_schema_changes?: boolean;
  http_deny_hosts?: string[];
  http_max_requests?: number;
  fs_deny_paths?: string[];
  fs_max_files_changed?: number;
  warn_unmanaged_writes?: boolean;
}
export interface Policy { schema: "worldbranch.policy.v1"; name: string; rules: PolicyRules }

export interface Signer { alg: "Ed25519"; key_id: string; public_key: string }

export interface EffectDiff {
  schema: "worldbranch.diff.v1";
  run_id: string;
  created_at: string;
  label: string;
  project: string;
  command: string[];
  simulated: boolean;
  exit_code: number | null;
  effects: Effect[];
  statements: Statement[];
  passthrough: PassthroughRequest[];
  denied: DeniedRequest[];
  unmanaged_writes: UnmanagedWrite[];
  policy: { name: string; sha256: string; findings: PolicyFinding[] };
  summary: { total: number; sqlite: number; fs: number; http: number; blocked: number; promotable: number };
  signer: Signer;
  signature?: string;
}

export type ResultStatus = "applied" | "conflict" | "failed" | "rejected" | "blocked" | "skipped";
export interface PromotionResult { effect_id: string; kind: EffectKind; target: string; status: ResultStatus; detail: string }

export interface Receipt {
  schema: "worldbranch.receipt.v1";
  seq: number;
  prev_receipt_sha256: string | null;
  run_id: string;
  diff_sha256: string;
  promoted_at: string;
  promoted_by: string;
  decisions: { approved: string[]; rejected: string[] };
  results: PromotionResult[];
  counts: Record<ResultStatus, number>;
  signer: Signer;
  signature?: string;
}

export interface HttpConfig {
  /** host[:port][/path-prefix] patterns whose GET/HEAD requests may reach the network during a run. */
  allow_get?: string[];
  /** Simulation adapter name -> host[:port][/path-prefix] patterns. */
  adapters?: Record<string, string[]>;
  /** host[:port] -> header -> "env:VAR". Re-injected at promotion time; never stored in diffs. */
  credentials?: Record<string, Record<string, string>>;
}

export interface WorldConfig {
  project: string;
  sqlite: string[];
  fs: string[];
  http: HttpConfig;
  policy?: string;
}
