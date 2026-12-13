import { createServer, type Server } from "node:http";
import { createSimProduction } from "@worldbranch/core";

/** Local, offline stand-in for the fictional Northwind production services (promotion target in demos). */
export function startMock(port: number, host = "127.0.0.1"): Promise<Server> {
  const sim = createSimProduction();
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
      const url = new URL(req.url ?? "/", "http://localhost");
      const out = sim.handle(req.method ?? "GET", url.pathname, headers, chunks.length ? Buffer.concat(chunks).toString("utf8") : null);
      res.writeHead(out.status, { "content-type": "application/json", "x-simulated": "northwind" });
      res.end(JSON.stringify(out.body));
    });
  });
  return new Promise((ok, fail) => { server.once("error", fail); server.listen(port, host, () => ok(server)); });
}
