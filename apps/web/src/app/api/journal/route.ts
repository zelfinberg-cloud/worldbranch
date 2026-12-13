import { verifyJournal } from "@worldbranch/core";
import { getRepository } from "@/server/context";
import { handler, json } from "@/server/security/http";

export const GET = handler(async (req: Request) => {
  const receipts = (await getRepository()).listReceipts();
  if (new URL(req.url).searchParams.get("verify") === "1") return json({ receipts, verification: verifyJournal(receipts) });
  return json(receipts, 200, { "Content-Disposition": "inline; filename=\"worldbranch-journal.json\"" });
});
