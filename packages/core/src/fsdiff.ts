import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "./crypto/hash.js";
import { lineStats } from "./linediff.js";
import type { FsEffect } from "./types.js";
import { effectId } from "./util.js";

export const MAX_INLINE_TEXT = 256 * 1024;

/** Recursively lists regular files under dir as "/"-separated relative paths, sorted. */
export function listFiles(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = prefix ? prefix + "/" + ent.name : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(join(dir, ent.name), rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out;
}

function decodeText(buf: Buffer): string | null {
  if (buf.length > MAX_INLINE_TEXT || buf.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}

export function fileSha256(path: string): string | null {
  return existsSync(path) && statSync(path).isFile() ? sha256Hex(readFileSync(path)) : null;
}

/** File- and line-level diff of a declared directory root between the base snapshot and the branch. */
export function diffTree(rootLabel: string, baseDir: string, branchDir: string): FsEffect[] {
  const files = [...new Set([...listFiles(baseDir), ...listFiles(branchDir)])].sort();
  const effects: FsEffect[] = [];
  for (const rel of files) {
    const path = rootLabel + "/" + rel;
    const a = existsSync(join(baseDir, rel)) ? readFileSync(join(baseDir, rel)) : null;
    const b = existsSync(join(branchDir, rel)) ? readFileSync(join(branchDir, rel)) : null;
    const ha = a ? sha256Hex(a) : null;
    const hb = b ? sha256Hex(b) : null;
    if (ha === hb) continue;
    const ta = a ? decodeText(a) : null;
    const tb = b ? decodeText(b) : null;
    const binary = (a !== null && ta === null) || (b !== null && tb === null);
    const stats = binary ? { added: 0, removed: 0 } : lineStats(ta ?? "", tb ?? "", a === null, b === null);
    const kind = a === null ? "fs.add" : b === null ? "fs.delete" : "fs.modify";
    const verb = kind === "fs.add" ? "Create" : kind === "fs.delete" ? "Delete" : "Modify";
    effects.push({
      id: effectId(kind, path),
      kind,
      adapter: "fs",
      target: path,
      path,
      summary: verb + " " + path + (binary ? " (binary)" : " (+" + stats.added + " −" + stats.removed + ")"),
      promotable: true,
      before_sha256: ha,
      after_sha256: hb,
      binary,
      size_before: a ? a.length : null,
      size_after: b ? b.length : null,
      before_text: binary ? null : ta,
      after_text: binary ? null : tb,
      lines_added: stats.added,
      lines_removed: stats.removed
    });
  }
  return effects;
}
