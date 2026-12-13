// Writes the deterministic, signed Effect Diff of the simulated Northwind demo (public demo key).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDemo } from "../packages/core/dist/index.js";

const dir = mkdtempSync(join(tmpdir(), "worldbranch-sample-"));
const { diff } = await runDemo(dir);
writeFileSync(process.argv[2] ?? "worldbranch-sample-diff.json", JSON.stringify(diff, null, 2) + "\n");
rmSync(dir, { recursive: true, force: true });
console.log("sample diff:", diff.run_id, diff.summary);
