import Link from "next/link";
import { Button, Logo } from "@/components/ui";
import { PLANS } from "@/server/services/plans";

const PIPELINE = ["Production state", "Isolated branch", "Agent execution", "Effect diff", "Validation", "Approved promotion"];

const FEATURES = [
  { t: "SQLite, row by row", d: "Each declared database is snapshotted with VACUUM INTO. After the run you get inserts, updates and deletes per primary key, with before/after images and changed columns highlighted." },
  { t: "Files, line by line", d: "Declared folders are copied into the branch and node:fs calls are redirected there. Reviewers see created, modified and deleted files as side-by-side diffs." },
  { t: "Outbound HTTP, captured", d: "Mutating fetch calls (POST, PUT, PATCH, DELETE) are recorded as pending effects and answered by simulation adapters (Stripe-like, email, generic). GETs only pass when allowlisted." },
  { t: "Policies that block", d: "Stop DELETE or UPDATE without WHERE, too many rows per table, protected tables, denied hosts, secret paths and schema changes before anything can be promoted." },
  { t: "Signed, verifiable evidence", d: "Every Effect Diff and promotion receipt is RFC 8785 canonical JSON signed with Ed25519. Receipts are hash-chained, so a removed or edited entry breaks verification." },
  { t: "CI-native", d: "A GitHub Action runs your agent task under WorldBranch and posts the Effect Diff as a job summary. It can fail the build when policy blocks an effect." }
];

export default function Landing() {
  return (
    <div className="bg-paper">
      <div className="relative overflow-hidden bg-midnight text-white">
        <div className="wb-glow pointer-events-none absolute inset-0" aria-hidden="true" />
        <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Logo />
          <nav aria-label="Site" className="flex items-center gap-1 text-[13.5px] text-white/70">
            <a href="#how" className="hidden rounded-lg px-3 py-1.5 hover:text-white sm:inline">How it works</a>
            <a href="#pricing" className="hidden rounded-lg px-3 py-1.5 hover:text-white sm:inline">Pricing</a>
            <a href="https://github.com/zelfinberg-cloud/worldbranch" className="rounded-lg px-3 py-1.5 hover:text-white">GitHub</a>
            <Link href="/runs" className="ml-1 rounded-[10px] bg-white/10 px-3.5 py-1.5 font-medium text-white hover:bg-white/15">Dashboard</Link>
          </nav>
        </header>
        <section className="relative mx-auto grid max-w-6xl gap-12 px-6 pb-20 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div>
            <p className="mono inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11.5px] uppercase tracking-[0.14em] text-branch">Open source · Apache-2.0 · Node 22+</p>
            <h1 className="mt-5 text-[40px] font-bold leading-[1.06] tracking-tight md:text-[54px]">Sandboxes isolate code.<br /><span className="text-branch">WorldBranch isolates consequences.</span></h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-white/70">Run an AI agent against a branch of your production state. Every row it changes, file it writes and API call it fires lands in a signed <strong className="font-semibold text-white">Effect Diff</strong>. You approve what should happen, and only that is promoted.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="/runs/run_demo_northwind_ticket_4821" testId="cta-demo">Open the live demo →</Button>
              <Button href="#quickstart" variant="light">Quickstart</Button>
            </div>
            <p className="mt-4 text-[12.5px] text-white/45">The demo replays a scripted, clearly simulated agent against a fictional shop. No sign-up needed.</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-panel/90 shadow-2xl shadow-black/40 backdrop-blur" aria-label="Example terminal session">
            <div className="flex items-center gap-1.5 border-b border-white/[0.07] px-4 py-3"><span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-white/15" /><span className="mono ml-3 text-[11.5px] text-white/40">~/northwind</span></div>
            <pre className="mono overflow-x-auto px-5 py-4 text-[12.5px] leading-[1.75] text-white/80"><span className="text-branch">$</span> npx worldbranch run -- node agent.mjs{"\n"}<span className="text-white/40">branched 2 targets · side effects are captured, not applied</span>{"\n\n"}<span className="text-white">SQLite (43)</span>{"\n"}  <span className="text-amber-300">~</span> UPDATE orders SET status WHERE id=1043{"\n"}  <span className="text-emerald-300">+</span> INSERT INTO refunds (id=3){"\n"}  <span className="text-red-300">-</span> DELETE FROM sessions × 40  <span className="text-red-300">BLOCKED</span>{"\n"}<span className="text-white">Files (2)</span>{"\n"}  <span className="text-amber-300">~</span> content/faq.md (+5 −0){"\n"}<span className="text-white">HTTP, captured not sent (3)</span>{"\n"}  <span className="text-violet-300">›</span> POST /stripe/v1/refunds → simulated 200{"\n"}  <span className="text-violet-300">›</span> POST events.analytics… <span className="text-red-300">BLOCKED</span>{"\n\n"}<span className="text-white">48 effects</span> · <span className="text-emerald-300">7 promotable</span> · <span className="text-red-300">41 blocked</span>{"\n"}<span className="text-branch">$</span> npx worldbranch promote --approve all --http{"\n"}<span className="text-emerald-300">7 applied</span>, 41 blocked · receipt #1 signed</pre>
          </div>
        </section>
      </div>

      <section id="how" className="mx-auto max-w-6xl px-6 py-16">
        <p className="mono text-[11.5px] uppercase tracking-[0.16em] text-muted">How it works</p>
        <h2 className="mt-2 max-w-2xl text-[30px] font-bold tracking-tight">A parallel world for every agent run</h2>
        <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-6" aria-label="Pipeline">
          {PIPELINE.map((s, i) => (
            <li key={s} className="relative rounded-2xl border border-line bg-surface px-4 py-4">
              <span className="mono text-[11px] text-branch-deep">0{i + 1}</span>
              <p className="mt-1 text-[14px] font-semibold">{s}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t} className="rounded-2xl border border-line bg-surface p-6">
              <h3 className="text-[16px] font-semibold">{f.t}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-sub">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="quickstart" className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-2">
          <div>
            <p className="mono text-[11.5px] uppercase tracking-[0.16em] text-muted">Quickstart</p>
            <h2 className="mt-2 text-[30px] font-bold tracking-tight">Three commands, no account</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-sub">Declare which databases, folders and HTTP services your agent may touch in <span className="mono text-[13px]">worldbranch.json</span>. WorldBranch loads an interceptor into every Node process the command starts, so your agent code stays unchanged.</p>
          </div>
          <pre className="mono overflow-x-auto rounded-2xl bg-midnight p-5 text-[12.5px] leading-[1.8] text-white/85"><span className="text-white/40"># try the bundled simulated example</span>{"\n"}npx worldbranch init --example northwind{"\n"}npx worldbranch run -- node agent.mjs{"\n"}npx worldbranch promote --approve all{"\n\n"}<span className="text-white/40"># verify signatures and the receipt chain</span>{"\n"}npx worldbranch verify</pre>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16" aria-labelledby="limits">
        <p className="mono text-[11.5px] uppercase tracking-[0.16em] text-muted">Honest limits</p>
        <h2 id="limits" className="mt-2 text-[30px] font-bold tracking-tight">What V1 does not do</h2>
        <ul className="mt-6 grid gap-3 text-[14.5px] leading-relaxed text-sub md:grid-cols-2">
          <li className="rounded-2xl border border-line bg-surface p-5"><strong className="text-ink">No universal rollback.</strong> Promotion applies effects to real systems. Once an approved API call is sent, undoing it is that API&rsquo;s business, not ours.</li>
          <li className="rounded-2xl border border-line bg-surface p-5"><strong className="text-ink">Arbitrary APIs can&rsquo;t be simulated generically.</strong> V1 ships a few adapters (Stripe-like, email, generic 202). Unknown APIs get a generic simulated response that your agent may not expect.</li>
          <li className="rounded-2xl border border-line bg-surface p-5"><strong className="text-ink">Node-level interception.</strong> fetch, node:fs and node:sqlite are covered. Raw sockets, node:http, native drivers, other languages and Postgres are not intercepted yet; writes outside declared roots are reported as warnings.</li>
          <li className="rounded-2xl border border-line bg-surface p-5"><strong className="text-ink">Snapshots are copies.</strong> Branching copies declared databases and folders (reflink where the filesystem supports it), so it suits app-sized state, not terabytes.</li>
        </ul>
      </section>

      <section id="pricing" className="border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <p className="mono text-[11.5px] uppercase tracking-[0.16em] text-muted">Pricing</p>
          <h2 className="mt-2 text-[30px] font-bold tracking-tight">Free to self-host. Hosted review when you need a team.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((p) => (
              <div key={p.id} className={"rounded-2xl border p-6 " + (p.id === "team" ? "border-branch-deep ring-1 ring-branch-deep" : "border-line")}>
                <h3 className="text-[15px] font-semibold">{p.name}</h3>
                <p className="mt-2"><span className="text-[30px] font-bold tracking-tight">${p.price}</span><span className="text-[13px] text-muted">{p.price ? " / month" : " forever"}</span></p>
                <p className="mt-2 text-[13.5px] text-sub">{p.blurb}</p>
                <ul className="mt-4 space-y-1.5 text-[13px] text-sub">{p.features.map((f) => <li key={f} className="flex gap-2"><span className="text-branch-deep" aria-hidden="true">✓</span>{f}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[12.5px] text-muted">Payments are handled by Paddle as merchant of record. Hosted plans are in early access; see <Link href="/settings" className="text-link hover:underline">Settings &amp; billing</Link>.</p>
        </div>
      </section>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-8 text-[12.5px] text-muted">
        <span>© 2026 Zelfinberg Studios · WorldBranch is Apache-2.0 open source.</span>
        <span className="mono">worldbranch.diff.v1 · worldbranch.receipt.v1</span>
      </footer>
    </div>
  );
}
