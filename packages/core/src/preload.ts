/**
 * WorldBranch effect interceptor. Loaded with: node --import @worldbranch/core/preload
 * Active only when WORLDBRANCH_SESSION points at a run directory created by the branch engine.
 *  - node:fs / node:fs/promises paths under declared roots are redirected into the branch world
 *  - node:sqlite DatabaseSync opens the branch copy and logs every statement
 *  - globalThis.fetch captures mutating requests (simulation adapters answer) and gates GETs
 */
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterceptor } from "./http.js";
import type { PathMapping, Session } from "./branch.js";

const require = createRequire(import.meta.url);
const runDir = process.env.WORLDBRANCH_SESSION;

if (runDir && !(globalThis as Record<string, unknown>).__worldbranch) {
  (globalThis as Record<string, unknown>).__worldbranch = true;
  const fs = require("node:fs") as typeof import("node:fs") & Record<string, unknown>;
  const append = fs.appendFileSync.bind(fs);
  const session = JSON.parse(fs.readFileSync(resolve(runDir, "session.json"), "utf8")) as Session;
  const log = (entry: Record<string, unknown>) => append(session.log_path, JSON.stringify(entry) + "\n");
  const tmp = resolve(tmpdir());
  const ignore = [tmp + sep, resolve(runDir) + sep, "/dev/", "/proc/"];

  const toPath = (p: unknown): string | null => {
    if (typeof p === "string") return p;
    if (p instanceof URL && p.protocol === "file:") return fileURLToPath(p);
    return null;
  };
  const mapOne = (abs: string, m: PathMapping): string | null => {
    if (m.type === "file") {
      for (const suf of ["", "-wal", "-shm", "-journal"]) if (abs === m.real + suf) return m.branch + suf;
      return null;
    }
    if (abs === m.real) return m.branch;
    if (abs.startsWith(m.real + sep)) return m.branch + abs.slice(m.real.length);
    return null;
  };
  const remap = (p: unknown): { value: unknown; mapped: boolean; abs: string | null } => {
    const s = toPath(p);
    if (s === null) return { value: p, mapped: false, abs: null };
    const abs = resolve(s);
    for (const m of session.map) {
      const hit = mapOne(abs, m);
      if (hit) return { value: hit, mapped: true, abs };
    }
    return { value: p, mapped: false, abs };
  };

  const ONE = ["access", "appendFile", "chmod", "chown", "lchown", "lstat", "mkdir", "open", "opendir", "readdir", "readFile", "readlink", "realpath", "rm", "rmdir", "stat", "statfs", "truncate", "unlink", "utimes", "writeFile", "exists", "createReadStream", "createWriteStream", "watch", "watchFile", "unwatchFile"];
  const TWO = ["rename", "copyFile", "cp", "link", "symlink"];
  const WRITES = new Set(["appendFile", "mkdir", "rm", "rmdir", "truncate", "unlink", "writeFile", "createWriteStream", "rename", "copyFile", "cp", "link", "symlink", "chmod", "utimes"]);

  const wrap = (target: Record<string, unknown>, name: string, base: string, two: boolean) => {
    const orig = target[name];
    if (typeof orig !== "function") return;
    const fn = function (this: unknown, ...args: unknown[]) {
      const a = remap(args[0]);
      args[0] = a.value;
      let mapped = a.mapped;
      if (two) {
        const b = remap(args[1]);
        args[1] = b.value;
        mapped = mapped || b.mapped;
        if (WRITES.has(base) && !b.mapped && b.abs && !ignore.some((i) => b.abs!.startsWith(i))) log({ t: "unmanaged", op: name, path: b.abs });
      } else if (WRITES.has(base) && !mapped && a.abs && !ignore.some((i) => a.abs!.startsWith(i))) log({ t: "unmanaged", op: name, path: a.abs });
      return (orig as (...x: unknown[]) => unknown).apply(this, args);
    };
    Object.assign(fn, orig);
    Object.defineProperty(fn, "name", { value: name });
    target[name] = fn;
  };
  for (const n of ONE) { wrap(fs, n, n, false); wrap(fs, n + "Sync", n, false); }
  for (const n of TWO) { wrap(fs, n, n, true); wrap(fs, n + "Sync", n, true); }
  const fsp = fs.promises as unknown as Record<string, unknown>;
  for (const n of ONE) wrap(fsp, n, n, false);
  for (const n of TWO) wrap(fsp, n, n, true);

  const sqlite = require("node:sqlite") as Record<string, unknown>;
  const Orig = sqlite.DatabaseSync as new (...a: unknown[]) => { exec(sql: string): void; prepare(sql: string): unknown };
  const labelFor = (abs: string | null) => session.map.find((m) => m.type === "file" && abs === m.real)?.rel ?? null;
  class DatabaseSync extends Orig {
    #db: string;
    constructor(...args: unknown[]) {
      const p = args[0];
      const a = typeof p === "string" && p === ":memory:" ? { value: p, mapped: false, abs: null } : remap(p);
      const nextArgs = [a.value, ...args.slice(1)].filter((x, i) => i === 0 || x !== undefined);
      super(...nextArgs);
      this.#db = labelFor(a.abs) ?? (a.abs ? "unmanaged:" + a.abs : ":memory:");
      if (a.abs && !a.mapped && !ignore.some((i) => a.abs!.startsWith(i))) log({ t: "unmanaged", op: "sqlite.open", path: a.abs });
    }
    override exec(sql: string) {
      log({ t: "sql", db: this.#db, sql: String(sql) });
      return super.exec(sql);
    }
    override prepare(sql: string) {
      log({ t: "sql", db: this.#db, sql: String(sql) });
      return super.prepare(sql);
    }
  }
  sqlite.DatabaseSync = DatabaseSync;
  syncBuiltinESMExports();

  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = createInterceptor(session.http, realFetch, {
    effect: (r) => log({ t: "http", ...r }),
    passthrough: (r) => log({ t: "pass", ...r }),
    denied: (r) => log({ t: "deny", ...r })
  });
}
