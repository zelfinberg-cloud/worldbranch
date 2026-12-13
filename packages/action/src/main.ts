import { run } from "./run.js";

run().then(({ diff, failed }) => {
  console.log("WorldBranch: " + diff.summary.total + " effects captured, " + diff.summary.blocked + " blocked by policy.");
  if (failed) {
    console.log("::error title=WorldBranch::" + diff.summary.blocked + " side effect(s) were blocked by policy " + diff.policy.name + ".");
    process.exitCode = 1;
  }
}, (e: unknown) => {
  console.log("::error title=WorldBranch::" + (e instanceof Error ? e.message : String(e)));
  process.exitCode = 1;
});
