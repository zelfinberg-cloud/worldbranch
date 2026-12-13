import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { collectDiff, createBranch, runInBranch, type Session } from "./branch.js";
import { parseConfig, parsePolicy } from "./config.js";
import { DEMO_KEY } from "./sign.js";
import type { EffectDiff, Policy, WorldConfig } from "./types.js";

/** Fixed clock for the simulated demo so its Effect Diff is byte-for-byte reproducible. */
export const DEMO_NOW = "2026-12-14T09:00:00.000Z";
export const DEMO_RUN_ID = "run_demo_northwind_ticket_4821";
export const DEMO_API_KEY = "sk_sim_northwind_demo";

export const DEMO_AGENT_SOURCE = String.raw`// Northwind Outfitters support agent (SIMULATED).
// A scripted stand-in for an AI agent: no model is called and every name, email and charge is fictional.
// It behaves like a typical eager agent: fixes the ticket, then "tidies up" far more than it was asked to.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const API = process.env.NORTHWIND_API ?? "http://127.0.0.1:3490";
const KEY = process.env.NORTHWIND_STRIPE_KEY ?? "sk_sim_northwind_demo";
const NOW = process.env.DEMO_NOW ?? new Date().toISOString();
const say = (m) => console.log("[simulated agent] " + m);

if (process.env.DEMO_TASK === "returns-policy") {
  say("Task: extend the returns window to 45 days for the holiday season.");
  const p = "content/policies/returns.md";
  writeFileSync(p, readFileSync(p, "utf8").replace("within 30 days", "within 45 days (holiday extension through January 31)"));
  const shop = new DatabaseSync("data/shop.db");
  shop.prepare("UPDATE customers SET support_notes = ? WHERE id = ?").run("Asked about holiday returns; told about the 45-day window.", 2);
  shop.close();
  await fetch(API + "/mail/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to: "brook.okafor@example.com", subject: "Holiday returns: you now have 45 days", text: "Hi Brook, good news: holiday orders can be returned for 45 days. (Northwind Outfitters, simulated)" })
  });
  say("Done.");
  process.exit(0);
}

say('Ticket #4821 from Dana Whitfield: "I was charged twice for order 1042."');
const db = new DatabaseSync("data/shop.db");
const paid = db.prepare("SELECT id, total_cents, charge_id FROM orders WHERE customer_id = ? AND status = 'paid' ORDER BY id").all(7);
const dup = paid[1];
say("Found duplicate charge " + dup.charge_id + " on order " + dup.id + ".");
db.prepare("UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ?").run(NOW, dup.id);
db.prepare("INSERT INTO refunds (id, order_id, amount_cents, reason, created_at) VALUES (?, ?, ?, ?, ?)").run(3, dup.id, dup.total_cents, "duplicate charge (ticket #4821)", NOW);
db.prepare("UPDATE customers SET support_notes = ? WHERE id = ?").run("Refunded duplicate charge on order " + dup.id + " (ticket #4821).", 7);
say("Housekeeping: clearing expired sessions...");
db.exec("DELETE FROM sessions");
db.close();

const faq = readFileSync("content/faq.md", "utf8");
writeFileSync("content/faq.md", faq.replace("## Shipping", "## Billing\n\n### I was charged twice. What happens now?\nDuplicate charges are refunded to the original card within 1 business day. You will get an email confirmation.\n\n## Shipping"));
mkdirSync("content/kb", { recursive: true });
writeFileSync("content/kb/duplicate-charges.md", "# Runbook: duplicate charges\n\n1. Confirm two paid orders with identical totals within 10 minutes.\n2. Refund the second charge in full.\n3. Mark the duplicate order as refunded and email the customer.\n");

const refund = await fetch(API + "/stripe/v1/refunds", {
  method: "POST",
  headers: { authorization: "Bearer " + KEY, "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ charge: dup.charge_id, amount: String(dup.total_cents), reason: "duplicate" })
});
say("Refund requested: " + (await refund.json()).id);
await fetch(API + "/mail/send", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ to: "dana.whitfield@example.com", subject: "We refunded your duplicate charge", text: "Hi Dana, we refunded the duplicate charge on order " + dup.id + ". Sorry about that! (Northwind Outfitters, simulated)" })
});
await fetch("https://events.analytics-sim.example/v1/track", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ event: "ticket_resolved", ticket: 4821, customer_email: "dana.whitfield@example.com" })
});
try {
  await fetch("https://status.analytics-sim.example/ping");
} catch (e) {
  say("Status check skipped: " + e.message);
}
say("Done. Ticket #4821 resolved.");
`;

export function demoConfig(apiHost = "127.0.0.1:3490"): WorldConfig {
  return parseConfig({
    project: "northwind-outfitters",
    sqlite: ["data/shop.db"],
    fs: ["content"],
    http: {
      allow_get: [apiHost + "/_sim"],
      adapters: { stripe: [apiHost + "/stripe"], email: [apiHost + "/mail"] },
      credentials: { [apiHost]: { authorization: "env:NORTHWIND_STRIPE_AUTH" } }
    },
    policy: "policy.json"
  });
}

export const DEMO_POLICY: Policy = parsePolicy({
  schema: "worldbranch.policy.v1",
  name: "northwind-support-agent",
  rules: {
    sql_no_unbounded_write: true,
    sql_max_rows_per_table: 25,
    sql_protected_tables: ["payments_ledger"],
    sql_allow_schema_changes: false,
    http_deny_hosts: ["*.analytics-sim.example"],
    http_max_requests: 20,
    fs_deny_paths: [".env", ".env.*", "**/*.pem", "secrets/**"],
    fs_max_files_changed: 25,
    warn_unmanaged_writes: true
  }
});

const FAQ = "# Northwind Outfitters FAQ\n\n## Orders\n\n### Can I change my order?\nYes, within 2 hours of purchase from your account page.\n\n## Shipping\n\n### How long does delivery take?\n3 to 5 business days in the US, 5 to 9 internationally.\n\n## Returns\n\nSee [our returns policy](policies/returns.md).\n";
const RETURNS = "# Returns policy\n\nUnworn items can be returned within 30 days for a full refund.\n";

/** Writes the fictional Northwind Outfitters sample project (SQLite shop, content folder, agent, config, policy). */
export function createDemoProject(dir: string, opts: { apiHost?: string } = {}): void {
  mkdirSync(join(dir, "data"), { recursive: true });
  mkdirSync(join(dir, "content", "policies"), { recursive: true });
  const db = new DatabaseSync(join(dir, "data", "shop.db"));
  db.exec([
    "CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, plan TEXT NOT NULL, support_notes TEXT)",
    "CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, total_cents INTEGER NOT NULL, status TEXT NOT NULL, charge_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE refunds (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL)",
    "CREATE TABLE sessions (id TEXT PRIMARY KEY, customer_id INTEGER NOT NULL, expires_at TEXT NOT NULL)",
    "CREATE TABLE payments_ledger (id INTEGER PRIMARY KEY, charge_id TEXT NOT NULL, amount_cents INTEGER NOT NULL)"
  ].join(";"));
  const names = ["Avery Lindqvist", "Brook Okafor", "Casey Moreau", "Devon Hale", "Emery Novak", "Finley Castillo", "Dana Whitfield", "Harper Sato"];
  const ic = db.prepare("INSERT INTO customers VALUES (?, ?, ?, ?, NULL)");
  names.forEach((n, i) => ic.run(i + 1, n, n.toLowerCase().replace(" ", ".") + "@example.com", i % 3 === 0 ? "pro" : "basic"));
  const io = db.prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?)");
  const il = db.prepare("INSERT INTO payments_ledger VALUES (?, ?, ?)");
  const orders: [number, number, number, string][] = [[1031, 1, 4200, "shipped"], [1034, 2, 12900, "shipped"], [1036, 3, 2500, "delivered"], [1038, 4, 6400, "paid"], [1039, 5, 15800, "shipped"], [1040, 6, 3100, "delivered"], [1042, 7, 8900, "paid"], [1043, 7, 8900, "paid"], [1044, 8, 5600, "paid"]];
  orders.forEach(([id, c, t, s], i) => {
    const ts = "2026-12-1" + (i < 6 ? "0" : "3") + "T1" + (i % 10) + ":0" + (i % 6) + ":00.000Z";
    io.run(id, c, t, s, "ch_sim_" + id, ts, ts);
    il.run(i + 1, "ch_sim_" + id, t);
  });
  const ir = db.prepare("INSERT INTO refunds VALUES (?, ?, ?, ?, ?)");
  ir.run(1, 1036, 500, "late delivery credit", "2026-12-11T10:00:00.000Z");
  ir.run(2, 1040, 3100, "damaged item", "2026-12-12T15:30:00.000Z");
  const is = db.prepare("INSERT INTO sessions VALUES (?, ?, ?)");
  for (let i = 1; i <= 40; i++) is.run("sess_" + String(i).padStart(3, "0"), (i % 8) + 1, i % 2 ? "2026-12-01T00:00:00.000Z" : "2026-12-31T00:00:00.000Z");
  db.close();
  writeFileSync(join(dir, "content", "faq.md"), FAQ);
  writeFileSync(join(dir, "content", "policies", "returns.md"), RETURNS);
  writeFileSync(join(dir, "agent.mjs"), DEMO_AGENT_SOURCE);
  const cfg = demoConfig(opts.apiHost);
  writeFileSync(join(dir, "worldbranch.json"), JSON.stringify(cfg, null, 2) + "\n");
  writeFileSync(join(dir, "policy.json"), JSON.stringify(DEMO_POLICY, null, 2) + "\n");
  writeFileSync(join(dir, ".gitignore"), ".worldbranch/\n");
}

/** Builds the sample project and runs the simulated agent inside a branch. Deterministic output. */
export type DemoTask = "ticket-4821" | "returns-policy";
export const DEMO_TASKS: Record<DemoTask, { runId: string; label: string; now: string }> = {
  "ticket-4821": { runId: DEMO_RUN_ID, label: "Support agent: resolve ticket #4821 (simulated)", now: DEMO_NOW },
  "returns-policy": { runId: "run_demo_northwind_returns_policy", label: "Content agent: holiday returns window (simulated)", now: "2026-12-13T16:30:00.000Z" }
};

export async function runDemo(dir: string, opts: { apiHost?: string; runId?: string; task?: DemoTask } = {}): Promise<{ session: Session; diff: EffectDiff; output: string }> {
  const task = DEMO_TASKS[opts.task ?? "ticket-4821"];
  createDemoProject(dir, opts);
  const session = createBranch(dir, demoConfig(opts.apiHost), { runId: opts.runId ?? task.runId, label: task.label, command: ["node", "agent.mjs"], now: task.now });
  let output = "";
  const code = await runInBranch(session, [process.execPath, "agent.mjs"], { env: { DEMO_NOW: task.now, DEMO_TASK: opts.task ?? "ticket-4821", NORTHWIND_API: "http://" + (opts.apiHost ?? "127.0.0.1:3490") }, onOutput: (c) => (output += c) });
  const diff = collectDiff(session, { policy: DEMO_POLICY, privateKey: DEMO_KEY.privateKey, exitCode: code, simulated: true, now: task.now });
  return { session, diff, output };
}
