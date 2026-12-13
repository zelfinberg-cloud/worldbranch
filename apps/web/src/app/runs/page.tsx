import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ImportForm } from "@/components/import-form";
import { Card, Kpi, PageHeader, StatusPill, fmtDate } from "@/components/ui";
import { getRepository } from "@/server/context";

export const metadata: Metadata = { title: "Runs" };

export default async function RunsPage() {
  const repo = await getRepository();
  const runs = repo.listRuns();
  const receipts = repo.listReceipts();
  const total = runs.reduce((n, r) => n + r.diff.summary.total, 0);
  const blocked = runs.reduce((n, r) => n + r.diff.summary.blocked, 0);
  const applied = receipts.reduce((n, r) => n + r.counts.applied, 0);
  return (
    <AppShell active="/runs">
      <PageHeader eyebrow="Branches" title="Agent runs" sub="Every run executed against an isolated branch. Nothing below has touched production unless it was promoted." />
      <div className="space-y-6 px-5 py-6 md:px-10">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="Runs" value={runs.length} hint={runs.filter((r) => r.status === "pending").length + " awaiting review"} testId="kpi-runs" />
          <Kpi label="Side effects captured" value={total} hint="SQL rows, files, HTTP calls" tone="brand" />
          <Kpi label="Blocked by policy" value={blocked} tone={blocked ? "bad" : "default"} hint="never promoted" />
          <Kpi label="Effects promoted" value={applied} tone="good" hint={receipts.length + " signed receipt(s)"} />
        </div>
        <Card title="Runs" padded={false} testId="runs-table">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13.5px]">
              <thead className="text-[12px] text-muted"><tr><th scope="col" className="px-5 py-2.5 font-medium">Run</th><th scope="col" className="px-3 py-2.5 font-medium">Effects</th><th scope="col" className="px-3 py-2.5 font-medium">Blocked</th><th scope="col" className="px-3 py-2.5 font-medium">Status</th><th scope="col" className="px-5 py-2.5 font-medium">Created</th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-t border-line hover:bg-paper/60" data-testid="run-row">
                    <td className="px-5 py-3">
                      <Link href={"/runs/" + r.id} className="font-medium text-ink hover:text-link">{r.label}</Link>
                      <p className="mono text-[11px] text-muted">{r.id}{r.source === "demo" && <span className="ml-2 rounded bg-amber-100 px-1.5 py-px font-sans text-[10.5px] font-medium text-amber-800">simulated</span>}</p>
                    </td>
                    <td className="tabular px-3 py-3">{r.diff.summary.total} <span className="text-[12px] text-muted">({r.diff.summary.sqlite} sql · {r.diff.summary.fs} files · {r.diff.summary.http} http)</span></td>
                    <td className={"tabular px-3 py-3 " + (r.diff.summary.blocked ? "font-semibold text-red-600" : "text-muted")}>{r.diff.summary.blocked}</td>
                    <td className="px-3 py-3"><StatusPill status={r.status} /></td>
                    <td className="whitespace-nowrap px-5 py-3 text-[12.5px] text-sub">{fmtDate(r.created_at)}</td>
                  </tr>
                ))}
                {!runs.length && <tr><td colSpan={5} className="px-5 py-10 text-center text-sub">No runs yet. Import a diff below or run <span className="mono">worldbranch run -- node agent.mjs</span>.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Import a run from the CLI"><ImportForm /></Card>
          <Card title="Run your own agent">
            <ol className="list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-sub">
              <li>Declare state in <span className="mono text-[12.5px]">worldbranch.json</span>: SQLite files, folders, HTTP adapters.</li>
              <li><span className="mono text-[12.5px]">npx worldbranch run -- node your-agent.js</span></li>
              <li>Paste <span className="mono text-[12.5px]">.worldbranch/runs/&lt;id&gt;/diff.json</span> here to review with your team, or review in the terminal.</li>
              <li>Promote with <span className="mono text-[12.5px]">worldbranch promote --decisions</span>.</li>
            </ol>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
