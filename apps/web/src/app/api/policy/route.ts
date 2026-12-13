import { getRepository } from "@/server/context";
import { handler, json, rateLimit, readJsonBody, requireAdmin } from "@/server/security/http";
import { currentPolicy, savePolicy } from "@/server/services/runs";

export const GET = handler(async () => json(currentPolicy(await getRepository())));

export const PUT = handler(async (req: Request) => {
  rateLimit(req, "policy", 60);
  requireAdmin(req);
  const body = await readJsonBody(req, 64 * 1024);
  return json(savePolicy(await getRepository(), body));
});
