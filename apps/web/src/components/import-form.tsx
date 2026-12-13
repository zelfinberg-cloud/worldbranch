"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ImportForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    let body: string;
    try { body = JSON.stringify(JSON.parse(text)); } catch { setMsg("That is not valid JSON."); return; }
    const res = await fetch("/api/runs", { method: "POST", headers: { "content-type": "application/json" }, body });
    const json = await res.json();
    if (res.ok) router.push("/runs/" + json.id);
    else setMsg(json?.error?.message ?? "Import failed.");
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="diff-json" className="block text-[13px] text-sub">Paste a signed <span className="mono text-[12px]">diff.json</span>. The Ed25519 signature is checked before anything is stored.</label>
      <textarea id="diff-json" value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false} className="mono w-full rounded-xl border border-line bg-paper p-3 text-[12px] focus:border-link focus:outline-none" placeholder='{"schema":"worldbranch.diff.v1", ...}' data-testid="import-input" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!text.trim()} className="rounded-[10px] bg-ink px-4 py-2 text-[13.5px] font-semibold text-white disabled:opacity-40" data-testid="import-submit">Import run</button>
        {msg && <p role="alert" className="text-[13px] text-red-700" data-testid="import-msg">{msg}</p>}
      </div>
    </form>
  );
}
