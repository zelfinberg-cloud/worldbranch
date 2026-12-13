import type { Metadata } from "next";
import Link from "next/link";
import { receiptSha256, verifyJournal } from "@worldbranch/core";
import { AppShell } from "@/components/app-shell";
import { Card, PageHeader, fmtDate } from "@/components/ui";
import { getRepository } from "@/server/context";

export const metadata: Metadata = { title: "Receipt journal" };

export default async function JournalPage() {
  const receipts = (await getRepository()).listReceipts();
  const v = verifyJournal(receipts);
  return (
    <AppShell active="/journal">
      <PageHeader eyebrow="Audit" title="Receipt journal" sub="One Ed25519-signed receipt per promotion. Each receipt commits to the SHA-256 of the previous one, so edits, deletions and reordering are detectable.">
        <a href="/api/journal" className="rounded-[10px] border border-line px-3.5 py-2 text-[13.5px] font-medium hover:bg-paper">Download JSON ↓</a>
      </PageHeader>
      <div className="space-y-6 px-5 py-6 md:px-10">
        <div data-testid="chain-status" data-valid={v.valid ? "true" : "false"} className={"flex flex-wrap items-center gap-3 rounded-2xl border px-5 py-4 " + (v.valid ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800")}>
          <strong className="text-[14.5px]">{v.valid ? "Chain intact" : "Chain broken"}</strong>
          <span className="text-[13px]">{v.count} receipt(s){v.head && <> · head <span className="mono">{v.head.slice(0, 20)}…</span></>}</span>
          {!v.valid && <span className="text-[13px]">{v.errors.map((e) => "#" + e.seq + ": " + e.reason).join(" ")}</span>}
        </div>
        {receipts.length === 0 && <Card><p className="text-[14px] text-sub">No promotions yet. Approve effects on a run and promote them.</p></Card>}
        <ol className="space-y-4">
          {[...receipts].reverse().map((r) => (
            <li key={r.seq} data-testid="receipt">
              <Card title={<span>Receipt #{r.seq} · <Link href={"/runs/" + r.run_id} className="text-link hover:underline">{r.run_id}</Link></span>} action={<span className="text-[12.5px] text-muted">{fmtDate(r.promoted_at)} · {r.promoted_by}</span>}>
                <div className="flex flex-wrap gap-2 text-[12.5px]">
                  {Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => <span key={k} className={"tabular rounded-lg px-2 py-1 font-medium " + (k === "applied" ? "bg-emerald-50 text-emerald-800" : k === "blocked" || k === "conflict" || k === "failed" ? "bg-red-50 text-red-700" : "bg-paper text-sub")}>{n} {k}</span>)}
                </div>
                <dl className="mono mt-4 grid gap-1 text-[11.5px] text-sub sm:grid-cols-[120px_1fr]">
                  <dt className="text-muted">receipt sha256</dt><dd className="break-all">{receiptSha256(r)}</dd>
                  <dt className="text-muted">prev receipt</dt><dd className="break-all">{r.prev_receipt_sha256 ?? "(genesis)"}</dd>
                  <dt className="text-muted">diff sha256</dt><dd className="break-all">{r.diff_sha256}</dd>
                  <dt className="text-muted">signer</dt><dd className="break-all">{r.signer.key_id}</dd>
                </dl>
                <details className="mt-3">
                  <summary className="cursor-pointer text-[13px] font-medium text-link">{r.results.length} effect results</summary>
                  <ul className="mt-2 divide-y divide-line text-[12.5px]">{r.results.map((x) => <li key={x.effect_id} className="flex flex-wrap justify-between gap-2 py-1.5"><span className="mono break-all">{x.target}</span><span className={x.status === "applied" ? "text-emerald-700" : x.status === "blocked" || x.status === "conflict" || x.status === "failed" ? "text-red-700" : "text-muted"}>{x.status} · {x.detail}</span></li>)}</ul>
                </details>
              </Card>
            </li>
          ))}
        </ol>
      </div>
    </AppShell>
  );
}
