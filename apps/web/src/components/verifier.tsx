"use client";

import { useState } from "react";

interface Outcome { kind: string; valid: boolean; reason: string; sha256?: string }

export function Verifier({ sampleRunId }: { sampleRunId: string }) {
  const [text, setText] = useState("");
  const [out, setOut] = useState<Outcome | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function load(url: string) {
    setOut(null); setErr(null);
    const res = await fetch(url);
    setText(JSON.stringify(await res.json(), null, 2));
  }
  function tamper() {
    try {
      const doc = JSON.parse(text);
      if (Array.isArray(doc) && doc.length) doc[0].promoted_by = "mallory";
      else if (doc.effects?.length) doc.effects[0].summary = doc.effects[0].summary + " (edited)";
      else doc.tampered = true;
      setText(JSON.stringify(doc, null, 2));
      setOut(null);
    } catch { setErr("Load or paste valid JSON first."); }
  }
  async function verify() {
    setBusy(true); setErr(null); setOut(null);
    const res = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: text });
    const json = await res.json();
    setBusy(false);
    if (res.ok) setOut(json); else setErr(json?.error?.message ?? "Verification failed.");
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => load("/api/runs/" + sampleRunId)} className="rounded-[10px] border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-paper" data-testid="load-sample">Load sample diff</button>
        <button type="button" onClick={() => load("/api/journal")} className="rounded-[10px] border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-paper" data-testid="load-journal">Load journal</button>
        <button type="button" onClick={tamper} className="rounded-[10px] border border-red-200 px-3 py-1.5 text-[13px] font-medium text-red-700 hover:bg-red-50" data-testid="tamper">Tamper one field</button>
      </div>
      <label htmlFor="verify-input" className="sr-only">Document JSON</label>
      <textarea id="verify-input" value={text} onChange={(e) => { setText(e.target.value); setOut(null); }} rows={14} spellCheck={false} className="mono w-full rounded-xl border border-line bg-paper p-3 text-[11.5px] leading-relaxed focus:border-link focus:outline-none" placeholder="Paste a worldbranch.diff.v1, a worldbranch.receipt.v1, or a JSON array of receipts" data-testid="verify-input" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={verify} disabled={busy || !text.trim()} className="rounded-[10px] bg-ink px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-40" data-testid="verify">{busy ? "Verifying…" : "Verify"}</button>
        {err && <p role="alert" className="text-[13px] text-red-700">{err}</p>}
      </div>
      {out && (
        <div role="status" data-testid="verify-result" data-overall={out.valid ? "VALID" : "INVALID"} className={"rounded-2xl border px-5 py-4 " + (out.valid ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800")}>
          <p className="text-[18px] font-bold" data-testid="verify-status">{out.valid ? "VALID" : "INVALID"} <span className="text-[13px] font-medium">· {out.kind}</span></p>
          <p className="mt-1 text-[13.5px]">{out.reason}</p>
          {out.sha256 && <p className="mono mt-2 break-all text-[11.5px] opacity-80">sha256 {out.sha256}</p>}
        </div>
      )}
    </div>
  );
}
