import { getRepository } from "@/server/context";
import { handler, HttpError, json } from "@/server/security/http";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const run = (await getRepository()).getRun(id);
  if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "No run " + id + ".");
  return json(run.diff, 200, { "Content-Disposition": "inline; filename=\"" + id + ".diff.json\"" });
});
