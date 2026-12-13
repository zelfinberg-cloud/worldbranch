import { sha256Hex } from "./crypto/hash.js";
import type { JsonValue } from "./crypto/jcs.js";

/**
 * Simulated "production" services for the fictional Northwind Outfitters demo: a Stripe-like payments API,
 * an email API and an analytics sink. Used by "worldbranch mock" and the web demo as a promotion target.
 */
export interface SimState { refunds: Record<string, JsonValue>[]; emails: Record<string, JsonValue>[]; events: Record<string, JsonValue>[] }

export function createSimProduction(opts: { apiKey?: string } = {}) {
  const state: SimState = { refunds: [], emails: [], events: [] };
  const idem = new Map<string, { status: number; body: JsonValue }>();
  const apiKey = opts.apiKey ?? "sk_sim_northwind_demo";
  function handle(method: string, path: string, headers: Record<string, string>, body: string | null): { status: number; body: JsonValue } {
    const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    if (method === "GET" && path === "/_state") return { status: 200, body: state as unknown as JsonValue };
    if (method === "POST" && path === "/_reset") {
      state.refunds.length = 0; state.emails.length = 0; state.events.length = 0; idem.clear();
      return { status: 200, body: { ok: true } };
    }
    if (method === "GET" && path === "/_sim") return { status: 200, body: { ok: true, simulated: true } };
    const key = h["idempotency-key"];
    if (key && idem.has(key)) return idem.get(key)!;
    let out: { status: number; body: JsonValue };
    if (path.startsWith("/stripe/")) {
      if (h.authorization !== "Bearer " + apiKey) return { status: 401, body: { error: { type: "authentication_error", message: "Invalid API key (simulated)." } } };
      if (method === "POST" && path === "/stripe/v1/refunds") {
        const f = Object.fromEntries(new URLSearchParams(body ?? "").entries());
        const refund = { id: "re_" + sha256Hex(key ?? body ?? "").slice(0, 14), object: "refund", charge: f.charge ?? null, amount: Number(f.amount ?? 0), status: "succeeded", simulated_production: true };
        state.refunds.push(refund);
        out = { status: 200, body: refund };
      } else out = { status: 404, body: { error: { type: "invalid_request_error", message: "Unknown endpoint (simulated)." } } };
    } else if (path.startsWith("/mail/") && method === "POST") {
      let msg: Record<string, JsonValue> = {};
      try { msg = JSON.parse(body ?? "{}") as Record<string, JsonValue>; } catch { return { status: 400, body: { error: "invalid json" } }; }
      const email = { id: "msg_" + sha256Hex(key ?? body ?? "").slice(0, 14), to: msg.to ?? null, subject: msg.subject ?? null, status: "sent", simulated_production: true };
      state.emails.push(email);
      out = { status: 202, body: email };
    } else if (path.startsWith("/analytics/") && method === "POST") {
      state.events.push({ path, simulated_production: true });
      out = { status: 202, body: { ok: true } };
    } else out = { status: 404, body: { error: "not found" } };
    if (key && out.status < 500) idem.set(key, out);
    return out;
  }
  return { state, handle, apiKey };
}
export type SimProduction = ReturnType<typeof createSimProduction>;
