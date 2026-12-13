import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { WbError } from "./crypto/errors.js";
import { sha256Hex } from "./crypto/hash.js";
import { blockedIds, evaluatePolicy } from "./policy.js";
import { diffSha256, nextReceipt, verifyDocument } from "./sign.js";
import { applySqlRowEffect } from "./sqldiff.js";
import { fileSha256 } from "./fsdiff.js";
import type { EffectDiff, FsEffect, HttpConfig, HttpEffect, Policy, PromotionResult, Receipt, SqlRowEffect } from "./types.js";
import { emptyCounts, matchHost } from "./util.js";

export type HttpPromoter = (e: HttpEffect, headers: Record<string, string>, idempotencyKey: string) => Promise<{ status: number; detail: string }>;

export interface PromoteOptions {
  diff: EffectDiff;
  /** Project root holding the real targets, and the run's branch world directory. */
  projectRoot: string;
  worldDir: string;
  policy: Policy;
  approve: string[] | "all";
  reject?: string[];
  allowBlocked?: boolean;
  /** HTTP effects are replayed only when enabled. */
  http?: { enabled: boolean; config?: HttpConfig; promoter?: HttpPromoter; resolveCredential?: (source: string) => string | undefined };
  journal: Receipt[];
  privateKey: string;
  promotedBy?: string;
  now?: string;
}

/** Default promoter: replays the captured request with fetch, an Idempotency-Key and credentials re-injected from the environment. */
export const fetchPromoter: HttpPromoter = async (e, headers, idempotencyKey) => {
  const res = await fetch(e.url, { method: e.method, headers: { ...headers, "idempotency-key": idempotencyKey }, body: e.body ?? undefined, signal: AbortSignal.timeout(15_000) });
  return { status: res.status, detail: "HTTP " + res.status };
};

function headersFor(e: HttpEffect, opts: PromoteOptions["http"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.headers)) if (v !== "[redacted]" && k !== "content-length" && k !== "idempotency-key") out[k] = v;
  const creds = opts?.config?.credentials ?? {};
  const resolve = opts?.resolveCredential ?? ((src: string) => (src.startsWith("env:") ? process.env[src.slice(4)] : undefined));
  for (const [host, hdrs] of Object.entries(creds)) {
    if (!matchHost(host, e.host)) continue;
    for (const [h, src] of Object.entries(hdrs)) {
      const v = resolve(src);
      if (v) out[h] = v;
    }
  }
  return out;
}

/**
 * Promotion engine: applies approved, policy-clean effects to the real targets with optimistic-concurrency
 * checks, then returns a signed receipt that links to the previous receipt (hash chain).
 * There is no universal rollback: applied effects are final in the target system.
 */
export async function promote(opts: PromoteOptions): Promise<Receipt> {
  const { diff } = opts;
  const v = verifyDocument(diff);
  if (!v.valid) throw new WbError("DIFF_INVALID", "Refusing to promote: " + v.reason);
  if (opts.journal.some((r) => r.diff_sha256 === v.sha256 && r.counts.applied > 0)) throw new WbError("ALREADY_PROMOTED", "Run " + diff.run_id + " was already promoted (see the receipt journal).");
  const ids = new Set(diff.effects.map((e) => e.id));
  const rejected = new Set(opts.reject ?? []);
  const approved = new Set(opts.approve === "all" ? [...ids].filter((i) => !rejected.has(i)) : opts.approve.filter((i) => !rejected.has(i)));
  for (const id of [...approved, ...rejected]) if (!ids.has(id)) throw new WbError("UNKNOWN_EFFECT", "Effect " + id + " is not part of run " + diff.run_id + ".");
  const findings = evaluatePolicy(opts.policy, diff);
  const blocked = blockedIds(findings);
  const results: PromotionResult[] = [];
  const pending: typeof diff.effects = [];
  for (const e of diff.effects) {
    const base = { effect_id: e.id, kind: e.kind, target: e.target };
    if (rejected.has(e.id)) results.push({ ...base, status: "rejected", detail: "Rejected by reviewer." });
    else if (!approved.has(e.id)) results.push({ ...base, status: "skipped", detail: "Not approved." });
    else if (blocked.has(e.id) && !opts.allowBlocked) results.push({ ...base, status: "blocked", detail: findings.filter((f) => f.severity === "block" && f.effect_ids.includes(e.id)).map((f) => f.rule).join(", ") });
    else if (!e.promotable) results.push({ ...base, status: "skipped", detail: "V1 does not promote this effect type automatically." });
    else if (e.kind === "http.request" && !opts.http?.enabled) results.push({ ...base, status: "skipped", detail: "HTTP promotion disabled (pass --http)." });
    else pending.push(e);
  }
  // SQL: one connection per database, one SAVEPOINT per effect so conflicts never half-apply a row.
  const byDb = new Map<string, SqlRowEffect[]>();
  for (const e of pending) if (e.kind === "sql.insert" || e.kind === "sql.update" || e.kind === "sql.delete") byDb.set(e.db, [...(byDb.get(e.db) ?? []), e]);
  for (const [rel, list] of byDb) {
    const db = new DatabaseSync(join(opts.projectRoot, rel));
    try {
      db.exec("BEGIN IMMEDIATE");
      for (const e of list) {
        db.exec("SAVEPOINT fx");
        try {
          const r = applySqlRowEffect(db, e);
          if (r.ok) results.push({ effect_id: e.id, kind: e.kind, target: e.target, status: "applied", detail: "1 row" });
          else results.push({ effect_id: e.id, kind: e.kind, target: e.target, status: r.conflict ? "conflict" : "failed", detail: r.detail });
          db.exec("RELEASE fx");
        } catch (err) {
          db.exec("ROLLBACK TO fx; RELEASE fx");
          results.push({ effect_id: e.id, kind: e.kind, target: e.target, status: "failed", detail: (err as Error).message.slice(0, 300) });
        }
      }
      db.exec("COMMIT");
    } finally {
      db.close();
    }
  }
  for (const e of pending) {
    if (e.adapter !== "fs") continue;
    const f = e as FsEffect;
    const real = join(opts.projectRoot, f.path);
    const branch = join(opts.worldDir, f.path);
    const r = { effect_id: f.id, kind: f.kind, target: f.target };
    if (fileSha256(real) !== f.before_sha256) { results.push({ ...r, status: "conflict", detail: "File changed in production since the branch was taken." }); continue; }
    if (f.kind === "fs.delete") { rmSync(real); results.push({ ...r, status: "applied", detail: "deleted" }); continue; }
    if (!existsSync(branch) || sha256Hex(readFileSync(branch)) !== f.after_sha256) { results.push({ ...r, status: "failed", detail: "Branch file does not match the signed diff." }); continue; }
    mkdirSync(dirname(real), { recursive: true });
    copyFileSync(branch, real);
    results.push({ ...r, status: "applied", detail: f.kind === "fs.add" ? "created" : "updated" });
  }
  const promoter = opts.http?.promoter ?? fetchPromoter;
  for (const e of pending) {
    if (e.kind !== "http.request") continue;
    const r = { effect_id: e.id, kind: e.kind, target: e.target };
    try {
      const out = await promoter(e, headersFor(e, opts.http), "wb-" + diff.run_id + "-" + e.id);
      results.push({ ...r, status: out.status >= 200 && out.status < 300 ? "applied" : "failed", detail: out.detail });
    } catch (err) {
      results.push({ ...r, status: "failed", detail: (err as Error).message.slice(0, 300) });
    }
  }
  const order = new Map(diff.effects.map((e, i) => [e.id, i]));
  results.sort((a, b) => order.get(a.effect_id)! - order.get(b.effect_id)!);
  const counts = emptyCounts();
  for (const r of results) counts[r.status]++;
  return nextReceipt(opts.journal, { run_id: diff.run_id, diff_sha256: v.sha256, promoted_at: opts.now ?? new Date().toISOString(), promoted_by: opts.promotedBy ?? "cli", decisions: { approved: [...approved].sort(), rejected: [...rejected].sort() }, results, counts }, opts.privateKey);
}
