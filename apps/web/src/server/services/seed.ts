import { realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DEMO_POLICY, DEMO_TASKS, diffSha256, runDemo, type DemoTask } from "@worldbranch/core";
import { config } from "../config";
import type { Repository } from "../repository";
import { promoteRun } from "./runs";

/**
 * Seeds two clearly-labelled simulated runs of the fictional Northwind Outfitters project. Each run executes the
 * scripted agent for real inside a WorldBranch branch (child process + interceptor), so the diffs are genuine.
 */
export async function seedDemo(repo: Repository): Promise<void> {
  // Next.js bundles @worldbranch/core, so tell the runtime where the real interceptor file lives.
  process.env.WORLDBRANCH_PRELOAD ??= realpathSync(join(process.cwd(), "node_modules", "@worldbranch", "core", "dist", "preload.js"));
  if (!repo.getPolicy()) repo.savePolicy(DEMO_POLICY, "2026-12-13T16:00:00.000Z");
  const tasks: DemoTask[] = ["returns-policy", "ticket-4821"];
  for (const task of tasks) {
    const meta = DEMO_TASKS[task];
    if (repo.getRun(meta.runId)) continue;
    const root = join(config.worldsDir, meta.runId);
    rmSync(root, { recursive: true, force: true });
    const { diff, session, output } = await runDemo(root, { task });
    if (!diff.effects.length) throw new Error("Simulated demo produced no effects; agent output: " + output.slice(0, 500));
    repo.insertRun({ id: diff.run_id, label: diff.label, source: "demo", diff, diff_sha256: diffSha256(diff), world_root: session.project_root, world_dir: session.world_dir, status: "pending", created_at: diff.created_at, imported_at: diff.created_at });
    if (task === "returns-policy") {
      repo.setDecisions(diff.run_id, Object.fromEntries(diff.effects.map((e) => [e.id, "approve" as const])), "2026-12-13T16:41:00.000Z");
      await promoteRun(repo, diff.run_id, { now: "2026-12-13T16:42:00.000Z", by: "demo:reviewer" });
    }
  }
}
