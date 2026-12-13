import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// ../core/src/preload.ts
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/_u64.js
var fromNumH = (n) => n / 2 ** 32 | 0;
var fromNumL = (n) => n >>> 0;
function setU64FromNum(view, byteOffset, n, isLE) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE ? l : h, isLE);
  view.setUint32(byteOffset + 4, isLE ? h : l, isLE);
}

// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle = (title) => title ? `"${title}" ` : "";
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function abool(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function aexists(instance, checkFinished = true) {
  if (checkFinished !== true && checkFinished !== false)
    throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
  const U8_PROTOTYPE = Uint8Array.prototype;
  const GET_PROTOTYPE = Object.getPrototypeOf;
  const IS_VIEW = ArrayBuffer.isView;
  const HAS_OWN = Object.prototype.hasOwnProperty;
  const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
  const oneShot = (msg, opts) => (
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
  );
  return Object.freeze(Object.assign(oneShot, stateful));
}
function _initHasher(hashC, hashCons, info) {
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  if (info)
    Object.assign(hashC, info);
  return Object.freeze(hashC);
}
function _createHasher(hashCons, info) {
  const hashC = (msg, opts) => {
    const h = hashCons(opts);
    try {
      return h.update(msg).digest();
    } catch (error) {
      h.destroy();
      throw error;
    }
  };
  return _initHasher(hashC, hashCons, info);
}
var oidNist = (suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
});

// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/_md.js
var HashMD = class {
  blockLen;
  outputLen;
  canXOF = false;
  padOffset;
  isLE;
  // For partial updates less than block size
  buffer;
  view;
  finished = false;
  length = 0;
  pos = 0;
  destroyed = false;
  constructor(blockLen, outputLen, padOffset, isLE) {
    anumber(blockLen, "blockLen");
    anumber(outputLen, "outputLen");
    anumber(padOffset, "padOffset");
    abool(isLE, "isLE");
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
          buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
          this.process(view, 0);
          buffer.fill(0);
          pos += blockLen;
          processed = true;
          continue;
        }
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE);
    this.process(view, 0);
    this.roundClean();
    const len = this.outputLen;
    const outLen = len / 4;
    const state = this.get();
    if (len % 4 || outLen > state.length)
      throw new Error("invalid outputLen");
    for (let i = 0, p = 0; i < outLen; i++, p += 4) {
      const w = state[i];
      if (isLE) {
        out[p] = w;
        out[p + 1] = w >>> 8;
        out[p + 2] = w >>> 16;
        out[p + 3] = w >>> 24;
      } else {
        out[p] = w >>> 24;
        out[p + 1] = w >>> 16;
        out[p + 2] = w >>> 8;
        out[p + 3] = w;
      }
    }
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
function _primeRoots(out, fn, check) {
  let h = 0;
  for (let p = 2, i = 0; i < out.length; p++) {
    let d = 2;
    while (p % d)
      d++;
    if (d === p) {
      const w = fn(p) % 1 * 2 ** 32 | 0;
      out[i++] = w;
      h = (h << 5) - h + w | 0;
    }
  }
  if (h !== check)
    throw new Error("invalid SHA2 constants");
  return out;
}
var SHA256_IV = /* @__PURE__ */ _primeRoots(
  /* @__PURE__ */ new Uint32Array(8),
  Math.sqrt,
  -1516613119
);

// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/sha2.js
var SHA256_K = /* @__PURE__ */ _primeRoots(
  /* @__PURE__ */ new Int32Array(64),
  Math.cbrt,
  -366505483
);
var SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
var sha256OneShotBusy = false;
function setBig32(out, pos, word) {
  out[pos] = word >>> 24;
  out[pos + 1] = word >>> 16;
  out[pos + 2] = word >>> 8;
  out[pos + 3] = word;
}
var SHA256_S = /* @__PURE__ */ new Int32Array(8);
function sha256Compress(S, W) {
  let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
  let T1 = 0, T2 = 0;
  for (let i = 0; i < 64; i += 2) {
    const j = i & 15;
    let w0 = W[j];
    if (i >= 16) {
      const W15 = W[j + 1 & 15], W2 = W[j + 14 & 15];
      w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
      W[j] = w0;
    }
    T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
    const j1 = i + 1 & 15;
    let w1 = W[j1];
    if (i >= 16) {
      const W15 = W[j1 + 1 & 15], W2 = W[j1 + 14 & 15];
      w1 = (w1 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j1 + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
      W[j1] = w1;
    }
    T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
  }
  S[0] = A + S[0] | 0;
  S[1] = B + S[1] | 0;
  S[2] = C + S[2] | 0;
  S[3] = D + S[3] | 0;
  S[4] = E + S[4] | 0;
  S[5] = F + S[5] | 0;
  S[6] = G + S[6] | 0;
  S[7] = H + S[7] | 0;
}
function sha256OneShotCore(input, len, IV, outputLen, W, S) {
  S.set(IV);
  for (let start = 0; ; start += 64) {
    const blockLen = Math.min(64, Math.max(0, len - start));
    let pos = 0;
    for (; pos + 4 <= blockLen; pos += 4) {
      const offset = start + pos;
      W[pos >>> 2] = input[offset] << 24 | input[offset + 1] << 16 | input[offset + 2] << 8 | input[offset + 3];
    }
    for (let i = pos >>> 2; i < 16; i++)
      W[i] = 0;
    let word = 0;
    let shift = 24;
    for (; pos < blockLen; pos++, shift -= 8)
      word |= input[start + pos] << shift;
    if (len >= start && blockLen < 64)
      W[pos >>> 2] = word | 128 << shift;
    const last = len - start < 56;
    if (last)
      W[15] = len * 8;
    sha256Compress(S, W);
    if (last)
      break;
  }
  const out = new Uint8Array(outputLen);
  for (let pos = 0; pos < outputLen; pos += 4)
    setBig32(out, pos, S[pos >>> 2]);
  return out;
}
function sha256HashOneShot(input, len, IV, outputLen) {
  const shared = !sha256OneShotBusy;
  const W = shared ? SHA256_W : new Int32Array(16);
  const S = shared ? SHA256_S : new Int32Array(8);
  if (shared)
    sha256OneShotBusy = true;
  try {
    return sha256OneShotCore(input, len, IV, outputLen, W, S);
  } finally {
    for (let i = 0; i < 16; i++)
      W[i] = 0;
    for (let i = 0; i < 8; i++)
      S[i] = 0;
    if (shared)
      sha256OneShotBusy = false;
  }
}
function sha256Wrap(stateful, IV) {
  const outputLen = stateful.outputLen;
  return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
}
var SHA2_32B = class extends HashMD {
  // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
  S;
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    const S = new Int32Array(8);
    S.set(IV);
    this.S = S;
  }
  get() {
    return this.S;
  }
  _cloneInto(to) {
    (to ||= new this.constructor()).S.set(this.S);
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getInt32(offset, false);
    sha256Compress(this.S, SHA256_W);
  }
  roundClean() {
    for (let i = 0; i < 16; i++)
      SHA256_W[i] = 0;
  }
  destroy() {
    this.destroyed = true;
    this.buffer.fill(0);
    for (let i = 0; i < 8; i++)
      this.S[i] = 0;
  }
};
var _SHA256 = class extends SHA2_32B {
  constructor() {
    super(32, SHA256_IV);
  }
};
var sha256 = /* @__PURE__ */ sha256Wrap(
  /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
  SHA256_IV
);

// ../core/src/crypto/encoding.ts
var B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var B64URL_LOOKUP = new Map([...B64URL_ALPHABET].map((c, i) => [c, i]));
function utf8Encode(text) {
  return new TextEncoder().encode(text);
}
function bytesToHex(bytes) {
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}

// ../core/src/crypto/hash.ts
function sha256Hex(data) {
  return bytesToHex(sha256(typeof data === "string" ? utf8Encode(data) : data));
}

// ../core/src/util.ts
function matchHost(pattern, host) {
  const p = pattern.toLowerCase();
  const h = host.toLowerCase();
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith("." + base);
  }
  return p === h || !p.includes(":") && h.split(":")[0] === p;
}
function matchUrlPattern(pattern, url) {
  const slash = pattern.indexOf("/");
  const hostPart = slash < 0 ? pattern : pattern.slice(0, slash);
  const prefix = slash < 0 ? "" : pattern.slice(slash);
  if (!matchHost(hostPart, url.host)) return false;
  return !prefix || url.pathname === prefix || url.pathname.startsWith(prefix.endsWith("/") ? prefix : prefix + "/");
}

// ../core/src/http.ts
var SENSITIVE = /(authorization|cookie|token|secret|api[-_]?key|session|password)/i;
var MUTATING = /* @__PURE__ */ new Set(["POST", "PUT", "PATCH", "DELETE"]);
function redactHeaders(h) {
  const out = {};
  for (const [k, v] of h.entries()) out[k.toLowerCase()] = SENSITIVE.test(k) ? "[redacted]" : v;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a < b ? -1 : 1));
}
function adapterFor(cfg, url) {
  for (const [name, patterns] of Object.entries(cfg.adapters ?? {})) {
    for (const p of patterns) if (matchUrlPattern(p, url)) {
      const slash = p.indexOf("/");
      return { name, prefix: slash < 0 ? "" : p.slice(slash) };
    }
  }
  return { name: "generic", prefix: "" };
}
function parseBody(body, contentType) {
  if (!body) return {};
  try {
    if (contentType.includes("json")) {
      const v = JSON.parse(body);
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    }
    if (contentType.includes("x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(body).entries());
  } catch {
  }
  return {};
}
function simulateResponse(adapter, method, url, body, contentType) {
  const h = sha256Hex(method + " " + url.href + "\n" + (body ?? "")).slice(0, 14);
  const fields = parseBody(body, contentType);
  const path = url.pathname.slice(adapter.prefix.length) || "/";
  if (adapter.name === "stripe") {
    const m = /^\/v1\/(refunds|customers|charges|payment_intents|subscriptions)(?:\/([^/]+))?/.exec(path);
    const resource = m?.[1] ?? "object";
    const prefix = { refunds: "re", customers: "cus", charges: "ch", payment_intents: "pi", subscriptions: "sub", object: "obj" };
    const object = resource === "object" ? "unknown" : resource.replace(/s$/, "");
    const out = { id: m?.[2] ?? prefix[resource] + "_sim_" + h, object, livemode: false, simulated: true };
    if (resource === "refunds") Object.assign(out, { amount: Number(fields.amount ?? 0) || null, charge: fields.charge ?? null, currency: fields.currency ?? "usd", status: "pending" });
    if (method === "DELETE") out.deleted = true;
    return { status: 200, body: out };
  }
  if (adapter.name === "email") {
    return { status: 202, body: { id: "msg_sim_" + h, status: "queued", to: fields.to ?? null, simulated: true } };
  }
  return { status: 202, body: { worldbranch: "simulated", status: "pending-approval", request_id: "req_sim_" + h } };
}
function createInterceptor(cfg, realFetch, sink) {
  const wrapped = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const method = req.method.toUpperCase();
    if (url.protocol !== "http:" && url.protocol !== "https:") return realFetch(input, init);
    if (MUTATING.has(method)) {
      const body = req.body ? await req.text() : null;
      const contentType = req.headers.get("content-type") ?? "";
      const adapter = adapterFor(cfg, url);
      const sim = simulateResponse(adapter, method, url, body, contentType);
      sink.effect({ method, url: url.href, host: url.host, headers: redactHeaders(req.headers), body, body_sha256: body === null ? null : sha256Hex(body), simulated_response: { adapter: adapter.name, ...sim } });
      return new Response(JSON.stringify(sim.body), { status: sim.status, headers: { "content-type": "application/json", "x-worldbranch": "simulated" } });
    }
    if ((cfg.allow_get ?? []).some((p) => matchUrlPattern(p, url))) {
      const res = await realFetch(req);
      sink.passthrough({ method, url: url.href, status: res.status });
      return res;
    }
    sink.denied({ method, url: url.href, reason: "host not in http.allow_get" });
    throw new TypeError("WorldBranch denied egress: " + method + " " + url.host + " is not in http.allow_get");
  };
  return wrapped;
}

// ../core/src/preload.ts
var require2 = createRequire(import.meta.url);
var runDir = process.env.WORLDBRANCH_SESSION;
if (runDir && !globalThis.__worldbranch) {
  globalThis.__worldbranch = true;
  const fs = require2("node:fs");
  const append = fs.appendFileSync.bind(fs);
  const session = JSON.parse(fs.readFileSync(resolve(runDir, "session.json"), "utf8"));
  const log = (entry) => append(session.log_path, JSON.stringify(entry) + "\n");
  const tmp = resolve(tmpdir());
  const ignore = [tmp + sep, resolve(runDir) + sep, "/dev/", "/proc/"];
  const toPath = (p) => {
    if (typeof p === "string") return p;
    if (p instanceof URL && p.protocol === "file:") return fileURLToPath(p);
    return null;
  };
  const mapOne = (abs, m) => {
    if (m.type === "file") {
      for (const suf of ["", "-wal", "-shm", "-journal"]) if (abs === m.real + suf) return m.branch + suf;
      return null;
    }
    if (abs === m.real) return m.branch;
    if (abs.startsWith(m.real + sep)) return m.branch + abs.slice(m.real.length);
    return null;
  };
  const remap = (p) => {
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
  const WRITES = /* @__PURE__ */ new Set(["appendFile", "mkdir", "rm", "rmdir", "truncate", "unlink", "writeFile", "createWriteStream", "rename", "copyFile", "cp", "link", "symlink", "chmod", "utimes"]);
  const wrap = (target, name, base, two) => {
    const orig = target[name];
    if (typeof orig !== "function") return;
    const fn = function(...args) {
      const a = remap(args[0]);
      args[0] = a.value;
      let mapped = a.mapped;
      if (two) {
        const b = remap(args[1]);
        args[1] = b.value;
        mapped = mapped || b.mapped;
        if (WRITES.has(base) && !b.mapped && b.abs && !ignore.some((i) => b.abs.startsWith(i))) log({ t: "unmanaged", op: name, path: b.abs });
      } else if (WRITES.has(base) && !mapped && a.abs && !ignore.some((i) => a.abs.startsWith(i))) log({ t: "unmanaged", op: name, path: a.abs });
      return orig.apply(this, args);
    };
    Object.assign(fn, orig);
    Object.defineProperty(fn, "name", { value: name });
    target[name] = fn;
  };
  for (const n of ONE) {
    wrap(fs, n, n, false);
    wrap(fs, n + "Sync", n, false);
  }
  for (const n of TWO) {
    wrap(fs, n, n, true);
    wrap(fs, n + "Sync", n, true);
  }
  const fsp = fs.promises;
  for (const n of ONE) wrap(fsp, n, n, false);
  for (const n of TWO) wrap(fsp, n, n, true);
  const sqlite = require2("node:sqlite");
  const Orig = sqlite.DatabaseSync;
  const labelFor = (abs) => session.map.find((m) => m.type === "file" && abs === m.real)?.rel ?? null;
  class DatabaseSync extends Orig {
    #db;
    constructor(...args) {
      const p = args[0];
      const a = typeof p === "string" && p === ":memory:" ? { value: p, mapped: false, abs: null } : remap(p);
      const nextArgs = [a.value, ...args.slice(1)].filter((x, i) => i === 0 || x !== void 0);
      super(...nextArgs);
      this.#db = labelFor(a.abs) ?? (a.abs ? "unmanaged:" + a.abs : ":memory:");
      if (a.abs && !a.mapped && !ignore.some((i) => a.abs.startsWith(i))) log({ t: "unmanaged", op: "sqlite.open", path: a.abs });
    }
    exec(sql) {
      log({ t: "sql", db: this.#db, sql: String(sql) });
      return super.exec(sql);
    }
    prepare(sql) {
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
