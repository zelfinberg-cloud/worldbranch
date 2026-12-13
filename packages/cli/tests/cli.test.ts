import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { parseArgs } from "../src/index.js";

const BIN = join(import.meta.dirname, "..", "dist", "index.js");
const dir = mkdtempSync(join(tmpdir(), "wb-cli-"));
let mock: ChildProcess;
const env = { ...process.env, NO_COLOR: "1", DEMO_NOW: "2026-12-14T09:00:00.000Z", NORTHWIND_STRIPE_AUTH: "Bearer sk_sim_northwind_demo", NODE_OPTIONS: "" };
const wb = (...args: string[]) => spawnSync(process.execPath, [BIN, "-C", dir, ...args], { encoding: "utf8", env, cwd: dir });

// The mock runs in its own process: spawnSync below blocks this process's event loop.
beforeAll(async () => {
  mock = spawn(process.execPath, [BIN, "mock", "--port", "3491"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch("http://127.0.0.1:3491/_sim")).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("mock did not start");
});
afterAll(() => { mock.kill(); rmSync(dir, { recursive: true, force: true }); });

describe("argument parsing", () => {
  it("splits flags, values and the command after --", () => {
    expect(parseArgs(["run", "--label", "x y", "--verbose", "--", "node", "a.js", "--flag"])).toEqual({ _: ["run"], flags: { label: "x y", verbose: true }, rest: ["node", "a.js", "--flag"] });
    expect(parseArgs(["promote", "--approve=all", "-C", "/p"]).flags).toEqual({ approve: "all", C: "/p" });
  });
});

describe("worldbranch CLI", () => {
  it("prints help and rejects unknown commands", () => {
    expect(wb("--help").stdout).toContain("effect-isolation runtime");
    expect(wb("frobnicate").status).toBe(64);
    expect(wb("run", "--", "node", "-e", "1").stderr).toContain("CONFIG_NOT_FOUND");
  });

  it("init, run, diff, selective promote, verify, tamper", () => {
    expect(wb("init", "--example", "northwind").status).toBe(0);
    const cfg = JSON.parse(readFileSync(join(dir, "worldbranch.json"), "utf8"));
    for (const k of ["allow_get"]) cfg.http[k] = cfg.http[k].map((p: string) => p.replace("3490", "3491"));
    for (const k of Object.keys(cfg.http.adapters)) cfg.http.adapters[k] = cfg.http.adapters[k].map((p: string) => p.replace("3490", "3491"));
    cfg.http.credentials = { "127.0.0.1:3491": cfg.http.credentials["127.0.0.1:3490"] };
    writeFileSync(join(dir, "worldbranch.json"), JSON.stringify(cfg));
    const run = spawnSync(process.execPath, [BIN, "-C", dir, "run", "--label", "cli test", "--", "node", "agent.mjs"], { encoding: "utf8", env: { ...env, NORTHWIND_API: "http://127.0.0.1:3491" }, cwd: dir });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("48 effects");
    expect(run.stdout).toContain("41 blocked");
    const diff = JSON.parse(wb("diff", "--json").stdout);
    expect(diff.schema).toBe("worldbranch.diff.v1");
    const refund = diff.effects.find((e: { target: string }) => e.target.includes("/stripe/v1/refunds")).id;
    const order = diff.effects.find((e: { target: string }) => e.target.includes("orders[id=1043]")).id;
    expect(wb("promote").stderr).toContain("NOTHING_APPROVED");
    const p = wb("promote", "--approve", order + "," + refund, "--http");
    expect(p.status).toBe(0);
    expect(p.stdout).toContain("2 applied");
    expect(wb("runs").stdout).toContain("promoted");
    const v = wb("verify");
    expect(v.status).toBe(0);
    expect(v.stdout).toContain("chain intact");
    const journal = join(dir, ".worldbranch", "journal");
    const f = join(journal, readdirSync(journal)[0]!);
    const r = JSON.parse(readFileSync(f, "utf8"));
    r.promoted_by = "someone else";
    writeFileSync(f, JSON.stringify(r));
    const bad = wb("verify", journal);
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain("INVALID");
  });
});
