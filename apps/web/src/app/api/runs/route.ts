import { getRepository } from "@/server/context";
import { handler, json, rateLimit, readJsonBody, requireAdmin } from "@/server/security/http";
import { importDiff } from "@/server/services/runs";

export const GET = handler(async () => {
  const repo = await getRepository();
  return json({ runs: repo.listRuns().map((r) => ({ id: r.id, label: r.label, source: r.source, status: r.status, created_at: r.created_at, diff_sha256: r.diff_sha256, summary: r.diff.summary })) });
});

/** Imports a signed diff.json produced by "worldbranch run" for review in the dashboard. */
export const POST = handler(async (req: Request) => {
  rateLimit(req, "import", 30);
  requireAdmin(req);
  const body = await readJsonBody(req, 16 * 1024 * 1024);
  const repo = await getRepository();
  const run = importDiff(repo, body);
  return json({ id: run.id, summary: run.diff.summary }, 201);
});
