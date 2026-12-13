import { sha256Hex } from "./crypto/hash.js";
import type { JsonValue } from "./crypto/jcs.js";
import type { HttpConfig } from "./types.js";
import { matchUrlPattern } from "./util.js";

const SENSITIVE = /(authorization|cookie|token|secret|api[-_]?key|session|password)/i;
export const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function redactHeaders(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of h.entries()) out[k.toLowerCase()] = SENSITIVE.test(k) ? "[redacted]" : v;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export function adapterFor(cfg: HttpConfig, url: URL): { name: string; prefix: string } {
  for (const [name, patterns] of Object.entries(cfg.adapters ?? {})) {
    for (const p of patterns) if (matchUrlPattern(p, url)) {
      const slash = p.indexOf("/");
      return { name, prefix: slash < 0 ? "" : p.slice(slash) };
    }
  }
  return { name: "generic", prefix: "" };
}

function parseBody(body: string | null, contentType: string): Record<string, JsonValue> {
  if (!body) return {};
  try {
    if (contentType.includes("json")) {
      const v = JSON.parse(body) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, JsonValue>) : {};
    }
    if (contentType.includes("x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(body).entries());
  } catch {
    /* fall through */
  }
  return {};
}

/**
 * Simulation adapters return realistic, deterministic responses for mutating requests that were
 * captured instead of sent. They never contact the real service.
 */
export function simulateResponse(adapter: { name: string; prefix: string }, method: string, url: URL, body: string | null, contentType: string): { status: number; body: JsonValue } {
  const h = sha256Hex(method + " " + url.href + "\n" + (body ?? "")).slice(0, 14);
  const fields = parseBody(body, contentType);
  const path = url.pathname.slice(adapter.prefix.length) || "/";
  if (adapter.name === "stripe") {
    const m = /^\/v1\/(refunds|customers|charges|payment_intents|subscriptions)(?:\/([^/]+))?/.exec(path);
    const resource = m?.[1] ?? "object";
    const prefix: Record<string, string> = { refunds: "re", customers: "cus", charges: "ch", payment_intents: "pi", subscriptions: "sub", object: "obj" };
    const object = resource === "object" ? "unknown" : resource.replace(/s$/, "");
    const out: Record<string, JsonValue> = { id: m?.[2] ?? prefix[resource] + "_sim_" + h, object, livemode: false, simulated: true };
    if (resource === "refunds") Object.assign(out, { amount: Number(fields.amount ?? 0) || null, charge: fields.charge ?? null, currency: fields.currency ?? "usd", status: "pending" });
    if (method === "DELETE") out.deleted = true;
    return { status: 200, body: out };
  }
  if (adapter.name === "email") {
    return { status: 202, body: { id: "msg_sim_" + h, status: "queued", to: fields.to ?? null, simulated: true } };
  }
  return { status: 202, body: { worldbranch: "simulated", status: "pending-approval", request_id: "req_sim_" + h } };
}

export interface CapturedRequest { method: string; url: string; host: string; headers: Record<string, string>; body: string | null; body_sha256: string | null; simulated_response: { adapter: string; status: number; body: JsonValue } }

export interface InterceptorSink {
  effect(r: CapturedRequest): void;
  passthrough(r: { method: string; url: string; status: number }): void;
  denied(r: { method: string; url: string; reason: string }): void;
}

/**
 * Wraps fetch: mutating requests are captured as pending effects and answered by a simulation adapter;
 * GET/HEAD requests reach the network only when allow_get permits them; everything else is denied.
 */
export function createInterceptor(cfg: HttpConfig, realFetch: typeof fetch, sink: InterceptorSink): typeof fetch {
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const method = req.method.toUpperCase();
    if (url.protocol !== "http:" && url.protocol !== "https:") return realFetch(input, init);
    if (MUTATING.has(method)) {
      const body = req.body ? await req.text() : null;
      const contentType = req.headers.get("content-type") ?? "";
      const adapter = adapterFor(cfg, url);
      const sim = simulateResponse(adapter, method, url, body, contentType);
      sink.effect({ method, url: url.href, host: url.host, headers: redactHeaders(req.headers), body, body_sha256: body === null ? null : sha256Hex(body), simulated_response: { adapter: adapter.name, ...sim } });
      return new Response(JSON.stringify(sim.body), { status: sim.status, headers: { "content-type": "application/json", "x-worldbranch": "simulated" } });
    }
    if ((cfg.allow_get ?? []).some((p) => matchUrlPattern(p, url))) {
      const res = await realFetch(req);
      sink.passthrough({ method, url: url.href, status: res.status });
      return res;
    }
    sink.denied({ method, url: url.href, reason: "host not in http.allow_get" });
    throw new TypeError("WorldBranch denied egress: " + method + " " + url.host + " is not in http.allow_get");
  };
  return wrapped as typeof fetch;
}
