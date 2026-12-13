import { getRepository } from "@/server/context";
import { handler, json, rateLimit, readJsonBody, requireAdmin } from "@/server/security/http";
import { decisionsFile, setDecisions } from "@/server/services/runs";

/** Decisions file for "worldbranch promote --decisions". */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return json(decisionsFile(await getRepository(), id), 200, { "Content-Disposition": "attachment; filename=\"" + id + ".decisions.json\"" });
});

export const PUT = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  rateLimit(req, "decisions", 240);
  requireAdmin(req);
  const { id } = await ctx.params;
  const body = await readJsonBody(req, 512 * 1024);
  return json({ decisions: setDecisions(await getRepository(), id, body) });
});
