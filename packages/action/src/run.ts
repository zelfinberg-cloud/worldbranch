import { appendFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { blockedIds, collectDiff, createBranch, generateKeyPair, loadConfig, loadPolicy, runInBranch, writeDiff, type EffectDiff } from "@worldbranch/core";

export interface ActionInputs { command: string; workingDirectory: string; label: string; signingKey: string; failOnBlocked: boolean }

export function readInputs(env: NodeJS.ProcessEnv = process.env): ActionInputs {
  const get = (n: string) => (env["INPUT_" + n.toUpperCase()] ?? "").trim();
  return { command: get("command"), workingDirectory: get("working-directory") || ".", label: get("label"), signingKey: get("signing-key"), failOnBlocked: (get("fail-on-blocked") || "true") !== "false" };
}

/** Splits a command line on whitespace, honouring single and double quotes. */
export function splitCommand(cmd: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cmd))) out.push(m[1] ?? m[2] ?? m[3]!);
  return out;
}

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Markdown job summary: what the command tried to change in production, and what policy blocked. */
export function renderSummary(diff: EffectDiff): string {
  const blocked = blockedIds(diff.policy.findings);
  const s = diff.summary;
  const out: string[] = [];
  out.push("## WorldBranch Effect Diff");
  out.push("");
  out.push("**" + s.total + " side effects captured** (" + s.sqlite + " SQL rows, " + s.fs + " files, " + s.http + " HTTP requests) · **" + s.promotable + " promotable** · **" + s.blocked + " blocked by policy** · nothing was applied to production.");
  out.push("");
  out.push("Run " + "\x60" + diff.run_id + "\x60" + " · command " + "\x60" + esc(diff.command.join(" ")) + "\x60" + " · exit " + diff.exit_code + (diff.simulated ? " · simulated demo" : ""));
  out.push("");
  if (diff.policy.findings.length) {
    out.push("### Policy " + esc(diff.policy.name));
    out.push("");
    out.push("| Severity | Rule | Finding |");
    out.push("| --- | --- | --- |");
    for (const f of diff.policy.findings) out.push("| " + (f.severity === "block" ? "🛑 block" : "⚠️ warn") + " | " + f.rule + " | " + esc(f.message) + " |");
    out.push("");
  }
  out.push("### Effects");
  out.push("");
  out.push("| | Effect | Id |");
  out.push("| --- | --- | --- |");
  const rows = diff.effects.slice(0, 60);
  for (const e of rows) out.push("| " + (blocked.has(e.id) ? "🛑" : "✅") + " | " + esc(e.summary) + " | " + "\x60" + e.id + "\x60" + " |");
  if (diff.effects.length > rows.length) out.push("| | … " + (diff.effects.length - rows.length) + " more in the diff artifact | |");
  out.push("");
  out.push("<sub>Signed Ed25519 · key " + diff.signer.key_id + " · verify with " + "\x60" + "npx worldbranch verify diff.json" + "\x60" + "</sub>");
  return out.join("\n") + "\n";
}

export async function run(env: NodeJS.ProcessEnv = process.env): Promise<{ diff: EffectDiff; path: string; failed: boolean }> {
  const inputs = readInputs(env);
  if (!inputs.command) throw new Error("Input 'command' is required.");
  const root = resolve(inputs.workingDirectory);
  const config = loadConfig(root);
  const key = inputs.signingKey || generateKeyPair().privateKey;
  const argv = splitCommand(inputs.command);
  const session = createBranch(root, config, { label: inputs.label, command: argv });
  const code = await runInBranch(session, argv);
  const diff = collectDiff(session, { policy: loadPolicy(root, config), privateKey: key, exitCode: code });
  const path = writeDiff(session, diff);
  const summary = renderSummary(diff);
  writeFileSync(join(session.run_dir, "summary.md"), summary);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, ["run-id=" + diff.run_id, "effects=" + diff.summary.total, "blocked=" + diff.summary.blocked, "promotable=" + diff.summary.promotable, "diff-path=" + path, "run-dir=" + session.run_dir].join("\n") + "\n");
  return { diff, path, failed: inputs.failOnBlocked && diff.summary.blocked > 0 };
}
