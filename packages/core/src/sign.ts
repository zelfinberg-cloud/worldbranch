import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WbError } from "./crypto/errors.js";
import { base64urlDecodeStrict } from "./crypto/encoding.js";
import { publicKeyFromPrivate, signBytes, verifyBytesSync, keyPairFromSeed, generateKeyPair } from "./crypto/ed25519.js";
import { artifactSha256, sha256Hex, withoutSignature } from "./crypto/hash.js";
import { canonicalBytes, parseStrictJson } from "./crypto/jcs.js";
import type { EffectDiff, Receipt, Signer } from "./types.js";

export function keyIdFor(publicKey: string): string {
  return sha256Hex(base64urlDecodeStrict(publicKey, 32)).slice(0, 16);
}

export function signerFor(privateKey: string): Signer {
  const public_key = publicKeyFromPrivate(privateKey);
  return { alg: "Ed25519", key_id: keyIdFor(public_key), public_key };
}

/** The public demo key used for simulated fixtures. Anyone can sign with it; it proves integrity, not identity. */
export const DEMO_KEY = keyPairFromSeed(new Uint8Array(Buffer.from(sha256Hex("worldbranch public demo key v1"), "hex")));

export function signDocument<T extends { signer: Signer; signature?: string }>(doc: T, privateKey: string): T {
  const unsigned = { ...withoutSignature(doc), signer: signerFor(privateKey) } as T;
  return { ...unsigned, signature: signBytes(canonicalBytes(unsigned), privateKey) };
}

export interface VerifyResult { valid: boolean; reason: string; sha256: string }

/** Verifies an Ed25519 signature over RFC 8785 JCS(document without "signature"). */
export function verifyDocument(doc: { signer?: Signer; signature?: string }): VerifyResult {
  const sha = artifactSha256(doc);
  if (!doc.signer || typeof doc.signature !== "string") return { valid: false, reason: "Document is unsigned.", sha256: sha };
  if (doc.signer.alg !== "Ed25519") return { valid: false, reason: "Unsupported signature algorithm.", sha256: sha };
  try {
    if (keyIdFor(doc.signer.public_key) !== doc.signer.key_id) return { valid: false, reason: "key_id does not match public_key.", sha256: sha };
    const ok = verifyBytesSync(canonicalBytes(withoutSignature(doc)), doc.signature, doc.signer.public_key);
    return ok ? { valid: true, reason: "Signature valid.", sha256: sha } : { valid: false, reason: "Signature does not match document contents.", sha256: sha };
  } catch (e) {
    return { valid: false, reason: (e as Error).message, sha256: sha };
  }
}

export const diffSha256 = (d: EffectDiff) => artifactSha256(d);
export const receiptSha256 = (r: Receipt) => artifactSha256(r);

export function readJson<T>(path: string): T {
  return parseStrictJson(readFileSync(path), { maxBytes: 64 * 1024 * 1024 }) as T;
}

export function loadOrCreateKey(path: string): { privateKey: string; created: boolean } {
  if (existsSync(path)) {
    const k = readJson<{ private_key?: string }>(path);
    if (typeof k.private_key !== "string") throw new WbError("INVALID_PRIVATE_KEY", path + " has no private_key.");
    return { privateKey: k.private_key, created: false };
  }
  const kp = generateKeyPair();
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify({ alg: "Ed25519", private_key: kp.privateKey, public_key: kp.publicKey, key_id: keyIdFor(kp.publicKey) }, null, 2) + "\n", { mode: 0o600 });
  return { privateKey: kp.privateKey, created: true };
}

/* ---------- hash-chained receipt journal ---------- */

export function readJournal(dir: string): Receipt[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d{6}\.json$/.test(f)).sort().map((f) => readJson<Receipt>(join(dir, f)));
}

export function nextReceipt(journal: Receipt[], body: Omit<Receipt, "schema" | "seq" | "prev_receipt_sha256" | "signer" | "signature">, privateKey: string): Receipt {
  const last = journal[journal.length - 1];
  const draft: Receipt = { schema: "worldbranch.receipt.v1", seq: last ? last.seq + 1 : 1, prev_receipt_sha256: last ? receiptSha256(last) : null, ...body, signer: signerFor(privateKey) };
  return signDocument(draft, privateKey);
}

export function appendReceipt(dir: string, receipt: Receipt): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, String(receipt.seq).padStart(6, "0") + ".json");
  if (existsSync(path)) throw new WbError("JOURNAL_CONFLICT", "Receipt " + receipt.seq + " already exists.");
  writeFileSync(path, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  return path;
}

export interface JournalVerification { valid: boolean; count: number; head: string | null; errors: { seq: number; reason: string }[] }

/** Verifies every receipt's signature, sequence continuity and prev_receipt_sha256 links. */
export function verifyJournal(receipts: Receipt[]): JournalVerification {
  const errors: { seq: number; reason: string }[] = [];
  let prev: Receipt | undefined;
  receipts.forEach((r, i) => {
    const v = verifyDocument(r);
    if (r.schema !== "worldbranch.receipt.v1") errors.push({ seq: r.seq, reason: "Unknown receipt schema." });
    if (!v.valid) errors.push({ seq: r.seq, reason: v.reason });
    if (r.seq !== i + 1) errors.push({ seq: r.seq, reason: "Expected seq " + (i + 1) + "." });
    const expected = prev ? receiptSha256(prev) : null;
    if (r.prev_receipt_sha256 !== expected) errors.push({ seq: r.seq, reason: "Broken hash chain: prev_receipt_sha256 does not match receipt " + (i) + "." });
    prev = r;
  });
  return { valid: errors.length === 0, count: receipts.length, head: prev ? receiptSha256(prev) : null, errors };
}
