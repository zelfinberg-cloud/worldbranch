import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { Card, PageHeader } from "@/components/ui";
import { Verifier } from "@/components/verifier";

export const metadata: Metadata = { title: "Verify" };

export default function VerifyPage() {
  return (
    <AppShell active="/verify">
      <PageHeader eyebrow="Verification" title="Verify a diff, receipt or journal" sub="Checks the Ed25519 signature over the RFC 8785 canonical JSON and, for journals, every hash link. Nothing you paste is stored." />
      <div className="grid gap-6 px-5 py-6 md:px-10 xl:grid-cols-[1fr_340px]">
        <Card><Verifier sampleRunId="run_demo_northwind_ticket_4821" /></Card>
        <Card title="Offline, same result">
          <pre className="mono overflow-x-auto rounded-xl bg-midnight p-4 text-[12px] leading-relaxed text-white/85">npx worldbranch verify diff.json{"\n"}npx worldbranch verify .worldbranch/journal</pre>
          <p className="mt-3 text-[13px] leading-relaxed text-sub">Signature: Ed25519 over JCS(document without <span className="mono text-[12px]">signature</span>). Hash: SHA-256 of the same bytes. The receipt chain links each receipt to its predecessor&rsquo;s hash.</p>
        </Card>
      </div>
    </AppShell>
  );
}
