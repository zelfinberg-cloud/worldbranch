import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, normalize } from "node:path";
import { WbError } from "./crypto/errors.js";
import { parseStrictJson } from "./crypto/jcs.js";
import type { Policy, WorldConfig } from "./types.js";

export const CONFIG_FILE = "worldbranch.json";

export const DEFAULT_POLICY: Policy = {
  schema: "worldbranch.policy.v1",
  name: "default",
  rules: {
    sql_no_unbounded_write: true,
    sql_max_rows_per_table: 25,
    sql_protected_tables: [],
    sql_allow_schema_changes: false,
    http_deny_hosts: [],
    http_max_requests: 50,
    fs_deny_paths: [".env", ".env.*", "**/*.pem", "**/*.key", "secrets/**"],
    fs_max_files_changed: 100,
    warn_unmanaged_writes: true
  }
};

function relPath(p: unknown, field: string): string {
  if (typeof p !== "string" || !p || isAbsolute(p)) throw new WbError("INVALID_CONFIG", field + " entries must be relative paths inside the project.");
  const n = normalize(p).split("\\").join("/").replace(/\/$/, "");
  if (n === ".." || n.startsWith("../")) throw new WbError("INVALID_CONFIG", field + " entries must stay inside the project.");
  return n;
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseConfig(value: unknown): WorldConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WbError("INVALID_CONFIG", "worldbranch.json must be an object.");
  const v = value as Record<string, unknown>;
  const http = (v.http && typeof v.http === "object" ? v.http : {}) as Record<string, unknown>;
  const adapters: Record<string, string[]> = {};
  for (const [k, list] of Object.entries((http.adapters ?? {}) as Record<string, unknown>)) adapters[k] = strList(list);
  const credentials: Record<string, Record<string, string>> = {};
  for (const [host, hdrs] of Object.entries((http.credentials ?? {}) as Record<string, unknown>)) {
    credentials[host] = {};
    for (const [h, src] of Object.entries((hdrs ?? {}) as Record<string, unknown>)) if (typeof src === "string") credentials[host]![h.toLowerCase()] = src;
  }
  return {
    project: typeof v.project === "string" && v.project ? v.project : "project",
    sqlite: strList(v.sqlite).map((p) => relPath(p, "sqlite")),
    fs: strList(v.fs).map((p) => relPath(p, "fs")),
    http: { allow_get: strList(http.allow_get), adapters, credentials },
    policy: typeof v.policy === "string" ? relPath(v.policy, "policy") : undefined
  };
}

export function loadConfig(projectRoot: string): WorldConfig {
  const file = join(projectRoot, CONFIG_FILE);
  if (!existsSync(file)) throw new WbError("CONFIG_NOT_FOUND", "No " + CONFIG_FILE + " in " + projectRoot + ". Run \"worldbranch init\" first.");
  return parseConfig(parseStrictJson(readFileSync(file)));
}

export function parsePolicy(value: unknown): Policy {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WbError("INVALID_POLICY", "Policy must be an object.");
  const v = value as Record<string, unknown>;
  if (v.schema !== "worldbranch.policy.v1") throw new WbError("INVALID_POLICY", "Policy schema must be worldbranch.policy.v1.");
  const r = (v.rules && typeof v.rules === "object" ? v.rules : {}) as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : undefined);
  const bool = (x: unknown) => (typeof x === "boolean" ? x : undefined);
  const rules: Policy["rules"] = {};
  const set = <K extends keyof Policy["rules"]>(k: K, val: Policy["rules"][K] | undefined) => { if (val !== undefined) rules[k] = val; };
  set("sql_no_unbounded_write", bool(r.sql_no_unbounded_write));
  set("sql_max_rows_per_table", num(r.sql_max_rows_per_table));
  set("sql_protected_tables", Array.isArray(r.sql_protected_tables) ? strList(r.sql_protected_tables) : undefined);
  set("sql_allow_schema_changes", bool(r.sql_allow_schema_changes));
  set("http_deny_hosts", Array.isArray(r.http_deny_hosts) ? strList(r.http_deny_hosts) : undefined);
  set("http_max_requests", num(r.http_max_requests));
  set("fs_deny_paths", Array.isArray(r.fs_deny_paths) ? strList(r.fs_deny_paths) : undefined);
  set("fs_max_files_changed", num(r.fs_max_files_changed));
  set("warn_unmanaged_writes", bool(r.warn_unmanaged_writes));
  return { schema: "worldbranch.policy.v1", name: typeof v.name === "string" && v.name ? v.name.slice(0, 80) : "custom", rules };
}

export function loadPolicy(projectRoot: string, config: WorldConfig): Policy {
  if (!config.policy) return DEFAULT_POLICY;
  return parsePolicy(parseStrictJson(readFileSync(join(projectRoot, config.policy))));
}
