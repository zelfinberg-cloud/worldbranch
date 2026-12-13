import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createDemoProject, verifyDocument } from "@worldbranch/core";
import { readInputs, renderSummary, run, splitCommand } from "../src/run.js";

const dir = mkdtempSync(join(tmpdir(), "wb-action-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("action", () => {
  it("parses inputs and quoted commands", () => {
    expect(splitCommand("node \"my agent.mjs\" --flag 'a b'")).toEqual(["node", "my agent.mjs", "--flag", "a b"]);
    const i = readInputs({ INPUT_COMMAND: "node agent.mjs", "INPUT_FAIL-ON-BLOCKED": "false" });
    expect(i).toMatchObject({ command: "node agent.mjs", workingDirectory: ".", failOnBlocked: false });
  });

  it("runs the simulated agent, writes outputs + summary and fails on blocked effects", async () => {
    createDemoProject(dir);
    const summaryFile = join(dir, "summary.md");
    const outputFile = join(dir, "out.txt");
    const res = await run({ INPUT_COMMAND: "node agent.mjs", "INPUT_WORKING-DIRECTORY": dir, INPUT_LABEL: "ci", GITHUB_STEP_SUMMARY: summaryFile, GITHUB_OUTPUT: outputFile, PATH: process.env.PATH });
    expect(res.diff.summary).toMatchObject({ total: 48, blocked: 41, promotable: 7 });
    expect(res.failed).toBe(true);
    expect(verifyDocument(res.diff).valid).toBe(true);
    const md = readFileSync(summaryFile, "utf8");
    expect(md).toContain("## WorldBranch Effect Diff");
    expect(md).toContain("sql_no_unbounded_write");
    expect(readFileSync(outputFile, "utf8")).toContain("blocked=41");
    expect(renderSummary(res.diff)).toContain("41 blocked by policy");
  });
});
