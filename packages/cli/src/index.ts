#!/usr/bin/env node
import { existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import {
  CONFIG_FILE, DEFAULT_POLICY, STATE_DIR, WbError, appendReceipt, blockedIds, collectDiff, createBranch, createDemoProject, diffSha256,
  listRunIds, loadConfig, loadOrCreateKey, loadPolicy, loadSession, promote, readJournal, readJson, runInBranch,
  runsDir, verifyDocument, verifyJournal, writeDiff, type Effect, type EffectDiff, type Receipt
} from "@worldbranch/core";
import { startMock } from "./mock.js";

export const VERSION = "0.1.0";
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string) => (s: string) => (color ? "\x1b[" + code + "m" + s + "\x1b[0m" : s);
const bold = c("1"), dim = c("2"), red = c("31"), green = c("32"), yellow = c("33"), cyan = c("36");

const HELP = "worldbranch " + VERSION + " - effect-isolation runtime for AI agents\n\n" +
  "Usage:\n" +
  "  worldbranch init [--example northwind]         write worldbranch.json + policy.json (or the sample project)\n" +
  "  worldbranch run [--label text] -- <command>    run a command against a branch of your declared state\n" +
  "  worldbranch runs                               list runs\n" +
  "  worldbranch diff [run] [--json]                show the Effect Diff (default: latest run)\n" +
  "  worldbranch promote [run] --approve all|<ids>  apply approved effects to the real targets\n" +
  "        [--reject <ids>] [--decisions file] [--http] [--allow-blocked]\n" +
  "  worldbranch verify [paths...]                  verify diff signatures and the receipt journal\n" +
  "  worldbranch keygen [--out file]                create an Ed25519 signing key\n" +
  "  worldbranch mock [--port 3490]                 start the simulated Northwind production services\n\n" +
  "Global: -C <dir> project directory (default: current directory)\n";

interface Args { _: string[]; flags: Record<string, string | boolean>; rest: string[] }
export function parseArgs(argv: string[]): Args {
  const out: Args = { _: [], flags: {}, rest: [] };
  const valued = new Set(["label", "key", "out", "port", "approve", "reject", "decisions", "example", "C", "policy"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") { out.rest = argv.slice(i + 1); break; }
    if (a === "-C") { out.flags.C = argv[++i] ?? ""; continue; }
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2) as [string, string | undefined];
      if (v !== undefined) out.flags[k] = v;
      else if (valued.has(k)) out.flags[k] = argv[++i] ?? "";
      else out.flags[k] = true;
    } else out._.push(a);
  }
  return out;
}

const str = (v: string | boolean | undefined) => (typeof v === "string" ? v : undefined);
const list = (v: string | boolean | undefined) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

function signingKey(root: string, flag?: string): string {
  if (process.env.WORLDBRANCH_SIGNING_KEY) return process.env.WORLDBRANCH_SIGNING_KEY;
  const path = flag ? resolve(flag) : join(root, STATE_DIR, "key.json");
  const k = loadOrCreateKey(path);
  if (k.created) console.error(dim("Created signing key " + path + " (keep it private; it never leaves this machine)."));
  return k.privateKey;
}

function resolveRun(root: string, id?: string): string {
  const ids = listRunIds(root);
  if (!ids.length) throw new WbError("NO_RUNS", "No runs yet. Start one with: worldbranch run -- <command>");
  const pick = !id || id === "latest" ? ids.sort((a, b) => statSync(join(runsDir(root), a, "session.json")).mtimeMs - statSync(join(runsDir(root), b, "session.json")).mtimeMs).at(-1)! : id;
  if (!ids.includes(pick)) throw new WbError("UNKNOWN_RUN", "No run named " + pick + ".");
  return join(runsDir(root), pick);
}

const KIND_ICON: Record<string, string> = { "sql.insert": "+", "sql.update": "~", "sql.delete": "-", "sql.schema": "!", "fs.add": "+", "fs.modify": "~", "fs.delete": "-", "http.request": ">" };

export function renderDiff(diff: EffectDiff, verbose = false): string {
  const blocked = blockedIds(diff.policy.findings);
  const lines: string[] = [];
  lines.push(bold("Effect Diff ") + cyan(diff.run_id) + (diff.simulated ? yellow("  [simulated demo]") : ""));
  if (diff.label) lines.push(dim(diff.label));
  lines.push(dim("command: " + diff.command.join(" ") + "   exit: " + diff.exit_code));
  lines.push("");
  const groups: [string, Effect[]][] = [["SQLite", diff.effects.filter((e) => e.adapter === "sqlite")], ["Files", diff.effects.filter((e) => e.adapter === "fs")], ["HTTP (captured, not sent)", diff.effects.filter((e) => e.adapter === "http")]];
  for (const [name, effs] of groups) {
    if (!effs.length) continue;
    lines.push(bold(name + " (" + effs.length + ")"));
    const shown = verbose ? effs : effs.slice(0, 12);
    for (const e of shown) {
      const icon = KIND_ICON[e.kind] ?? "*";
      const tint = e.kind.endsWith("delete") ? red : e.kind.endsWith("insert") || e.kind === "fs.add" ? green : e.kind === "http.request" ? cyan : yellow;
      lines.push("  " + tint(icon) + " " + e.summary + dim("  " + e.id) + (blocked.has(e.id) ? red("  BLOCKED") : ""));
    }
    if (shown.length < effs.length) lines.push(dim("  ... " + (effs.length - shown.length) + " more (use --verbose)"));
    lines.push("");
  }
  if (diff.denied.length) lines.push(bold("Denied egress (" + diff.denied.length + ")"), ...diff.denied.map((d) => "  x " + d.method + " " + d.url), "");
  if (diff.policy.findings.length) {
    lines.push(bold("Policy " + diff.policy.name));
    for (const f of diff.policy.findings) lines.push("  " + (f.severity === "block" ? red("BLOCK") : yellow("WARN ")) + " " + f.rule + ": " + f.message);
    lines.push("");
  } else lines.push(green("Policy " + diff.policy.name + ": all checks passed"), "");
  const s = diff.summary;
  lines.push(bold(s.total + " effects") + " (" + s.sqlite + " sql, " + s.fs + " files, " + s.http + " http)  " + green(s.promotable + " promotable") + "  " + (s.blocked ? red(s.blocked + " blocked") : "0 blocked"));
  return lines.join("\n");
}

function renderReceipt(r: Receipt): string {
  const tint: Record<string, (s: string) => string> = { applied: green, conflict: red, failed: red, blocked: red, rejected: yellow, skipped: dim };
  const lines = [bold("Receipt #" + r.seq) + " for " + cyan(r.run_id)];
  const groups: { status: string; target: string; detail: string; n: number }[] = [];
  for (const x of r.results) {
    const table = x.kind.startsWith("sql.") ? x.target.replace(/\[.*$/, "") : x.target;
    const last = groups.at(-1);
    if (last && last.status === x.status && last.detail === x.detail && x.kind.startsWith("sql.") && last.target.replace(/\[.*$/, "") === table) { last.n++; last.target = table; }
    else groups.push({ status: x.status, target: x.target, detail: x.detail, n: 1 });
  }
  for (const g of groups) lines.push("  " + tint[g.status]!(g.status.padEnd(8)) + " " + g.target + (g.n > 1 ? " (" + g.n + " rows)" : "") + dim("  " + g.detail));
  lines.push(Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => n + " " + k).join(", "));
  return lines.join("\n");
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  const cmd = args._[0];
  const root = resolve(str(args.flags.C) ?? process.cwd());
  if (!cmd || args.flags.help || cmd === "help") { process.stdout.write(HELP); return 0; }
  if (args.flags.version || cmd === "version") { console.log(VERSION); return 0; }
  switch (cmd) {
    case "init": {
      mkdirSync(root, { recursive: true });
      if (args.flags.example) {
        if (args.flags.example !== "northwind") throw new WbError("UNKNOWN_EXAMPLE", "Only --example northwind is bundled.");
        if (existsSync(join(root, CONFIG_FILE))) throw new WbError("EXISTS", CONFIG_FILE + " already exists here.");
        createDemoProject(root);
        console.log(green("Created the simulated Northwind Outfitters project in " + root));
        console.log("Next: worldbranch run -- node agent.mjs");
        return 0;
      }
      if (existsSync(join(root, CONFIG_FILE))) throw new WbError("EXISTS", CONFIG_FILE + " already exists here.");
      writeFileSync(join(root, CONFIG_FILE), JSON.stringify({ project: "my-app", sqlite: ["data/app.db"], fs: ["content"], http: { allow_get: [], adapters: { stripe: ["api.stripe.com"], email: ["api.postmarkapp.com"] }, credentials: {} }, policy: "policy.json" }, null, 2) + "\n");
      if (!existsSync(join(root, "policy.json"))) writeFileSync(join(root, "policy.json"), JSON.stringify(DEFAULT_POLICY, null, 2) + "\n");
      console.log(green("Wrote " + CONFIG_FILE + " and policy.json. Declare your SQLite files, folders and HTTP adapters, then: worldbranch run -- <command>"));
      return 0;
    }
    case "keygen": {
      const out = resolve(str(args.flags.out) ?? join(root, STATE_DIR, "key.json"));
      if (existsSync(out)) throw new WbError("EXISTS", out + " already exists.");
      loadOrCreateKey(out);
      console.log(readJson<{ key_id: string; public_key: string }>(out).public_key);
      return 0;
    }
    case "run": {
      const config = loadConfig(root);
      const policy = loadPolicy(root, config);
      const key = signingKey(root, str(args.flags.key));
      const session = createBranch(root, config, { label: str(args.flags.label) ?? "", command: args.rest });
      console.error(dim("WorldBranch: branched " + (config.sqlite.length + config.fs.length) + " target(s) into " + session.run_id + "; side effects are captured, not applied."));
      const code = await runInBranch(session, args.rest);
      const diff = collectDiff(session, { policy, privateKey: key, exitCode: code });
      const path = writeDiff(session, diff);
      console.log("");
      console.log(renderDiff(diff, Boolean(args.flags.verbose)));
      console.log(dim("\nSigned diff: " + path));
      console.log("Review: worldbranch diff " + session.run_id + "   Promote: worldbranch promote " + session.run_id + " --approve all");
      return code ?? 1;
    }
    case "runs": {
      const ids = listRunIds(root);
      if (!ids.length) { console.log("No runs yet."); return 0; }
      const journal = readJournal(join(root, STATE_DIR, "journal"));
      for (const id of ids) {
        const p = join(runsDir(root), id, "diff.json");
        if (!existsSync(p)) { console.log(id + dim("  (incomplete)")); continue; }
        const d = readJson<EffectDiff>(p);
        const promoted = journal.some((r) => r.diff_sha256 === diffSha256(d));
        console.log(cyan(id) + "  " + d.summary.total + " effects, " + d.summary.blocked + " blocked  " + (promoted ? green("promoted") : yellow("pending review")) + "  " + dim(d.label));
      }
      return 0;
    }
    case "diff": {
      const runDir = resolveRun(root, args._[1]);
      const diff = readJson<EffectDiff>(join(runDir, "diff.json"));
      if (args.flags.json) console.log(JSON.stringify(diff, null, 2));
      else console.log(renderDiff(diff, Boolean(args.flags.verbose)));
      return 0;
    }
    case "promote": {
      const runDir = resolveRun(root, args._[1]);
      const session = loadSession(runDir);
      const diff = readJson<EffectDiff>(join(runDir, "diff.json"));
      const config = loadConfig(root);
      let approve: string[] | "all" = args.flags.approve === "all" ? "all" : list(args.flags.approve);
      let reject = list(args.flags.reject);
      const decisionsPath = str(args.flags.decisions);
      if (decisionsPath) {
        const d = readJson<{ schema?: string; run_id?: string; approved?: string[]; rejected?: string[] }>(resolve(decisionsPath));
        if (d.schema !== "worldbranch.decisions.v1" || d.run_id !== diff.run_id) throw new WbError("INVALID_DECISIONS", "Decisions file is not for run " + diff.run_id + ".");
        approve = d.approved ?? [];
        reject = d.rejected ?? [];
      }
      if (approve !== "all" && !approve.length) throw new WbError("NOTHING_APPROVED", "Pass --approve all, --approve <effect ids> or --decisions <file>.");
      const journalDir = join(root, STATE_DIR, "journal");
      const receipt = await promote({ diff, projectRoot: root, worldDir: session.world_dir, policy: loadPolicy(root, config), approve, reject, allowBlocked: Boolean(args.flags["allow-blocked"]), http: { enabled: Boolean(args.flags.http), config: config.http }, journal: readJournal(journalDir), privateKey: signingKey(root, str(args.flags.key)), promotedBy: process.env.USER ? "cli:" + process.env.USER : "cli" });
      const path = appendReceipt(journalDir, receipt);
      console.log(renderReceipt(receipt));
      console.log(dim("Receipt: " + path));
      return receipt.counts.failed || receipt.counts.conflict ? 2 : 0;
    }
    case "verify": {
      const targets = args._.slice(1);
      let ok = true;
      const check = (label: string, valid: boolean, reason: string) => { ok = ok && valid; console.log((valid ? green("VALID  ") : red("INVALID")) + " " + label + dim("  " + reason)); };
      const verifyFile = (p: string) => {
        const doc = readJson<EffectDiff | Receipt>(p);
        const v = verifyDocument(doc);
        if (doc.schema === "worldbranch.diff.v1") {
          const d = doc as EffectDiff;
          const consistent = d.summary.total === d.effects.length;
          check("diff " + d.run_id, v.valid && consistent, v.valid && !consistent ? "summary does not match effects" : v.reason + " sha256=" + v.sha256.slice(0, 16));
        } else check("receipt " + (doc as Receipt).seq, v.valid, v.reason);
      };
      const verifyJournalDir = (dir: string) => {
        const j = verifyJournal(readJournal(dir));
        check("journal " + dir + " (" + j.count + " receipts)", j.valid, j.valid ? "chain intact, head " + (j.head ?? "-").slice(0, 16) : j.errors.map((e) => "#" + e.seq + ": " + e.reason).join("; "));
      };
      if (!targets.length) {
        for (const id of listRunIds(root)) { const p = join(runsDir(root), id, "diff.json"); if (existsSync(p)) verifyFile(p); }
        verifyJournalDir(join(root, STATE_DIR, "journal"));
      } else {
        for (const t of targets) {
          const p = resolve(t);
          if (statSync(p).isDirectory()) verifyJournalDir(p);
          else verifyFile(p);
        }
      }
      return ok ? 0 : 1;
    }
    case "mock": {
      const port = Number(str(args.flags.port) ?? "3490");
      await startMock(port);
      console.log("Simulated Northwind production services on http://127.0.0.1:" + port + " (stripe-like /stripe, email /mail, analytics /analytics, state /_state)");
      return await new Promise<number>(() => undefined);
    }
    default:
      process.stderr.write("Unknown command: " + cmd + "\n\n" + HELP);
      return 64;
  }
}

const isMain = (() => { try { return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1]!)).href; } catch { return false; } })();
if (isMain) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
    if (e instanceof WbError) console.error(red("error ") + e.code + ": " + e.message);
    else console.error(red("error ") + (e instanceof Error ? e.message : String(e)));
    process.exitCode = 1;
  });
}

export { main };
