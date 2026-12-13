import {
  DEMO_API_KEY, DEMO_KEY, blockedIds, createSimProduction, diffSha256, evaluatePolicy, parsePolicy, promote, receiptSha256, verifyDocument, verifyJournal,
  type EffectDiff, type HttpPromoter, type Policy, type Receipt, type SimProduction
} from "@worldbranch/core";
import type { Decision, Repository, RunRow } from "../repository";
import { HttpError } from "../security/http";
import { nowIso } from "../security/crypto";

const g = globalThis as unknown as { __wbSim?: SimProduction };
/** In-process simulated production services (fictional Northwind) used as the HTTP promotion target in the demo. */
export function simProduction(): SimProduction {
  g.__wbSim ??= createSimProduction({ apiKey: DEMO_API_KEY });
  return g.__wbSim;
}

const simPromoter: HttpPromoter = async (e, headers, key) => {
  const u = new URL(e.url);
  const out = simProduction().handle(e.method, u.pathname, { ...headers, "idempotency-key": key }, e.body);
  return { status: out.status, detail: "HTTP " + out.status + " (simulated production)" };
};

export function currentPolicy(repo: Repository): Policy {
  const p = repo.getPolicy();
  if (!p) throw new HttpError(500, "POLICY_MISSING", "No policy configured.");
  return p;
}

export interface RunView {
  run: RunRow;
  decisions: Record<string, Decision>;
  blocked: string[];
  findings: ReturnType<typeof evaluatePolicy>;
  signature: { valid: boolean; reason: string; sha256: string };
  receipts: Receipt[];
  canPromote: boolean;
}

export function getRunView(repo: Repository, id: string): RunView {
  const run = repo.getRun(id);
  if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "No run " + id + ".");
  const findings = evaluatePolicy(currentPolicy(repo), run.diff);
  const receipts = repo.listReceipts().filter((r) => r.run_id === id);
  return { run, decisions: repo.getDecisions(id), blocked: [...blockedIds(findings)], findings, signature: verifyDocument(run.diff), receipts, canPromote: run.source === "demo" && run.status === "pending" && Boolean(run.world_root) };
}

export function setDecisions(repo: Repository, id: string, input: unknown): Record<string, Decision> {
  const run = repo.getRun(id);
  if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "No run " + id + ".");
  if (run.status !== "pending") throw new HttpError(409, "RUN_CLOSED", "This run was already promoted.");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "INVALID_BODY", "Expected { decisions: { effect_id: 'approve' | 'reject' | null } }.");
  const d = (input as Record<string, unknown>).decisions;
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new HttpError(400, "INVALID_BODY", "Expected { decisions: {...} }.");
  const ids = new Set(run.diff.effects.map((e) => e.id));
  const clean: Record<string, Decision | null> = {};
  for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
    if (!ids.has(k)) throw new HttpError(422, "UNKNOWN_EFFECT", "Effect " + k.slice(0, 40) + " is not part of this run.");
    if (v !== "approve" && v !== "reject" && v !== null) throw new HttpError(422, "INVALID_DECISION", "Decisions must be approve, reject or null.");
    clean[k] = v;
  }
  repo.transaction(() => repo.setDecisions(id, clean, nowIso()));
  return repo.getDecisions(id);
}

export function decisionsFile(repo: Repository, id: string) {
  const run = repo.getRun(id);
  if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "No run " + id + ".");
  const d = repo.getDecisions(id);
  return { schema: "worldbranch.decisions.v1", run_id: id, diff_sha256: run.diff_sha256, approved: Object.keys(d).filter((k) => d[k] === "approve").sort(), rejected: Object.keys(d).filter((k) => d[k] === "reject").sort() };
}

let promoting = Promise.resolve();

/** Promotes a simulated demo run into its sample world + simulated production services and journals the receipt. */
export async function promoteRun(repo: Repository, id: string, opts: { now?: string; by?: string } = {}): Promise<Receipt> {
  const job = promoting.then(async () => {
    const run = repo.getRun(id);
    if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "No run " + id + ".");
    if (run.source !== "demo" || !run.world_root || !run.world_dir) throw new HttpError(409, "NO_WORLD", "Imported runs are promoted with the CLI: download the decisions file and run worldbranch promote --decisions.");
    if (run.status !== "pending") throw new HttpError(409, "RUN_CLOSED", "This run was already promoted.");
    const d = repo.getDecisions(id);
    const approve = Object.keys(d).filter((k) => d[k] === "approve");
    const reject = Object.keys(d).filter((k) => d[k] === "reject");
    if (!approve.length) throw new HttpError(422, "NOTHING_APPROVED", "Approve at least one effect first.");
    const receipt = await promote({ diff: run.diff, projectRoot: run.world_root, worldDir: run.world_dir, policy: currentPolicy(repo), approve, reject, http: { enabled: true, promoter: simPromoter, config: { credentials: { "127.0.0.1:3490": { authorization: "sim" } } }, resolveCredential: () => "Bearer " + DEMO_API_KEY }, journal: repo.listReceipts(), privateKey: DEMO_KEY.privateKey, promotedBy: opts.by ?? "web:reviewer", now: opts.now });
    repo.transaction(() => {
      repo.insertReceipt(receipt, receiptSha256(receipt), receipt.promoted_at);
      repo.setRunStatus(id, receipt.counts.applied === run.diff.effects.length ? "promoted" : "partial");
    });
    return receipt;
  });
  promoting = job.then(() => undefined, () => undefined);
  return job;
}

export function importDiff(repo: Repository, input: unknown): RunRow {
  const diff = input as EffectDiff;
  if (!diff || typeof diff !== "object" || (diff as { schema?: unknown }).schema !== "worldbranch.diff.v1" || !Array.isArray(diff.effects) || typeof diff.run_id !== "string") throw new HttpError(422, "INVALID_DIFF", "Expected a worldbranch.diff.v1 document (the diff.json written by worldbranch run).");
  if (!/^[A-Za-z0-9_.-]{1,80}$/.test(diff.run_id)) throw new HttpError(422, "INVALID_DIFF", "Invalid run_id.");
  const v = verifyDocument(diff);
  if (!v.valid) throw new HttpError(422, "INVALID_SIGNATURE", "Diff signature check failed: " + v.reason);
  if (repo.getRun(diff.run_id)) throw new HttpError(409, "RUN_EXISTS", "Run " + diff.run_id + " was already imported.");
  const row: RunRow = { id: diff.run_id, label: String(diff.label || diff.command.join(" ") || diff.run_id).slice(0, 200), source: "import", diff, diff_sha256: diffSha256(diff), world_root: null, world_dir: null, status: "pending", created_at: String(diff.created_at), imported_at: nowIso() };
  repo.insertRun(row);
  return row;
}

export function savePolicy(repo: Repository, input: unknown): Policy {
  let p: Policy;
  try {
    p = parsePolicy(input);
  } catch (e) {
    throw new HttpError(422, "INVALID_POLICY", (e as Error).message);
  }
  repo.savePolicy(p, nowIso());
  return p;
}

export type VerifyOutcome = { kind: "diff" | "receipt" | "journal"; valid: boolean; reason: string; sha256?: string; details?: unknown };

export function verifyAny(input: unknown): VerifyOutcome {
  if (Array.isArray(input)) {
    const j = verifyJournal(input as Receipt[]);
    return { kind: "journal", valid: j.valid, reason: j.valid ? "Chain of " + j.count + " receipt(s) intact." : j.errors.map((e) => "#" + e.seq + ": " + e.reason).join(" "), sha256: j.head ?? undefined, details: j };
  }
  const doc = input as { schema?: string };
  if (doc && typeof doc === "object" && (doc.schema === "worldbranch.diff.v1" || doc.schema === "worldbranch.receipt.v1")) {
    const v = verifyDocument(doc as EffectDiff);
    let valid = v.valid;
    let reason = v.reason;
    if (valid && doc.schema === "worldbranch.diff.v1") {
      const d = doc as EffectDiff;
      if (d.summary.total !== d.effects.length) { valid = false; reason = "Summary does not match effects."; }
    }
    return { kind: doc.schema === "worldbranch.diff.v1" ? "diff" : "receipt", valid, reason, sha256: v.sha256 };
  }
  throw new HttpError(422, "UNKNOWN_DOCUMENT", "Paste a worldbranch.diff.v1 document, a worldbranch.receipt.v1 receipt, or a JSON array of receipts (a journal).");
}
