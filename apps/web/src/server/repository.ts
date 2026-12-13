import type { DatabaseSync } from "node:sqlite";
import type { EffectDiff, Policy, Receipt } from "@worldbranch/core";

export type RunStatus = "pending" | "promoted" | "partial";
export interface RunRow { id: string; label: string; source: "demo" | "import"; diff: EffectDiff; diff_sha256: string; world_root: string | null; world_dir: string | null; status: RunStatus; created_at: string; imported_at: string }
export type Decision = "approve" | "reject";
export interface SubscriptionRow { paddle_subscription_id: string; paddle_customer_id: string | null; plan: string; status: string; current_period_end: string | null; last_event_occurred_at: string; updated_at: string }

/** Persistence boundary: the web app only talks to this interface (SQLite adapter below). */
export interface Repository {
  transaction<T>(fn: () => T): T;
  insertRun(r: RunRow): void;
  listRuns(): RunRow[];
  getRun(id: string): RunRow | null;
  setRunStatus(id: string, status: RunStatus): void;
  getDecisions(runId: string): Record<string, Decision>;
  setDecisions(runId: string, decisions: Record<string, Decision | null>, at: string): void;
  getPolicy(): Policy | null;
  savePolicy(p: Policy, at: string): void;
  listReceipts(): Receipt[];
  insertReceipt(r: Receipt, sha256: string, at: string): void;
  listSubscriptions(): SubscriptionRow[];
  getSubscription(id: string): SubscriptionRow | null;
  upsertSubscription(s: SubscriptionRow): void;
  insertWebhookEvent(e: { event_id: string; event_type: string; occurred_at: string; received_at: string }): boolean;
  completeWebhookEvent(id: string, outcome: string): void;
}

interface RawRun { id: string; label: string; source: "demo" | "import"; diff_json: string; diff_sha256: string; world_root: string | null; world_dir: string | null; status: RunStatus; created_at: string; imported_at: string }
const toRun = (r: RawRun): RunRow => ({ id: r.id, label: r.label, source: r.source, diff: JSON.parse(r.diff_json) as EffectDiff, diff_sha256: r.diff_sha256, world_root: r.world_root, world_dir: r.world_dir, status: r.status, created_at: r.created_at, imported_at: r.imported_at });

export class SqliteRepository implements Repository {
  constructor(private readonly db: DatabaseSync) {}
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  insertRun(r: RunRow): void {
    this.db.prepare("INSERT INTO runs (id, label, source, diff_json, diff_sha256, world_root, world_dir, status, created_at, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(r.id, r.label, r.source, JSON.stringify(r.diff), r.diff_sha256, r.world_root, r.world_dir, r.status, r.created_at, r.imported_at);
  }
  listRuns(): RunRow[] {
    return (this.db.prepare("SELECT * FROM runs ORDER BY created_at DESC, id").all() as unknown as RawRun[]).map(toRun);
  }
  getRun(id: string): RunRow | null {
    const r = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as unknown as RawRun | undefined;
    return r ? toRun(r) : null;
  }
  setRunStatus(id: string, status: RunStatus): void {
    this.db.prepare("UPDATE runs SET status = ? WHERE id = ?").run(status, id);
  }
  getDecisions(runId: string): Record<string, Decision> {
    const rows = this.db.prepare("SELECT effect_id, decision FROM decisions WHERE run_id = ?").all(runId) as unknown as { effect_id: string; decision: Decision }[];
    return Object.fromEntries(rows.map((r) => [r.effect_id, r.decision]));
  }
  setDecisions(runId: string, decisions: Record<string, Decision | null>, at: string): void {
    const del = this.db.prepare("DELETE FROM decisions WHERE run_id = ? AND effect_id = ?");
    const up = this.db.prepare("INSERT INTO decisions (run_id, effect_id, decision, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (run_id, effect_id) DO UPDATE SET decision = excluded.decision, updated_at = excluded.updated_at");
    for (const [id, d] of Object.entries(decisions)) {
      if (d === null) del.run(runId, id);
      else up.run(runId, id, d, at);
    }
  }
  getPolicy(): Policy | null {
    const r = this.db.prepare("SELECT policy_json FROM policy WHERE id = 1").get() as { policy_json: string } | undefined;
    return r ? (JSON.parse(r.policy_json) as Policy) : null;
  }
  savePolicy(p: Policy, at: string): void {
    this.db.prepare("INSERT INTO policy (id, policy_json, updated_at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET policy_json = excluded.policy_json, updated_at = excluded.updated_at").run(JSON.stringify(p), at);
  }
  listReceipts(): Receipt[] {
    return (this.db.prepare("SELECT receipt_json FROM receipts ORDER BY seq").all() as { receipt_json: string }[]).map((r) => JSON.parse(r.receipt_json) as Receipt);
  }
  insertReceipt(r: Receipt, sha256: string, at: string): void {
    this.db.prepare("INSERT INTO receipts (seq, run_id, receipt_json, receipt_sha256, created_at) VALUES (?, ?, ?, ?, ?)").run(r.seq, r.run_id, JSON.stringify(r), sha256, at);
  }
  listSubscriptions(): SubscriptionRow[] {
    return this.db.prepare("SELECT * FROM subscriptions ORDER BY updated_at DESC").all() as unknown as SubscriptionRow[];
  }
  getSubscription(id: string): SubscriptionRow | null {
    return (this.db.prepare("SELECT * FROM subscriptions WHERE paddle_subscription_id = ?").get(id) as unknown as SubscriptionRow | undefined) ?? null;
  }
  upsertSubscription(s: SubscriptionRow): void {
    this.db.prepare("INSERT INTO subscriptions (paddle_subscription_id, paddle_customer_id, plan, status, current_period_end, last_event_occurred_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (paddle_subscription_id) DO UPDATE SET paddle_customer_id = excluded.paddle_customer_id, plan = excluded.plan, status = excluded.status, current_period_end = excluded.current_period_end, last_event_occurred_at = excluded.last_event_occurred_at, updated_at = excluded.updated_at").run(s.paddle_subscription_id, s.paddle_customer_id, s.plan, s.status, s.current_period_end, s.last_event_occurred_at, s.updated_at);
  }
  insertWebhookEvent(e: { event_id: string; event_type: string; occurred_at: string; received_at: string }): boolean {
    const r = this.db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, event_type, occurred_at, received_at) VALUES (?, ?, ?, ?)").run(e.event_id, e.event_type, e.occurred_at, e.received_at);
    return Number(r.changes) === 1;
  }
  completeWebhookEvent(id: string, outcome: string): void {
    this.db.prepare("UPDATE webhook_events SET outcome = ? WHERE event_id = ?").run(outcome, id);
  }
}
