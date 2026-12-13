import { getRepository } from "@/server/context";
import { handler, json } from "@/server/security/http";

export const GET = handler(async () => {
  const repo = await getRepository();
  return json({ status: "ok", runs: repo.listRuns().length, receipts: repo.listReceipts().length, version: "0.1.0" });
});
