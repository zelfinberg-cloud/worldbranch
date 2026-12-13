import { handler, json, rateLimit, readJsonBody } from "@/server/security/http";
import { verifyAny } from "@/server/services/runs";

/** Stateless verification of a diff, a receipt or a journal (array of receipts). Nothing is stored. */
export const POST = handler(async (req: Request) => {
  rateLimit(req, "verify", 60);
  const body = await readJsonBody(req, 16 * 1024 * 1024);
  return json(verifyAny(body));
});
