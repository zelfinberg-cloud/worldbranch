#!/usr/bin/env bash
# End-to-end CLI demo: fictional Northwind Outfitters shop + a SIMULATED support agent. Offline and deterministic.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLI="node $ROOT/packages/cli/dist/index.js"
OUT="${TMPDIR:-/tmp}/worldbranch-demo"
export DEMO_NOW="2026-12-14T09:00:00.000Z"
export NORTHWIND_STRIPE_AUTH="Bearer sk_sim_northwind_demo"
rm -rf "$OUT"
$CLI mock --port 3490 >"${TMPDIR:-/tmp}/worldbranch-mock.log" 2>&1 &
MOCK=$!
trap 'kill $MOCK 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do curl -fsS http://127.0.0.1:3490/_sim >/dev/null 2>&1 && break; sleep 0.1; done
step() { echo; echo "== $*"; }
sessions() { node -e 'const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1]);console.log(d.prepare("select count(*) n from sessions").get().n)' "$OUT/data/shop.db"; }
step "init the simulated sample project"; $CLI -C "$OUT" init --example northwind
cd "$OUT"
step "run the simulated agent inside a branch"; $CLI run --label "Support agent: resolve ticket #4821 (simulated)" -- node agent.mjs
step "production is untouched: sessions=$(sessions), refunds at mock=$(curl -fsS http://127.0.0.1:3490/_state | node -pe 'JSON.parse(require("fs").readFileSync(0)).refunds.length')"
[ "$(sessions)" = "40" ]
step "promote everything the policy allows"; $CLI promote --approve all --http
step "after promotion"
[ "$(sessions)" = "40" ] && echo "sessions still 40 (unbounded DELETE was blocked)"
node -e 'const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync("data/shop.db");console.log("order 1043:",d.prepare("select status from orders where id=1043").get().status)'
curl -fsS http://127.0.0.1:3490/_state | node -e 'const s=JSON.parse(require("fs").readFileSync(0));console.log("mock production: refunds="+s.refunds.length+" emails="+s.emails.length+" analytics="+s.events.length);if(s.refunds.length!==1||s.emails.length!==1||s.events.length!==0)process.exit(1)'
grep -q "Billing" content/faq.md && echo "content/faq.md updated"
step "promoting twice is refused"
if $CLI promote --approve all 2>&1; then echo "double promotion NOT refused"; exit 1; else echo "refused (expected)"; fi
step "verify signed diffs + receipt journal"; $CLI verify
step "tamper test"
node -e 'const fs=require("fs");const p=".worldbranch/journal/000001.json";const r=JSON.parse(fs.readFileSync(p));r.results[3].status="applied";fs.writeFileSync(p,JSON.stringify(r,null,2))'
if $CLI verify; then echo "tampering NOT detected"; exit 1; else echo "tampering detected (expected)"; fi
