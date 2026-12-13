import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "http://localhost:3400";
const SECRET = "pdl_ntfset_test_secret_0123456789";
const dir = mkdtempSync(join(tmpdir(), "wb-web-"));

type H = (req: Request, ctx: { params: Promise<Record<string, unknown>> }) => Promise<Response>;
async function call(h: unknown, method: string, path: string, opts: { body?: unknown; raw?: string; headers?: Record<string, string>; params?: Record<string, unknown>; origin?: string | null } = {}) {
  const headers: Record<string, string> = { host: "localhost:3400", ...(opts.origin === null ? {} : { origin: opts.origin ?? ORIGIN }), ...opts.headers };
  let body: string | undefined;
  if (opts.raw !== undefined) body = opts.raw;
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers["content-type"] ??= "application/json"; }
  const res = await (h as H)(new Request(ORIGIN + path, { method, headers, body }), { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, headers: res.headers, json };
}

let R: Record<string, any>;
const TICKET = "run_demo_northwind_ticket_4821";
const RETURNS = "run_demo_northwind_returns_policy";

beforeAll(async () => {
  process.env.DATABASE_URL = "file:" + join(dir, "test.db");
  for (const k of ["PADDLE_API_KEY", "PADDLE_WEBHOOK_SECRET", "WORLDBRANCH_ADMIN_TOKEN"]) delete process.env[k];
  R = {
    health: await import("../src/app/api/health/route"),
    runs: await import("../src/app/api/runs/route"),
    run: await import("../src/app/api/runs/[id]/route"),
    decisions: await import("../src/app/api/runs/[id]/decisions/route"),
    promote: await import("../src/app/api/runs/[id]/promote/route"),
    policy: await import("../src/app/api/policy/route"),
    journal: await import("../src/app/api/journal/route"),
    verify: await import("../src/app/api/verify/route"),
    checkout: await import("../src/app/api/billing/checkout/route"),
    paddle: await import("../src/app/api/webhooks/paddle/route"),
    keys: await import("../src/app/api/well-known/keys/route")
  };
}, 60_000);

describe("seed + runs", () => {
  it("seeds two simulated runs and promotes the first", async () => {
    const h = await call(R.health.GET, "GET", "/api/health");
    expect(h.json).toMatchObject({ status: "ok", runs: 2, receipts: 1 });
    const list = await call(R.runs.GET, "GET", "/api/runs");
    const byId = Object.fromEntries(list.json.runs.map((r: any) => [r.id, r]));
    expect(byId[RETURNS].status).toBe("promoted");
    expect(byId[TICKET]).toMatchObject({ status: "pending", summary: { total: 48, blocked: 41 } });
    const diff = await call(R.run.GET, "GET", "/api/runs/" + TICKET, { params: { id: TICKET } });
    expect(diff.json.schema).toBe("worldbranch.diff.v1");
    expect((await call(R.run.GET, "GET", "/api/runs/x", { params: { id: "x" } })).status).toBe(404);
  });
});

describe("review + promotion", () => {
  it("validates decisions, enforces CSRF, promotes, refuses replays", async () => {
    const diff = (await call(R.run.GET, "GET", "/api/runs/" + TICKET, { params: { id: TICKET } })).json;
    const order = diff.effects.find((e: any) => e.target.includes("orders[id=1043]")).id;
    const session = diff.effects.find((e: any) => e.target.includes("sessions")).id;
    const mail = diff.effects.find((e: any) => e.target.includes("/mail/send")).id;
    const p = { id: TICKET };
    expect((await call(R.decisions.PUT, "PUT", "/x", { params: p, body: { decisions: { [order]: "approve" } }, origin: "https://evil.example" })).status).toBe(403);
    expect((await call(R.decisions.PUT, "PUT", "/x", { params: p, body: { decisions: { nope: "approve" } } })).status).toBe(422);
    expect((await call(R.decisions.PUT, "PUT", "/x", { params: p, body: { decisions: { [order]: "maybe" } } })).status).toBe(422);
    expect((await call(R.promote.POST, "POST", "/x", { params: p })).json.error.code).toBe("NOTHING_APPROVED");
    const ok = await call(R.decisions.PUT, "PUT", "/x", { params: p, body: { decisions: { [order]: "approve", [session]: "approve", [mail]: "reject" } } });
    expect(ok.json.decisions).toEqual({ [order]: "approve", [session]: "approve", [mail]: "reject" });
    const file = await call(R.decisions.GET, "GET", "/x", { params: p });
    expect(file.json).toMatchObject({ schema: "worldbranch.decisions.v1", run_id: TICKET, approved: [order, session].sort(), rejected: [mail] });
    const pr = await call(R.promote.POST, "POST", "/x", { params: p });
    expect(pr.status).toBe(201);
    expect(pr.json.receipt).toMatchObject({ seq: 2, counts: { applied: 1, blocked: 1, rejected: 1, skipped: 45 } });
    expect((await call(R.promote.POST, "POST", "/x", { params: p })).status).toBe(409);
    expect((await call(R.decisions.PUT, "PUT", "/x", { params: p, body: { decisions: { [order]: null } } })).status).toBe(409);
    const j = await call(R.journal.GET, "GET", "/api/journal?verify=1");
    expect(j.json.verification).toMatchObject({ valid: true, count: 2 });
  });

  it("imports signed diffs and rejects tampered or duplicate ones", async () => {
    const diff = (await call(R.run.GET, "GET", "/api/runs/" + TICKET, { params: { id: TICKET } })).json;
    const copy = { ...diff, run_id: "run_imported_1" };
    expect((await call(R.runs.POST, "POST", "/api/runs", { body: copy })).json.error.code).toBe("INVALID_SIGNATURE");
    expect((await call(R.runs.POST, "POST", "/api/runs", { body: diff })).status).toBe(409);
    expect((await call(R.runs.POST, "POST", "/api/runs", { body: { schema: "x" } })).status).toBe(422);
    expect((await call(R.runs.POST, "POST", "/api/runs", { raw: "{bad", headers: { "content-type": "application/json" } })).status).toBe(400);
  });
});

describe("policy, verify, keys", () => {
  it("saves validated policies", async () => {
    expect((await call(R.policy.PUT, "PUT", "/api/policy", { body: { schema: "nope" } })).status).toBe(422);
    const saved = await call(R.policy.PUT, "PUT", "/api/policy", { body: { schema: "worldbranch.policy.v1", name: "strict", rules: { sql_protected_tables: ["customers"] } } });
    expect(saved.json).toEqual({ schema: "worldbranch.policy.v1", name: "strict", rules: { sql_protected_tables: ["customers"] } });
    expect((await call(R.policy.GET, "GET", "/api/policy")).json.name).toBe("strict");
  });
  it("verifies diffs, receipts and journals; detects tampering", async () => {
    const diff = (await call(R.run.GET, "GET", "/api/runs/" + TICKET, { params: { id: TICKET } })).json;
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: diff })).json).toMatchObject({ kind: "diff", valid: true });
    diff.effects[0].summary = "edited";
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: diff })).json).toMatchObject({ valid: false });
    const journal = (await call(R.journal.GET, "GET", "/api/journal")).json;
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: journal })).json).toMatchObject({ kind: "journal", valid: true });
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: journal[1] })).json).toMatchObject({ kind: "receipt", valid: true });
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: [journal[1]] })).json.valid).toBe(false);
    expect((await call(R.verify.POST, "POST", "/api/verify", { body: { hello: 1 } })).status).toBe(422);
    const keys = await call(R.keys.GET, "GET", "/api/well-known/keys");
    expect(keys.json.keys[0]).toMatchObject({ alg: "Ed25519" });
  });
});

describe("billing", () => {
  it("returns 503 until configured and verifies Paddle webhooks", async () => {
    expect((await call(R.checkout.POST, "POST", "/x", { body: { plan: "team" } })).status).toBe(503);
    expect((await call(R.checkout.POST, "POST", "/x", { body: { plan: "gold" } })).status).toBe(422);
    expect((await call(R.paddle.POST, "POST", "/x", { raw: "{}" })).status).toBe(503);
    process.env.PADDLE_WEBHOOK_SECRET = SECRET;
    process.env.PADDLE_PRICE_TEAM = "pri_team";
    const body = JSON.stringify({ event_id: "evt_1", event_type: "subscription.activated", occurred_at: new Date().toISOString(), data: { id: "sub_1", status: "active", customer_id: "ctm_1", items: [{ price: { id: "pri_team" } }] } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = "ts=" + ts + ";h1=" + createHmac("sha256", SECRET).update(ts + ":" + body).digest("hex");
    expect((await call(R.paddle.POST, "POST", "/x", { raw: body, headers: { "paddle-signature": "ts=" + ts + ";h1=" + "0".repeat(64) } })).status).toBe(401);
    expect((await call(R.paddle.POST, "POST", "/x", { raw: body, headers: { "paddle-signature": sig } })).json).toMatchObject({ received: true, duplicate: false, status: "processed" });
    expect((await call(R.paddle.POST, "POST", "/x", { raw: body, headers: { "paddle-signature": sig } })).json).toMatchObject({ duplicate: true });
    delete process.env.PADDLE_WEBHOOK_SECRET;
  });
});
