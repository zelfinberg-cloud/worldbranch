import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sideBySide, type SideRow } from "@worldbranch/core";
import { AppShell } from "@/components/app-shell";
import { EffectReview } from "@/components/effect-review";
import { Card, Kpi, PageHeader, SignatureBadge, SimBanner, StatusPill, fmtDate } from "@/components/ui";
import { getRepository } from "@/server/context";
import { getRunView } from "@/server/services/runs";
import { HttpError } from "@/server/security/http";

export const metadata: Metadata = { title: "Effect diff" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepository();
  let view;
  try {
    view = getRunView(repo, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const { run, findings, signature, receipts } = view;
  const d = run.diff;
  const blocked: Record<string, string[]> = {};
  for (const f of findings) if (f.severity === "block") for (const eid of f.effect_ids) blocked[eid] = [...(blocked[eid] ?? []), f.rule];
  const fileRows: Record<string, SideRow[]> = {};
  for (const e of d.effects) if (e.adapter === "fs" && !e.binary) fileRows[e.id] = sideBySide(e.before_text ?? "", e.after_text ?? "");
  const blockedCount = Object.keys(blocked).length;
  return (
    <AppShell active="/runs">
      <PageHeader eyebrow="Effect diff" title={run.label} sub={<span className="mono text-[12px]">{run.id} · {d.command.join(" ") || "(no command)"} · exit {String(d.exit_code)} · {fmtDate(d.created_at)}</span>}>
        <div className="flex flex-wrap items-center gap-2"><StatusPill status={run.status} /><SignatureBadge valid={signature.valid} keyId={d.signer.key_id} /></div>
      </PageHeader>
      <div className="space-y-6 px-5 py-6 md:px-10">
        {d.simulated && <SimBanner />}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="Side effects captured" value={d.effects.length} hint={d.summary.sqlite + " sql · " + d.summary.fs + " files · " + d.summary.http + " http"} tone="brand" testId="kpi-effects" />
          <Kpi label="Promotable" value={d.effects.filter((e) => e.promotable && !blocked[e.id]).length} tone="good" hint="clean under current policy" />
          <Kpi label="Blocked by policy" value={blockedCount} tone={blockedCount ? "bad" : "default"} hint={findings.filter((f) => f.severity === "block").length + " rule(s) triggered"} testId="kpi-blocked" />
          <Kpi label="Denied egress" value={d.denied.length} hint="requests that never left the branch" />
        </div>
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0 xl:order-1">
            <EffectReview runId={run.id} effects={d.effects} blocked={blocked} initialDecisions={view.decisions} canPromote={view.canPromote} closed={run.status !== "pending"} fileRows={fileRows} />
          </div>
          <div className="space-y-6 xl:order-2">
            <Card title="Policy validation" testId="findings">
              {findings.length ? (
                <ul className="space-y-3">
                  {findings.map((f) => (
                    <li key={f.rule + f.message} className="text-[13px]">
                      <span className={"mono mr-2 rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase " + (f.severity === "block" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>{f.severity}</span>
                      <span className="mono text-[12px] text-sub">{f.rule}</span>
                      <p className="mt-1 text-ink">{f.message}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[13.5px] text-emerald-700">All policy checks passed.</p>}
              <p className="mt-4 border-t border-line pt-3 text-[12px] text-muted">Evaluated against the current policy. The signed diff recorded {d.policy.findings.length} finding(s) under policy <span className="mono">{d.policy.name}</span>.</p>
            </Card>
            {d.denied.length > 0 && (
              <Card title="Denied egress">
                <ul className="mono space-y-1.5 text-[12px]">{d.denied.map((x) => <li key={x.seq} className="break-all"><span className="text-red-700">{x.method}</span> {x.url}<p className="font-sans text-[11.5px] text-muted">{x.reason}</p></li>)}</ul>
              </Card>
            )}
            {receipts.map((r) => (
              <Card key={r.seq} title={"Receipt #" + r.seq} testId="run-receipt">
                <p className="text-[13px]">{Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => n + " " + k).join(" · ")}</p>
                <p className="mono mt-2 break-all text-[11px] text-muted">diff {r.diff_sha256.slice(0, 24)}… · by {r.promoted_by} · {fmtDate(r.promoted_at)}</p>
              </Card>
            ))}
            <Card title="Evidence">
              <ul className="space-y-2 text-[13px]">
                <li><a className="text-link hover:underline" href={"/api/runs/" + run.id}>Signed diff JSON ↗</a></li>
                <li><a className="text-link hover:underline" href="/journal">Receipt journal →</a></li>
                <li className="mono break-all text-[11px] text-muted">sha256 {signature.sha256}</li>
              </ul>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
