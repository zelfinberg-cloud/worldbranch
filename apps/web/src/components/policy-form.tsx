"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Policy } from "@worldbranch/core";

type Rules = Policy["rules"];
const toList = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div><label htmlFor={id} className="text-[14px] font-medium">{label}</label><p className="text-[12.5px] text-muted">{hint}</p></div>
      <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={"relative h-6 w-11 shrink-0 rounded-full transition " + (checked ? "bg-branch-deep" : "bg-slate-300")} data-testid={"toggle-" + id}>
        <span className={"absolute top-0.5 size-5 rounded-full bg-white shadow transition " + (checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </div>
  );
}

function NumberField({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div><label htmlFor={id} className="text-[14px] font-medium">{label}</label><p className="text-[12.5px] text-muted">{hint}</p></div>
      <input id={id} type="number" min={0} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Math.max(0, Math.floor(Number(e.target.value))))} className="tabular w-24 rounded-lg border border-line px-2.5 py-1.5 text-right text-[14px] focus:border-link focus:outline-none" data-testid={"num-" + id} />
    </div>
  );
}

function ListField({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string[] | undefined; onChange: (v: string[]) => void }) {
  return (
    <div className="py-3">
      <label htmlFor={id} className="text-[14px] font-medium">{label}</label><p className="text-[12.5px] text-muted">{hint}</p>
      <textarea id={id} rows={2} defaultValue={(value ?? []).join("\n")} onChange={(e) => onChange(toList(e.target.value))} spellCheck={false} className="mono mt-2 w-full rounded-lg border border-line bg-paper p-2.5 text-[12.5px] focus:border-link focus:outline-none" data-testid={"list-" + id} />
    </div>
  );
}

export function PolicyForm({ initial }: { initial: Policy }) {
  const router = useRouter();
  const [rules, setRules] = useState<Rules>(initial.rules);
  const [name, setName] = useState(initial.name);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof Rules>(k: K) => (v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/policy", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ schema: "worldbranch.policy.v1", name, rules }) });
    const body = await res.json();
    setMsg(res.ok ? { ok: true, text: "Policy saved." } : { ok: false, text: body?.error?.message ?? "Could not save." });
    if (res.ok) router.refresh();
  }
  return (
    <form onSubmit={save}>
      <div className="mb-2"><label htmlFor="policy-name" className="text-[13px] font-medium text-sub">Policy name</label><input id="policy-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-[14px] focus:border-link focus:outline-none" /></div>
      <h3 className="mono mt-5 text-[11px] uppercase tracking-[0.14em] text-muted">SQL</h3>
      <div className="divide-y divide-line">
        <Toggle id="sql_no_unbounded_write" label="Block DELETE / UPDATE without WHERE" hint="Statements are logged by the SQLite adapter and matched to the rows they changed." checked={!!rules.sql_no_unbounded_write} onChange={set("sql_no_unbounded_write")} />
        <NumberField id="sql_max_rows_per_table" label="Max rows changed per table" hint="Blocks every change in a table that exceeds the limit." value={rules.sql_max_rows_per_table} onChange={set("sql_max_rows_per_table")} />
        <ListField id="sql_protected_tables" label="Protected tables" hint="Any change to these tables is blocked." value={rules.sql_protected_tables} onChange={set("sql_protected_tables")} />
        <Toggle id="sql_allow_schema_changes" label="Allow schema changes in the branch" hint="Even when allowed, V1 never promotes DDL automatically." checked={!!rules.sql_allow_schema_changes} onChange={set("sql_allow_schema_changes")} />
      </div>
      <h3 className="mono mt-6 text-[11px] uppercase tracking-[0.14em] text-muted">HTTP</h3>
      <div className="divide-y divide-line">
        <ListField id="http_deny_hosts" label="Denied hosts" hint="Exact host or *.wildcard. Captured requests to these hosts are blocked." value={rules.http_deny_hosts} onChange={set("http_deny_hosts")} />
        <NumberField id="http_max_requests" label="Max mutating requests per run" hint="Blocks all HTTP effects when exceeded." value={rules.http_max_requests} onChange={set("http_max_requests")} />
      </div>
      <h3 className="mono mt-6 text-[11px] uppercase tracking-[0.14em] text-muted">Files</h3>
      <div className="divide-y divide-line">
        <ListField id="fs_deny_paths" label="Denied paths" hint="Globs such as secrets/** or **/*.pem." value={rules.fs_deny_paths} onChange={set("fs_deny_paths")} />
        <NumberField id="fs_max_files_changed" label="Max files changed per run" hint="Blocks all file effects when exceeded." value={rules.fs_max_files_changed} onChange={set("fs_max_files_changed")} />
        <Toggle id="warn_unmanaged_writes" label="Warn about writes outside declared roots" hint="Those writes were not isolated; the diff says so." checked={!!rules.warn_unmanaged_writes} onChange={set("warn_unmanaged_writes")} />
      </div>
      <div className="mt-6 flex items-center gap-3">
        <button type="submit" className="rounded-[10px] bg-ink px-4 py-2 text-[14px] font-semibold text-white hover:bg-ink/90" data-testid="save-policy">Save policy</button>
        {msg && <p role="status" className={"text-[13px] " + (msg.ok ? "text-emerald-700" : "text-red-700")} data-testid="policy-msg">{msg.text}</p>}
      </div>
    </form>
  );
}
