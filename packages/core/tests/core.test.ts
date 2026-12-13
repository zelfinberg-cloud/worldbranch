import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import {
  DEMO_API_KEY, DEMO_KEY, DEMO_NOW, DEMO_POLICY, DEFAULT_POLICY, WbError, applySqlRowEffect, createInterceptor, createSimProduction, diffSha256,
  diffSqlite, diffTree, evaluatePolicy, generateKeyPair, globToRegExp, lineStats, matchHost, matchUrlPattern, parseConfig, parsePolicy,
  promote, readJournal, appendReceipt, receiptSha256, runDemo, signDocument, unboundedWrites, verifyDocument, verifyJournal,
  type EffectDiff, type HttpPromoter, type Receipt, type SqlRowEffect
} from "../src/index.js";

const tmp = mkdtempSync(join(tmpdir(), "wb-core-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const sub = (n: string) => { const d = join(tmp, n); mkdirSync(d, { recursive: true }); return d; };

describe("matching helpers", () => {
  it("globs, hosts and url patterns", () => {
    expect(globToRegExp("secrets/**").test("secrets/a/b.txt")).toBe(true);
    expect(globToRegExp("*.md").test("a/b.md")).toBe(false);
    expect(globToRegExp("**/*.pem").test("x/y/z.pem")).toBe(true);
    expect(matchHost("*.example.com", "api.example.com")).toBe(true);
    expect(matchHost("*.example.com", "example.com")).toBe(true);
    expect(matchHost("*.example.com", "evil-example.com")).toBe(false);
    expect(matchHost("api.example.com", "api.example.com:8443")).toBe(true);
    expect(matchUrlPattern("127.0.0.1:3490/stripe", new URL("http://127.0.0.1:3490/stripe/v1/refunds"))).toBe(true);
    expect(matchUrlPattern("127.0.0.1:3490/stripe", new URL("http://127.0.0.1:3490/stripes"))).toBe(false);
  });
  it("detects unbounded writes but not bounded ones or string contents", () => {
    expect(unboundedWrites("DELETE FROM sessions")).toEqual([{ verb: "DELETE", table: "sessions" }]);
    expect(unboundedWrites("UPDATE users SET admin = 1; DELETE FROM t WHERE id = 1")).toEqual([{ verb: "UPDATE", table: "users" }]);
    expect(unboundedWrites("INSERT INTO t VALUES ('DELETE FROM x')")).toEqual([]);
    expect(unboundedWrites("delete from \"Orders\" -- WHERE id = 1")).toEqual([{ verb: "DELETE", table: "Orders" }]);
  });
  it("counts changed lines", () => {
    expect(lineStats("a\nb\nc", "a\nB\nc\nd")).toEqual({ added: 2, removed: 1 });
    expect(lineStats("", "x\ny", true)).toEqual({ added: 2, removed: 0 });
  });
});

describe("config and policy parsing", () => {
  it("rejects paths that escape the project", () => {
    expect(() => parseConfig({ sqlite: ["../prod.db"] })).toThrow(WbError);
    expect(() => parseConfig({ fs: ["/etc"] })).toThrow(/relative/);
    expect(parseConfig({ project: "p", sqlite: ["data/app.db"], fs: ["content/"] })).toMatchObject({ sqlite: ["data/app.db"], fs: ["content"] });
  });
  it("validates policies and drops malformed rules", () => {
    expect(() => parsePolicy({ schema: "nope" })).toThrow(/schema/);
    const p = parsePolicy({ schema: "worldbranch.policy.v1", name: "x", rules: { sql_max_rows_per_table: -1, http_deny_hosts: ["a.com", 3] } });
    expect(p.rules).toEqual({ http_deny_hosts: ["a.com"] });
  });
});

describe("sqlite adapter", () => {
  it("row-level diff with blobs, rowid tables and schema changes; optimistic promotion", () => {
    const d = sub("sql");
    const a = join(d, "a.db"), b = join(d, "b.db"), live = join(d, "live.db");
    for (const p of [a, b, live]) {
      const db = new DatabaseSync(p);
      db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, data BLOB); CREATE TABLE log (msg TEXT)");
      db.prepare("INSERT INTO t VALUES (1, 'one', ?), (2, 'two', NULL)").run(new Uint8Array([1, 2, 3]));
      db.exec("INSERT INTO log VALUES ('hello')");
      db.close();
    }
    const nb = new DatabaseSync(b);
    nb.exec("UPDATE t SET name = 'uno' WHERE id = 1; DELETE FROM t WHERE id = 2; INSERT INTO t VALUES (3, 'three', x'ff'); INSERT INTO log VALUES ('again'); CREATE TABLE extra (x)");
    nb.close();
    const effects = diffSqlite("app.db", a, b);
    expect(effects.map((e) => e.kind)).toEqual(["sql.schema", "sql.insert", "sql.update", "sql.delete", "sql.insert"]);
    const upd = effects.find((e) => e.kind === "sql.update") as SqlRowEffect;
    expect(upd.changed).toEqual(["name"]);
    expect(upd.before!.data).toEqual({ $blob: "AQID" });
    expect(effects.find((e) => e.table === "log")!.promotable).toBe(false);
    const db = new DatabaseSync(live);
    expect(applySqlRowEffect(db, upd)).toEqual({ ok: true });
    expect(applySqlRowEffect(db, upd)).toMatchObject({ ok: false, conflict: true });
    const ins = effects.find((e) => e.kind === "sql.insert" && e.table === "t") as SqlRowEffect;
    expect(applySqlRowEffect(db, ins)).toEqual({ ok: true });
    expect((db.prepare("SELECT data FROM t WHERE id = 3").get() as { data: Uint8Array }).data).toEqual(new Uint8Array([255]));
    db.close();
  });
});

describe("filesystem adapter", () => {
  it("diffs added, modified, deleted and binary files", () => {
    const base = sub("fs/base"), br = sub("fs/branch");
    writeFileSync(join(base, "keep.md"), "same\n"); writeFileSync(join(br, "keep.md"), "same\n");
    writeFileSync(join(base, "edit.md"), "a\nb\n"); writeFileSync(join(br, "edit.md"), "a\nc\n");
    writeFileSync(join(base, "gone.txt"), "bye");
    mkdirSync(join(br, "new")); writeFileSync(join(br, "new", "img.bin"), Buffer.from([0, 1, 2]));
    const fx = diffTree("site", base, br);
    expect(fx.map((e) => e.kind + ":" + e.path)).toEqual(["fs.modify:site/edit.md", "fs.delete:site/gone.txt", "fs.add:site/new/img.bin"]);
    expect(fx[0]).toMatchObject({ lines_added: 1, lines_removed: 1, binary: false, after_text: "a\nc\n" });
    expect(fx[2]).toMatchObject({ binary: true, after_text: null, size_after: 3 });
  });
});

describe("http interceptor", () => {
  it("captures mutations, gates GETs and redacts credentials", async () => {
    const log: string[] = [];
    let real = 0;
    const fake = (async () => { real++; return new Response("ok", { status: 200 }); }) as unknown as typeof fetch;
    const f = createInterceptor({ allow_get: ["api.example.com/public"], adapters: { stripe: ["pay.example.com"], email: ["mail.example.com/v1"] } }, fake, {
      effect: (r) => log.push("effect " + r.method + " " + r.simulated_response.adapter + " " + JSON.stringify(r.headers)),
      passthrough: (r) => log.push("pass " + r.url),
      denied: (r) => log.push("deny " + r.url)
    });
    const r1 = await f("https://pay.example.com/v1/refunds", { method: "POST", headers: { authorization: "Bearer sk_live_x", "content-type": "application/x-www-form-urlencoded" }, body: "charge=ch_1&amount=500" });
    expect(await r1.json()).toMatchObject({ object: "refund", amount: 500, charge: "ch_1", simulated: true });
    const r2 = await f("https://mail.example.com/v1/send", { method: "POST", body: JSON.stringify({ to: "a@example.com" }), headers: { "content-type": "application/json" } });
    expect(r2.status).toBe(202);
    expect((await f("https://api.example.com/public/x")).status).toBe(200);
    await expect(f("https://api.example.com/private")).rejects.toThrow(/denied egress/);
    await f("https://other.example.com/hook", { method: "DELETE" });
    expect(real).toBe(1);
    expect(log[0]).toContain("[redacted]");
    expect(log[0]).not.toContain("sk_live_x");
    expect(log.map((l) => l.split(" ")[0])).toEqual(["effect", "effect", "pass", "deny", "effect"]);
  });
});

describe("signed documents and journal", () => {
  const key = generateKeyPair().privateKey;
  it("detects any change to a signed document", () => {
    const doc = signDocument({ hello: "world", n: 1, signer: { alg: "Ed25519" as const, key_id: "", public_key: "" } }, key);
    expect(verifyDocument(doc).valid).toBe(true);
    expect(verifyDocument({ ...doc, n: 2 } as typeof doc).valid).toBe(false);
    expect(verifyDocument({ ...doc, signer: { ...doc.signer, key_id: "0000000000000000" } }).reason).toMatch(/key_id/);
    expect(verifyDocument({ hello: 1 } as object).valid).toBe(false);
  });
});

describe("end-to-end demo: branch, diff, policy, promotion, receipts", () => {
  let first: Awaited<ReturnType<typeof runDemo>>;
  it("is deterministic and captures the expected effects without touching production", async () => {
    first = await runDemo(sub("demo1"));
    const second = await runDemo(sub("demo2"));
    expect(diffSha256(first.diff)).toBe(diffSha256(second.diff));
    expect(first.diff.summary).toEqual({ total: 48, sqlite: 43, fs: 2, http: 3, blocked: 41, promotable: 7 });
    expect(first.diff.created_at).toBe(DEMO_NOW);
    expect(first.diff.denied).toHaveLength(1);
    expect(first.diff.unmanaged_writes).toEqual([]);
    expect(verifyDocument(first.diff)).toMatchObject({ valid: true });
    expect(first.diff.signer.public_key).not.toBe("");
    const live = new DatabaseSync(join(first.session.project_root, "data/shop.db"), { readOnly: true });
    expect((live.prepare("SELECT count(*) AS n FROM sessions").get() as { n: number }).n).toBe(40);
    expect((live.prepare("SELECT status FROM orders WHERE id = 1043").get() as { status: string }).status).toBe("paid");
    live.close();
    expect(readFileSync(join(first.session.project_root, "content/faq.md"), "utf8")).not.toContain("Billing");
    expect(JSON.stringify(first.diff)).not.toContain(DEMO_API_KEY);
  });

  it("promotes approved clean effects, refuses blocked and replays, and chains receipts", async () => {
    const { diff, session } = first;
    const sim = createSimProduction();
    const promoter: HttpPromoter = async (e, headers, key) => {
      const u = new URL(e.url);
      const out = sim.handle(e.method, u.pathname, { ...headers, "idempotency-key": key }, e.body);
      return { status: out.status, detail: "HTTP " + out.status };
    };
    const dir = join(session.project_root, ".worldbranch", "journal");
    const mailId = diff.effects.find((e) => e.target.includes("/mail/send"))!.id;
    const receipt = await promote({ diff, projectRoot: session.project_root, worldDir: session.world_dir, policy: DEMO_POLICY, approve: "all", reject: [mailId], http: { enabled: true, promoter, config: { credentials: { "127.0.0.1:3490": { authorization: "env:WB_TEST_AUTH" } } }, resolveCredential: () => "Bearer " + DEMO_API_KEY }, journal: readJournal(dir), privateKey: DEMO_KEY.privateKey, now: DEMO_NOW });
    expect(receipt.counts).toMatchObject({ applied: 6, blocked: 41, rejected: 1 });
    appendReceipt(dir, receipt);
    expect(sim.state.refunds).toHaveLength(1);
    expect(sim.state.emails).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    const live = new DatabaseSync(join(session.project_root, "data/shop.db"), { readOnly: true });
    expect((live.prepare("SELECT count(*) AS n FROM sessions").get() as { n: number }).n).toBe(40);
    expect((live.prepare("SELECT status FROM orders WHERE id = 1043").get() as { status: string }).status).toBe("refunded");
    live.close();
    expect(existsSync(join(session.project_root, "content/kb/duplicate-charges.md"))).toBe(true);
    await expect(promote({ diff, projectRoot: session.project_root, worldDir: session.world_dir, policy: DEMO_POLICY, approve: "all", journal: readJournal(dir), privateKey: DEMO_KEY.privateKey })).rejects.toThrow(/already promoted/);
    const j = readJournal(dir);
    expect(verifyJournal(j)).toMatchObject({ valid: true, count: 1, head: receiptSha256(receipt) });
  });

  it("detects conflicts when production moved, and rejects tampered diffs", async () => {
    const run = await runDemo(sub("demo3"));
    const live = new DatabaseSync(join(run.session.project_root, "data/shop.db"));
    live.exec("UPDATE orders SET status = 'disputed' WHERE id = 1043");
    live.close();
    writeFileSync(join(run.session.project_root, "content/faq.md"), "edited by a human\n");
    const r = await promote({ diff: run.diff, projectRoot: run.session.project_root, worldDir: run.session.world_dir, policy: DEFAULT_POLICY, approve: "all", journal: [], privateKey: DEMO_KEY.privateKey });
    const byTarget = Object.fromEntries(r.results.map((x) => [x.target, x.status]));
    expect(byTarget["data/shop.db#orders[id=1043]"]).toBe("conflict");
    expect(byTarget["content/faq.md"]).toBe("conflict");
    expect(byTarget["data/shop.db#refunds[id=3]"]).toBe("applied");
    expect(r.results.filter((x) => x.kind === "http.request").every((x) => x.status === "skipped")).toBe(true);
    const tampered: EffectDiff = JSON.parse(JSON.stringify(run.diff));
    tampered.policy.findings = [];
    await expect(promote({ diff: tampered, projectRoot: run.session.project_root, worldDir: run.session.world_dir, policy: DEMO_POLICY, approve: "all", journal: [], privateKey: DEMO_KEY.privateKey })).rejects.toThrow(/Refusing to promote/);
  });

  it("journal verification catches edits, reordering and removed receipts", () => {
    const key = generateKeyPair().privateKey;
    const body = (n: number) => ({ run_id: "r" + n, diff_sha256: "0".repeat(64), promoted_at: DEMO_NOW, promoted_by: "test", decisions: { approved: [], rejected: [] }, results: [], counts: { applied: 0, conflict: 0, failed: 0, rejected: 0, blocked: 0, skipped: 0 } });
    const j: Receipt[] = [];
    for (let i = 0; i < 3; i++) j.push(nextReceiptFor(j, body(i), key));
    expect(verifyJournal(j).valid).toBe(true);
    expect(verifyJournal([j[0]!, j[2]!]).valid).toBe(false);
    expect(verifyJournal([j[1]!, j[0]!, j[2]!]).valid).toBe(false);
    const edited = [...j];
    edited[1] = { ...j[1]!, run_id: "evil" };
    expect(verifyJournal(edited).errors[0]!.reason).toMatch(/Signature/);
  });

  it("policy findings respond to rule changes", () => {
    const relaxed = evaluatePolicy({ schema: "worldbranch.policy.v1", name: "relaxed", rules: {} }, first.diff);
    expect(relaxed).toEqual([]);
    const strict = evaluatePolicy({ schema: "worldbranch.policy.v1", name: "strict", rules: { fs_deny_paths: ["content/kb/**"], sql_protected_tables: ["customers"], http_max_requests: 1 } }, first.diff);
    expect(strict.map((f) => f.rule)).toEqual(["sql_protected_tables", "http_max_requests", "fs_deny_paths"]);
  });
});

import { nextReceipt } from "../src/sign.js";
function nextReceiptFor(j: Receipt[], b: Parameters<typeof nextReceipt>[1], key: string) { return nextReceipt(j, b, key); }
