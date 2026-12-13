import { getRepository } from "@/server/context";
import { handler, json, rateLimit, requireAdmin } from "@/server/security/http";
import { promoteRun } from "@/server/services/runs";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  rateLimit(req, "promote", 20);
  requireAdmin(req);
  const { id } = await ctx.params;
  const receipt = await promoteRun(await getRepository(), id);
  return json({ receipt }, 201);
});
