import Link from "next/link";

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#1A2244" />
      <path d="M20 14v36M20 30c0-8 6-12 14-12h4" fill="none" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" />
      <circle cx="20" cy="50" r="5" fill="#F8FAFC" />
      <circle cx="20" cy="14" r="5" fill="#F8FAFC" />
      <circle cx="44" cy="18" r="6" fill="#A78BFA" />
      <path d="M38 40l5 5 9-10" fill="none" stroke="#2DD4BF" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ dark = true, size = 28 }: { dark?: boolean; size?: number }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="WorldBranch home">
      <LogoMark size={size} />
      <span className={"text-[15.5px] font-semibold tracking-tight " + (dark ? "text-white" : "text-ink")}>WorldBranch</span>
    </Link>
  );
}

export function Card({ title, action, children, className = "", padded = true, testId }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean; testId?: string }) {
  return (
    <section data-testid={testId} className={"min-w-0 rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)] " + className}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold text-ink">{title}</h2>
          {action}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, children, sub }: { eyebrow: string; title: React.ReactNode; children?: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line bg-surface px-5 py-6 md:px-10">
      <div className="min-w-0">
        <p className="mono text-[11px] uppercase tracking-[0.16em] text-muted">{eyebrow}</p>
        <h1 className="mt-1.5 break-words text-[24px] font-bold tracking-tight text-ink md:text-[27px]">{title}</h1>
        {sub && <div className="mt-1 text-[13.5px] text-sub">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export function SimBanner() {
  return (
    <div role="note" data-testid="sim-banner" className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
      <p><strong className="font-semibold">Simulated demo.</strong> Northwind Outfitters is a fictional shop and its &ldquo;AI agent&rdquo; is a scripted stand-in (no model is called). The agent really ran inside a WorldBranch branch; promotion targets the sample world and simulated production services, signed with the public demo key.</p>
    </div>
  );
}

export function Kpi({ label, value, hint, tone = "default", testId }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "default" | "bad" | "good" | "brand"; testId?: string }) {
  const color = tone === "bad" ? "text-red-600" : tone === "good" ? "text-emerald-600" : tone === "brand" ? "text-branch-deep" : "text-ink";
  return (
    <div data-testid={testId} className="rounded-2xl border border-line bg-surface px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <p className="text-[12.5px] font-medium text-muted">{label}</p>
      <p className={"tabular mt-1 text-[26px] font-bold tracking-tight " + color}>{value}</p>
      {hint && <p className="mt-0.5 text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}

export function Button({ href, children, variant = "primary", testId }: { href: string; children: React.ReactNode; variant?: "primary" | "ghost" | "dark" | "light"; testId?: string }) {
  const cls = variant === "primary" ? "bg-branch text-midnight hover:bg-violet-300" : variant === "dark" ? "bg-ink text-white hover:bg-ink/90" : variant === "light" ? "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]" : "border border-line bg-surface text-ink hover:bg-paper";
  return <Link href={href} data-testid={testId} className={"inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[14px] font-semibold transition " + cls}>{children}</Link>;
}

const STATUS: Record<string, [string, string, string]> = {
  pending: ["bg-amber-50 text-amber-800 ring-amber-200", "bg-amber-500", "Pending review"],
  promoted: ["bg-emerald-50 text-emerald-700 ring-emerald-200", "bg-emerald-500", "Promoted"],
  partial: ["bg-sky-50 text-sky-700 ring-sky-200", "bg-sky-500", "Partially promoted"]
};

export function StatusPill({ status }: { status: string }) {
  const m = STATUS[status] ?? STATUS.pending!;
  return <span data-testid="run-status" className={"inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset " + m[0]}><span className={"size-1.5 rounded-full " + m[1]} />{m[2]}</span>;
}

export function SignatureBadge({ valid, keyId }: { valid: boolean; keyId: string }) {
  return (
    <span data-testid="signature-badge" data-valid={valid ? "true" : "false"} className={"mono inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset " + (valid ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200")}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">{valid ? <path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Zm-3 9 2 2 4-4" /> : <path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Zm-2.5 6.5 5 5m0-5-5 5" />}</svg>
      {valid ? "Ed25519 verified" : "Signature invalid"} · {keyId}
    </span>
  );
}

const KIND: Record<string, string> = {
  "sql.insert": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "sql.update": "bg-amber-50 text-amber-800 ring-amber-200",
  "sql.delete": "bg-red-50 text-red-700 ring-red-200",
  "sql.schema": "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200",
  "fs.add": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "fs.modify": "bg-amber-50 text-amber-800 ring-amber-200",
  "fs.delete": "bg-red-50 text-red-700 ring-red-200",
  "http.request": "bg-violet-50 text-violet-700 ring-violet-200"
};

export function KindBadge({ kind }: { kind: string }) {
  const label = kind.split(".")[1] === "request" ? "http" : kind.split(".")[1];
  return <span className={"mono inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider ring-1 ring-inset " + (KIND[kind] ?? KIND["sql.schema"])}>{label}</span>;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }) + " UTC";
}
