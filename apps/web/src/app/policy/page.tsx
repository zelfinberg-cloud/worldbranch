import type { Metadata } from "next";
import { evaluatePolicy } from "@worldbranch/core";
import { AppShell } from "@/components/app-shell";
import { PolicyForm } from "@/components/policy-form";
import { Card, PageHeader } from "@/components/ui";
import { getRepository } from "@/server/context";
import { currentPolicy } from "@/server/services/runs";

export const metadata: Metadata = { title: "Policy" };

export default async function PolicyPage() {
  const repo = await getRepository();
  const policy = currentPolicy(repo);
  const target = repo.listRuns().find((r) => r.status === "pending") ?? repo.listRuns()[0];
  const findings = target ? evaluatePolicy(policy, target.diff) : [];
  return (
    <AppShell active="/policy">
      <PageHeader eyebrow="Validation" title="Promotion policy" sub="Rules are evaluated against every Effect Diff. Effects named in a blocking finding can never be promoted, even when approved." />
      <div className="grid gap-6 px-5 py-6 md:px-10 xl:grid-cols-[1fr_380px]">
        <Card title={"Policy · " + policy.name}><PolicyForm initial={policy} /></Card>
        <Card title="Live preview" testId="policy-preview">
          {target ? (
            <>
              <p className="text-[13px] text-sub">Against <span className="font-medium text-ink">{target.label}</span> ({target.diff.effects.length} effects)</p>
              {findings.length ? (
                <ul className="mt-4 space-y-3">{findings.map((f) => <li key={f.rule + f.message} className="text-[13px]"><span className={"mono mr-2 rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase " + (f.severity === "block" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>{f.severity}</span><span className="mono text-[12px] text-sub">{f.rule}</span><p className="mt-1">{f.message}</p></li>)}</ul>
              ) : <p className="mt-4 text-[13.5px] text-emerald-700" data-testid="preview-clean">No findings: every effect would be promotable.</p>}
            </>
          ) : <p className="text-[13px] text-sub">No runs to preview against yet.</p>}
        </Card>
      </div>
    </AppShell>
  );
}
