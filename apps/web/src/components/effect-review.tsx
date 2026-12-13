"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Effect, HttpEffect, Receipt, SideRow, SqlRowEffect, SqlSchemaEffect, FsEffect } from "@worldbranch/core";
import { KindBadge } from "./ui";

type Decision = "approve" | "reject";
interface Props {
  runId: string;
  effects: Effect[];
  blocked: Record<string, string[]>;
  initialDecisions: Record<string, Decision>;
  canPromote: boolean;
  closed: boolean;
  fileRows: Record<string, SideRow[]>;
}

const fmt = (v: unknown) => (v === null || v === undefined ? "NULL" : typeof v === "object" ? "<blob>" : String(v));

function SqlDetail({ e }: { e: SqlRowEffect | SqlSchemaEffect }) {
  if (e.kind === "sql.schema") return <pre className="mono overflow-x-auto rounded-lg bg-paper p-3 text-[12px]">{(e.before_sql ?? "(none)") + "\n→\n" + (e.after_sql ?? "(dropped)")}</pre>;
  const cols = [...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})])];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-[12.5px]">
        <thead><tr className="text-muted"><th scope="col" className="py-1.5 pr-4 font-medium">Column</th><th scope="col" className="py-1.5 pr-4 font-medium">Before</th><th scope="col" className="py-1.5 font-medium">After</th></tr></thead>
        <tbody className="mono">
          {cols.map((c) => {
            const changed = e.changed.includes(c) && e.kind === "sql.update";
            return (
              <tr key={c} className={"border-t border-line " + (changed ? "bg-amber-50/70" : "")}>
                <td className="py-1.5 pr-4 text-sub">{c}{changed && <span className="sr-only"> (changed)</span>}</td>
                <td className={"py-1.5 pr-4 break-all " + (e.kind === "sql.delete" || changed ? "text-red-700" : "text-ink")}>{e.before ? fmt(e.before[c]) : "—"}</td>
                <td className={"py-1.5 break-all " + (e.kind === "sql.insert" || changed ? "text-emerald-700" : "text-ink")}>{e.after ? fmt(e.after[c]) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FileDetail({ e, rows }: { e: FsEffect; rows?: SideRow[] }) {
  if (e.binary || !rows) return <p className="text-[13px] text-sub">Binary or large file · {e.size_before ?? 0} → {e.size_after ?? 0} bytes · sha256 {e.after_sha256?.slice(0, 16) ?? "deleted"}</p>;
  const shown = rows.slice(0, 220);
  const cell = (side: SideRow["left"], tone: "del" | "add") => side ? (
    <><td className="w-10 select-none border-r border-line px-2 text-right text-muted">{side.n}</td><td className={"whitespace-pre-wrap break-all px-3 " + (side.kind === tone ? (tone === "del" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800") : "")}>{side.text || " "}</td></>
  ) : (<><td className="w-10 border-r border-line bg-paper" /><td className="bg-paper" /></>);
  return (
    <div className="overflow-x-auto rounded-lg border border-line" data-testid="file-diff">
      <table className="mono w-full min-w-[560px] table-fixed text-[12px] leading-[1.6]">
        <colgroup><col className="w-10" /><col /><col className="w-10" /><col /></colgroup>
        <thead><tr className="bg-paper text-left text-[11px] text-muted"><th scope="col" colSpan={2} className="px-3 py-1.5 font-medium">Production</th><th scope="col" colSpan={2} className="border-l border-line px-3 py-1.5 font-medium">Branch</th></tr></thead>
        <tbody>{shown.map((r, i) => <tr key={i} className="border-t border-line/60">{cell(r.left, "del")}{cell(r.right, "add")}</tr>)}</tbody>
      </table>
      {rows.length > shown.length && <p className="px-3 py-2 text-[12px] text-muted">… {rows.length - shown.length} more lines</p>}
    </div>
  );
}

function HttpDetail({ e }: { e: HttpEffect }) {
  let body = e.body ?? "";
  try { if (body && (e.headers["content-type"] ?? "").includes("json")) body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* keep raw */ }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-sub">Captured request (not sent)</p>
        <p className="mono mt-1 break-all text-[12.5px]"><span className="font-semibold text-violet-700">{e.method}</span> {e.url}</p>
        <dl className="mono mt-2 space-y-0.5 text-[12px]">{Object.entries(e.headers).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-muted">{k}:</dt><dd className={"break-all " + (v === "[redacted]" ? "text-amber-700" : "")}>{v}</dd></div>)}</dl>
        {body && <pre className="mono mt-2 max-h-56 overflow-auto rounded-lg bg-paper p-3 text-[12px]">{body}</pre>}
      </div>
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-sub">Simulated response · {e.simulated_response.adapter} adapter</p>
        <p className="mono mt-1 text-[12.5px]">HTTP {e.simulated_response.status}</p>
        <pre className="mono mt-2 max-h-56 overflow-auto rounded-lg bg-paper p-3 text-[12px]">{JSON.stringify(e.simulated_response.body, null, 2)}</pre>
      </div>
    </div>
  );
}

export function EffectReview({ runId, effects, blocked, initialDecisions, canPromote, closed, fileRows }: Props) {
  const router = useRouter();
  const [decisions, setDecisions] = useState<Record<string, Decision>>(initialDecisions);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const out: { key: string; title: string; sub: string; items: Effect[] }[] = [];
    const tables = new Map<string, Effect[]>();
    for (const e of effects) if (e.adapter === "sqlite") { const k = (e as SqlRowEffect).db + " · " + (e as SqlRowEffect).table; tables.set(k, [...(tables.get(k) ?? []), e]); }
    for (const [k, items] of tables) out.push({ key: "sql:" + k, title: k.split(" · ")[1]!, sub: "SQLite · " + k.split(" · ")[0], items });
    const files = effects.filter((e) => e.adapter === "fs");
    if (files.length) out.push({ key: "fs", title: "Files", sub: "Filesystem overlay", items: files });
    const http = effects.filter((e) => e.adapter === "http");
    if (http.length) out.push({ key: "http", title: "Outbound HTTP", sub: "Captured, answered by simulation adapters", items: http });
    return out;
  }, [effects]);

  const approvable = (e: Effect) => e.promotable && !blocked[e.id];
  async function save(next: Record<string, Decision | null>) {
    if (closed) return;
    const prev = decisions;
    const merged = { ...decisions };
    for (const [k, v] of Object.entries(next)) { if (v === null) delete merged[k]; else merged[k] = v; }
    setDecisions(merged);
    const res = await fetch("/api/runs/" + encodeURIComponent(runId) + "/decisions", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ decisions: next }) });
    if (!res.ok) { setDecisions(prev); setMsg({ tone: "err", text: (await res.json())?.error?.message ?? "Could not save the decision." }); }
  }
  const toggle = (e: Effect, d: Decision) => save({ [e.id]: decisions[e.id] === d ? null : d });
  const approveClean = () => save(Object.fromEntries(effects.filter(approvable).map((e) => [e.id, "approve" as const])));
  const rejectBlocked = () => save(Object.fromEntries(effects.filter((e) => blocked[e.id]).map((e) => [e.id, "reject" as const])));
  const clear = () => save(Object.fromEntries(Object.keys(decisions).map((k) => [k, null])));

  async function doPromote() {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/runs/" + encodeURIComponent(runId) + "/promote", { method: "POST" });
    const body = await res.json();
    setBusy(false);
    if (res.ok) { setReceipt(body.receipt); setMsg({ tone: "ok", text: "Promoted. Receipt #" + body.receipt.seq + " was signed and appended to the journal." }); router.refresh(); }
    else setMsg({ tone: "err", text: body?.error?.message ?? "Promotion failed." });
  }

  const approved = Object.values(decisions).filter((d) => d === "approve").length;
  const rejected = Object.values(decisions).filter((d) => d === "reject").length;
  const pending = effects.length - approved - rejected;

  return (
    <div className="space-y-5">
      <div className="sticky top-[88px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-sm backdrop-blur md:top-3" data-testid="review-toolbar">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="tabular rounded-lg bg-emerald-50 px-2 py-1 font-medium text-emerald-800" data-testid="count-approved">{approved} approved</span>
          <span className="tabular rounded-lg bg-red-50 px-2 py-1 font-medium text-red-700" data-testid="count-rejected">{rejected} rejected</span>
          <span className="tabular rounded-lg bg-paper px-2 py-1 font-medium text-sub">{pending} undecided</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!closed && <>
            <button type="button" onClick={approveClean} data-testid="approve-clean" className="rounded-[10px] border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-paper">Approve all clean</button>
            <button type="button" onClick={rejectBlocked} data-testid="reject-blocked" className="rounded-[10px] border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-paper">Reject blocked</button>
            <button type="button" onClick={clear} className="rounded-[10px] px-2 py-1.5 text-[13px] text-sub hover:text-ink">Clear</button>
          </>}
          <a href={"/api/runs/" + encodeURIComponent(runId) + "/decisions"} className="rounded-[10px] border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-paper" data-testid="export-decisions">Decisions file ↓</a>
          {canPromote && <button type="button" onClick={doPromote} disabled={busy || !approved} data-testid="promote" className="rounded-[10px] bg-ink px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Promoting…" : "Promote " + approved + " approved"}</button>}
        </div>
      </div>
      {msg && <p role="status" data-testid="review-msg" className={"rounded-xl px-4 py-3 text-[13.5px] " + (msg.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.text}{receipt && " " + Object.entries(receipt.counts).filter(([, n]) => n).map(([k, n]) => n + " " + k).join(" · ")}</p>}
      {!canPromote && !closed && <p className="rounded-xl bg-paper px-4 py-3 text-[13px] text-sub">This run was imported from the CLI. Record decisions here, download the decisions file, then run <span className="mono text-[12px]">worldbranch promote {runId} --decisions {runId}.decisions.json</span> next to the project.</p>}

      {groups.map((g) => {
        const open = expanded[g.key] ?? g.items.length <= 6;
        const items = open ? g.items : g.items.slice(0, 5);
        const groupBlocked = g.items.filter((e) => blocked[e.id]).length;
        return (
          <section key={g.key} className="rounded-2xl border border-line bg-surface" data-testid="effect-group" aria-label={g.title}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
              <div>
                <h3 className="text-[14.5px] font-semibold">{g.title} <span className="tabular font-normal text-muted">· {g.items.length}</span></h3>
                <p className="text-[12px] text-muted">{g.sub}</p>
              </div>
              {groupBlocked > 0 && <span className="rounded-md bg-red-50 px-2 py-0.5 text-[12px] font-medium text-red-700 ring-1 ring-inset ring-red-200">{groupBlocked} blocked by policy</span>}
            </header>
            <ul className="divide-y divide-line">
              {items.map((e) => {
                const d = decisions[e.id];
                const reasons = blocked[e.id];
                return (
                  <li key={e.id} data-testid="effect-row" data-effect={e.id} data-decision={d ?? "none"} className={"flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-start " + (reasons ? "bg-red-50/30" : "")}>
                    <details className="group min-w-0 flex-1">
                      <summary className="flex cursor-pointer list-none items-start gap-2.5 [&::-webkit-details-marker]:hidden">
                        <svg width="14" height="14" viewBox="0 0 24 24" className="mt-1 shrink-0 text-muted transition group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
                        <KindBadge kind={e.kind} />
                        <span className="min-w-0">
                          <span className="block break-words text-[13.5px] text-ink">{e.summary}</span>
                          <span className="mono block text-[11px] text-muted">{e.id}{reasons && <span className="ml-2 font-sans font-medium text-red-700">Blocked: {reasons.join(", ")}</span>}{!e.promotable && <span className="ml-2 font-sans text-fuchsia-700">Not auto-promotable in V1</span>}</span>
                        </span>
                      </summary>
                      <div className="mt-3 pl-6">
                        {e.adapter === "sqlite" && <SqlDetail e={e as SqlRowEffect | SqlSchemaEffect} />}
                        {e.adapter === "fs" && <FileDetail e={e as FsEffect} rows={fileRows[e.id]} />}
                        {e.adapter === "http" && <HttpDetail e={e as HttpEffect} />}
                      </div>
                    </details>
                    <div className="flex shrink-0 gap-1.5 pl-6 sm:pl-0" role="group" aria-label={"Decision for " + e.id}>
                      <button type="button" disabled={closed || !approvable(e)} aria-pressed={d === "approve"} onClick={() => toggle(e, "approve")} data-testid="approve" title={reasons ? "Blocked by policy" : undefined} className={"rounded-lg px-2.5 py-1 text-[12.5px] font-medium ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-35 " + (d === "approve" ? "bg-emerald-600 text-white ring-emerald-600" : "bg-surface text-emerald-700 ring-emerald-200 hover:bg-emerald-50")}>Approve</button>
                      <button type="button" disabled={closed} aria-pressed={d === "reject"} onClick={() => toggle(e, "reject")} data-testid="reject" className={"rounded-lg px-2.5 py-1 text-[12.5px] font-medium ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-35 " + (d === "reject" ? "bg-red-600 text-white ring-red-600" : "bg-surface text-red-700 ring-red-200 hover:bg-red-50")}>Reject</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {g.items.length > 6 && <button type="button" onClick={() => setExpanded({ ...expanded, [g.key]: !open })} className="w-full border-t border-line px-5 py-2.5 text-left text-[13px] font-medium text-link hover:bg-paper" aria-expanded={open}>{open ? "Show fewer" : "Show all " + g.items.length}</button>}
          </section>
        );
      })}
    </div>
  );
}
