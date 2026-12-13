import { spawn } from "node:child_process";
import { constants, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { WbError } from "./crypto/errors.js";
import { sha256Canonical, sha256Hex } from "./crypto/hash.js";
import type { JsonValue } from "./crypto/jcs.js";
import { diffTree } from "./fsdiff.js";
import { evaluatePolicy, blockedIds } from "./policy.js";
import { signDocument, signerFor, readJson } from "./sign.js";
import { diffSqlite, snapshotSqlite } from "./sqldiff.js";
import type { DeniedRequest, Effect, EffectDiff, HttpConfig, HttpEffect, PassthroughRequest, Policy, Statement, UnmanagedWrite, WorldConfig } from "./types.js";
import { effectId } from "./util.js";

export const STATE_DIR = ".worldbranch";

export interface PathMapping { rel: string; real: string; branch: string; type: "file" | "dir" }

export interface Session {
  schema: "worldbranch.session.v1";
  run_id: string;
  label: string;
  project: string;
  project_root: string;
  run_dir: string;
  base_dir: string;
  world_dir: string;
  log_path: string;
  created_at: string;
  command: string[];
  sqlite: string[];
  fs: string[];
  map: PathMapping[];
  http: HttpConfig;
}

export function createRunId(now: string, seed?: string): string {
  const stamp = now.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const rnd = seed ? sha256Hex(seed).slice(0, 6) : sha256Hex(now + Math.random()).slice(0, 6);
  return "run_" + stamp + "_" + rnd;
}

const FICLONE = constants.COPYFILE_FICLONE;

/**
 * Branch engine: snapshots every declared SQLite database (VACUUM INTO) and directory into
 * <run>/base (immutable reference) and <run>/world (the branch the command mutates).
 */
export function createBranch(projectRoot: string, config: WorldConfig, opts: { runId?: string; label?: string; command?: string[]; now?: string } = {}): Session {
  const root = resolve(projectRoot);
  const now = opts.now ?? new Date().toISOString();
  const runId = opts.runId ?? createRunId(now);
  if (!/^[A-Za-z0-9_.-]{1,80}$/.test(runId)) throw new WbError("INVALID_RUN_ID", "Run ids may contain letters, digits, '.', '_' and '-'.");
  const runDir = join(root, STATE_DIR, "runs", runId);
  if (existsSync(runDir)) throw new WbError("RUN_EXISTS", "Run " + runId + " already exists.");
  const baseDir = join(runDir, "base");
  const worldDir = join(runDir, "world");
  const map: PathMapping[] = [];
  for (const rel of config.sqlite) {
    const real = join(root, rel);
    const base = join(baseDir, rel);
    const branch = join(worldDir, rel);
    mkdirSync(dirname(base), { recursive: true });
    mkdirSync(dirname(branch), { recursive: true });
    if (existsSync(real)) snapshotSqlite(real, base);
    else new DatabaseSync(base).close();
    copyFileSync(base, branch, FICLONE);
    map.push({ rel, real, branch, type: "file" });
  }
  for (const rel of config.fs) {
    const real = join(root, rel);
    const base = join(baseDir, rel);
    const branch = join(worldDir, rel);
    mkdirSync(base, { recursive: true });
    mkdirSync(branch, { recursive: true });
    if (existsSync(real)) {
      cpSync(real, base, { recursive: true, mode: FICLONE, verbatimSymlinks: true });
      cpSync(real, branch, { recursive: true, mode: FICLONE, verbatimSymlinks: true });
    }
    map.push({ rel, real, branch, type: "dir" });
  }
  const session: Session = { schema: "worldbranch.session.v1", run_id: runId, label: opts.label ?? "", project: config.project, project_root: root, run_dir: runDir, base_dir: baseDir, world_dir: worldDir, log_path: join(runDir, "effects.ndjson"), created_at: now, command: opts.command ?? [], sqlite: config.sqlite, fs: config.fs, map, http: config.http };
  writeFileSync(join(runDir, "session.json"), JSON.stringify(session, null, 2) + "\n");
  writeFileSync(session.log_path, "");
  return session;
}

export function loadSession(runDir: string): Session {
  return readJson<Session>(join(runDir, "session.json"));
}

export function runsDir(projectRoot: string): string {
  return join(resolve(projectRoot), STATE_DIR, "runs");
}

export function listRunIds(projectRoot: string): string[] {
  const d = runsDir(projectRoot);
  return existsSync(d) ? readdirSync(d).filter((f) => existsSync(join(d, f, "session.json"))).sort() : [];
}

/** Absolute path of the effect-interceptor preload module (loaded with node --import). */
export function preloadPath(): string {
  // Bundlers (e.g. Next.js) can relocate this module; they can point at the real file explicitly.
  const explicit = process.env.WORLDBRANCH_PRELOAD;
  if (explicit && existsSync(explicit)) return explicit;
  const sibling = fileURLToPath(new URL("./preload.js", import.meta.url));
  if (existsSync(sibling)) return sibling;
  // Running from TypeScript sources (tests): use the compiled interceptor.
  const built = fileURLToPath(new URL("../dist/preload.js", import.meta.url));
  if (existsSync(built)) return built;
  throw new WbError("PRELOAD_MISSING", "Effect interceptor not found; build @worldbranch/core first.");
}

/** Runs a command inside the branch: Node processes load the interceptor via NODE_OPTIONS=--import. */
export function runInBranch(session: Session, argv: string[], opts: { env?: Record<string, string>; quiet?: boolean; onOutput?: (chunk: string) => void } = {}): Promise<number | null> {
  if (!argv.length) throw new WbError("NO_COMMAND", "Nothing to run. Usage: worldbranch run -- <command>");
  const importFlag = "--import=" + pathToFileURL(preloadPath()).href;
  const env = { ...process.env, ...opts.env, WORLDBRANCH_SESSION: session.run_dir, NODE_OPTIONS: [process.env.NODE_OPTIONS ?? "", importFlag].join(" ").trim() };
  return new Promise((res, rej) => {
    const child = spawn(argv[0]!, argv.slice(1), { cwd: session.project_root, env, stdio: opts.onOutput || opts.quiet ? ["ignore", "pipe", "pipe"] : "inherit" });
    if (opts.onOutput || opts.quiet) {
      child.stdout?.on("data", (d: Buffer) => opts.onOutput?.(d.toString()));
      child.stderr?.on("data", (d: Buffer) => opts.onOutput?.(d.toString()));
    }
    child.on("error", rej);
    child.on("exit", (code) => res(code));
  });
}

interface LogLine { t: string; [k: string]: JsonValue }

function readLog(path: string): LogLine[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as LogLine);
}

/** Builds, evaluates and signs the Effect Diff document for a finished run. */
export function collectDiff(session: Session, opts: { policy: Policy; privateKey: string; exitCode?: number | null; simulated?: boolean; now?: string }): EffectDiff {
  const effects: Effect[] = [];
  for (const rel of session.sqlite) effects.push(...diffSqlite(rel, join(session.base_dir, rel), join(session.world_dir, rel)));
  for (const rel of session.fs) effects.push(...diffTree(rel, join(session.base_dir, rel), join(session.world_dir, rel)));
  const statements: Statement[] = [];
  const passthrough: PassthroughRequest[] = [];
  const denied: DeniedRequest[] = [];
  const unmanaged: UnmanagedWrite[] = [];
  readLog(session.log_path).forEach((l, i) => {
    const seq = i + 1;
    if (l.t === "sql") statements.push({ seq, db: String(l.db), sql: String(l.sql) });
    else if (l.t === "pass") passthrough.push({ seq, method: String(l.method), url: String(l.url), status: Number(l.status) });
    else if (l.t === "deny") denied.push({ seq, method: String(l.method), url: String(l.url), reason: String(l.reason) });
    else if (l.t === "unmanaged") unmanaged.push({ seq, op: String(l.op), path: String(l.path) });
    else if (l.t === "http") {
      const e = l as unknown as Omit<HttpEffect, "id" | "kind" | "adapter" | "target" | "summary" | "promotable" | "seq">;
      const u = new URL(e.url);
      effects.push({ id: effectId("http", e.method, e.url, String(seq), e.body_sha256 ?? ""), kind: "http.request", adapter: "http", seq, target: e.method + " " + u.host + u.pathname, summary: e.method + " " + u.host + u.pathname + " → simulated " + e.simulated_response.status + " (" + e.simulated_response.adapter + ")", promotable: true, method: e.method, url: e.url, host: e.host, headers: e.headers, body: e.body, body_sha256: e.body_sha256, simulated_response: e.simulated_response });
    }
  });
  const findings = evaluatePolicy(opts.policy, { effects, statements, unmanaged_writes: unmanaged });
  const blocked = blockedIds(findings);
  const count = (a: string) => effects.filter((e) => e.adapter === a).length;
  const diff: EffectDiff = {
    schema: "worldbranch.diff.v1",
    run_id: session.run_id,
    created_at: opts.now ?? new Date().toISOString(),
    label: session.label,
    project: session.project,
    command: session.command,
    simulated: opts.simulated ?? false,
    exit_code: opts.exitCode ?? null,
    effects,
    statements,
    passthrough,
    denied,
    unmanaged_writes: unmanaged,
    policy: { name: opts.policy.name, sha256: sha256Canonical(opts.policy), findings },
    summary: { total: effects.length, sqlite: count("sqlite"), fs: count("fs"), http: count("http"), blocked: effects.filter((e) => blocked.has(e.id)).length, promotable: effects.filter((e) => e.promotable && !blocked.has(e.id)).length },
    signer: signerFor(opts.privateKey)
  };
  return signDocument(diff, opts.privateKey);
}

export function writeDiff(session: Session, diff: EffectDiff): string {
  const p = join(session.run_dir, "diff.json");
  writeFileSync(p, JSON.stringify(diff, null, 2) + "\n");
  return p;
}
