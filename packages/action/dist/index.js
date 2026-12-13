import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// src/run.ts
import { appendFileSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join4, resolve as resolve2 } from "node:path";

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
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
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
var SHA512_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  4089235720,
  3144134277,
  2227873595,
  1013904242,
  4271175723,
  2773480762,
  1595750129,
  1359893119,
  2917565137,
  2600822924,
  725511199,
  528734635,
  4215389547,
  1541459225,
  327033209
]);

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
  let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G2 = S[6], H = S[7];
  let T1 = 0, T2 = 0;
  for (let i = 0; i < 64; i += 2) {
    const j = i & 15;
    let w0 = W[j];
    if (i >= 16) {
      const W15 = W[j + 1 & 15], W2 = W[j + 14 & 15];
      w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
      W[j] = w0;
    }
    T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G2 ^ E & (F ^ G2)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G2;
    G2 = F;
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
    T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G2 ^ E & (F ^ G2)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G2;
    G2 = F;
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
  S[6] = G2 + S[6] | 0;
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
var SHA512_K = /* @__PURE__ */ (() => {
  const K = new Uint32Array(160);
  const big = BigInt;
  const _2n = big(2);
  const _3n = big(3);
  const _2_32n = big(2 ** 32);
  for (let p = 2, i = 0; i < 160; p++) {
    let d = 2;
    while (p % d)
      d++;
    if (d < p)
      continue;
    const n = big(p) << big(192);
    let y = big(Math.ceil(Math.cbrt(p) * 2 ** 40)) << big(24);
    let x;
    do {
      x = y;
      y = (_2n * x + n / (x * x)) / _3n;
    } while (y < x);
    K[i++] = Number(x / _2_32n);
    K[i++] = Number(x % _2_32n);
  }
  return K;
})();
var SHA512_W_H = /* @__PURE__ */ new Uint32Array(16);
var SHA512_W_L = /* @__PURE__ */ new Uint32Array(16);
var SHA512_S = /* @__PURE__ */ new Int32Array(16);
var sha512OneShotBusy = false;
function sha512Compress(S, Wh, Wl) {
  let Ah = S[0] | 0;
  let Al = S[1] | 0;
  let Bh = S[2] | 0;
  let Bl = S[3] | 0;
  let Ch = S[4] | 0;
  let Cl = S[5] | 0;
  let Dh = S[6] | 0;
  let Dl = S[7] | 0;
  let Eh = S[8] | 0;
  let El = S[9] | 0;
  let Fh = S[10] | 0;
  let Fl = S[11] | 0;
  let Gh = S[12] | 0;
  let Gl = S[13] | 0;
  let Hh = S[14] | 0;
  let Hl = S[15] | 0;
  for (let i = 0; i < 80; i++) {
    const j = i & 15;
    if (i >= 16) {
      const xh = Wh[j + 1 & 15];
      const xl = Wl[j + 1 & 15];
      const yh = Wh[j + 14 & 15];
      const yl = Wl[j + 14 & 15];
      const s0h = xh >>> 1 ^ xl << 31 ^ xh >>> 8 ^ xl << 24 ^ xh >>> 7;
      const s0l = xh << 31 ^ xl >>> 1 ^ xh << 24 ^ xl >>> 8 ^ xh << 25 ^ xl >>> 7;
      const s1h = yh >>> 19 ^ yl << 13 ^ yh << 3 ^ yl >>> 29 ^ yh >>> 6;
      const s1l = yh << 13 ^ yl >>> 19 ^ yh >>> 29 ^ yl << 3 ^ yh << 26 ^ yl >>> 6;
      const lo = Wl[j + 9 & 15] + Wl[j] + (s0l >>> 0) + (s1l >>> 0);
      Wh[j] = Wh[j + 9 & 15] + Wh[j] + s0h + s1h + (lo / 2 ** 32 | 0);
      Wl[j] = lo;
    }
    const S1h = Eh >>> 14 ^ El << 18 ^ Eh >>> 18 ^ El << 14 ^ Eh << 23 ^ El >>> 9;
    const S1l = Eh << 18 ^ El >>> 14 ^ Eh << 14 ^ El >>> 18 ^ Eh >>> 9 ^ El << 23;
    const t1l = (Hl >>> 0) + SHA512_K[2 * i + 1] + Wl[j] + ((Gl ^ El & (Fl ^ Gl)) >>> 0) + (S1l >>> 0);
    const T1h = Hh + SHA512_K[2 * i] + Wh[j] + (Gh ^ Eh & (Fh ^ Gh)) + S1h;
    const S0h = Ah >>> 28 ^ Al << 4 ^ Ah << 30 ^ Al >>> 2 ^ Ah << 25 ^ Al >>> 7;
    const S0l = Ah << 4 ^ Al >>> 28 ^ Ah >>> 2 ^ Al << 30 ^ Ah >>> 7 ^ Al << 25;
    const MAJh = Ah & Bh ^ Ch & (Ah ^ Bh);
    const MAJl = Al & Bl ^ Cl & (Al ^ Bl);
    Hh = Gh;
    Hl = Gl;
    Gh = Fh;
    Gl = Fl;
    Fh = Eh;
    Fl = El;
    const el = (Dl >>> 0) + t1l;
    Eh = Dh + T1h + (el / 2 ** 32 | 0) | 0;
    El = el | 0;
    Dh = Ch;
    Dl = Cl;
    Ch = Bh;
    Cl = Bl;
    Bh = Ah;
    Bl = Al;
    const al = t1l + (S0l >>> 0) + (MAJl >>> 0);
    Ah = T1h + S0h + MAJh + (al / 2 ** 32 | 0) | 0;
    Al = al | 0;
  }
  let l = (S[1] >>> 0) + (Al >>> 0);
  S[0] += Ah + (l / 2 ** 32 | 0);
  S[1] = l;
  l = (S[3] >>> 0) + (Bl >>> 0);
  S[2] += Bh + (l / 2 ** 32 | 0);
  S[3] = l;
  l = (S[5] >>> 0) + (Cl >>> 0);
  S[4] += Ch + (l / 2 ** 32 | 0);
  S[5] = l;
  l = (S[7] >>> 0) + (Dl >>> 0);
  S[6] += Dh + (l / 2 ** 32 | 0);
  S[7] = l;
  l = (S[9] >>> 0) + (El >>> 0);
  S[8] += Eh + (l / 2 ** 32 | 0);
  S[9] = l;
  l = (S[11] >>> 0) + (Fl >>> 0);
  S[10] += Fh + (l / 2 ** 32 | 0);
  S[11] = l;
  l = (S[13] >>> 0) + (Gl >>> 0);
  S[12] += Gh + (l / 2 ** 32 | 0);
  S[13] = l;
  l = (S[15] >>> 0) + (Hl >>> 0);
  S[14] += Hh + (l / 2 ** 32 | 0);
  S[15] = l;
}
function sha512PaddedWord(input, len, pos) {
  if (pos + 4 <= len)
    return input[pos] << 24 | input[pos + 1] << 16 | input[pos + 2] << 8 | input[pos + 3];
  let word = 0;
  for (let k = 0; k < 4 && pos + k <= len; k++)
    word |= (pos + k < len ? input[pos + k] : 128) << 24 - 8 * k;
  return word;
}
function sha512OneShotCore(input, len, IV, outputLen, S, Wh, Wl) {
  S.set(IV);
  const end = len < 112 ? 128 : 256;
  for (let block = 0; block < end; block += 128) {
    for (let i = 0; i < 16; i++) {
      Wh[i] = sha512PaddedWord(input, len, block + i * 8);
      Wl[i] = sha512PaddedWord(input, len, block + i * 8 + 4);
    }
    if (block + 128 === end)
      Wl[15] = len * 8;
    sha512Compress(S, Wh, Wl);
  }
  const out = new Uint8Array(outputLen);
  for (let pos = 0; pos < outputLen; pos += 4)
    setBig32(out, pos, S[pos >>> 2]);
  return out;
}
function sha512HashOneShot(input, len, IV, outputLen) {
  const shared = !sha512OneShotBusy;
  const S = shared ? SHA512_S : new Int32Array(16);
  const Wh = shared ? SHA512_W_H : new Uint32Array(16);
  const Wl = shared ? SHA512_W_L : new Uint32Array(16);
  if (shared)
    sha512OneShotBusy = true;
  try {
    return sha512OneShotCore(input, len, IV, outputLen, S, Wh, Wl);
  } finally {
    clean(S, Wh, Wl);
    if (shared)
      sha512OneShotBusy = false;
  }
}
function sha512Wrap(stateful, IV) {
  const outputLen = stateful.outputLen;
  return _wrapShortHash(stateful, 239, (input, len) => sha512HashOneShot(input, len, IV, outputLen));
}
var SHA2_64B = class extends HashMD {
  // Chaining value as sixteen high/low u32 halves: Ah, Al, Bh, Bl, ..., Hh, Hl. The shared
  // compressor updates it in place, so `process()` copies no state in or out. Int32Array matches
  // the compressor's other callers (one element type at every call site).
  S;
  constructor(outputLen, IV) {
    super(128, outputLen, 16, false);
    this.S = new Int32Array(IV);
  }
  get() {
    return this.S;
  }
  _cloneInto(to) {
    (to ||= new this.constructor()).S.set(this.S);
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 8) {
      SHA512_W_H[i] = view.getUint32(offset);
      SHA512_W_L[i] = view.getUint32(offset + 4);
    }
    sha512Compress(this.S, SHA512_W_H, SHA512_W_L);
  }
  roundClean() {
    clean(SHA512_W_H, SHA512_W_L);
  }
  destroy() {
    this.destroyed = true;
    clean(this.buffer, this.S);
  }
};
var _SHA512 = class extends SHA2_64B {
  constructor() {
    super(64, SHA512_IV);
  }
};
var sha256 = /* @__PURE__ */ sha256Wrap(
  /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
  SHA256_IV
);
var sha512 = /* @__PURE__ */ sha512Wrap(
  /* @__PURE__ */ _createHasher(() => new _SHA512(), /* @__PURE__ */ oidNist(3)),
  SHA512_IV
);

// ../core/dist/crypto/errors.js
var WbError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "WbError";
    this.code = code;
  }
};

// ../core/dist/crypto/encoding.js
var B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var B64URL_LOOKUP = new Map([...B64URL_ALPHABET].map((c, i) => [c, i]));
function utf8Encode(text) {
  return new TextEncoder().encode(text);
}
function utf8DecodeStrict(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new WbError("INVALID_UTF8", "Input is not valid UTF-8.");
  }
}
function base64urlEncode(bytes) {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
    out += B64URL_ALPHABET[n >> 18 & 63] + B64URL_ALPHABET[n >> 12 & 63] + B64URL_ALPHABET[n >> 6 & 63] + B64URL_ALPHABET[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64URL_ALPHABET[n >> 18 & 63] + B64URL_ALPHABET[n >> 12 & 63];
  } else if (rest === 2) {
    const n = bytes[i] << 16 | bytes[i + 1] << 8;
    out += B64URL_ALPHABET[n >> 18 & 63] + B64URL_ALPHABET[n >> 12 & 63] + B64URL_ALPHABET[n >> 6 & 63];
  }
  return out;
}
function base64urlDecodeStrict(text, expectedLength) {
  if (typeof text !== "string" || text.length % 4 === 1) {
    throw new WbError("INVALID_BASE64URL", "Malformed base64url value.");
  }
  const out = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text) {
    const v = B64URL_LOOKUP.get(ch);
    if (v === void 0)
      throw new WbError("INVALID_BASE64URL", "Malformed base64url value.");
    buffer = buffer << 6 | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push(buffer >> bits & 255);
    }
  }
  if (bits > 0 && (buffer & (1 << bits) - 1) !== 0) {
    throw new WbError("INVALID_BASE64URL", "Non-canonical base64url value.");
  }
  const bytes = Uint8Array.from(out);
  if (expectedLength !== void 0 && bytes.length !== expectedLength) {
    throw new WbError("INVALID_LENGTH", `Expected ${expectedLength} bytes, received ${bytes.length}.`);
  }
  return bytes;
}
function bytesToHex(bytes) {
  let s = "";
  for (const b of bytes)
    s += b.toString(16).padStart(2, "0");
  return s;
}

// ../../node_modules/.pnpm/canonicalize@5.1.0/node_modules/canonicalize/lib/canonicalize.js
function serializeString(value) {
  if (!value.isWellFormed()) {
    throw new Error("Lone surrogate is not allowed");
  }
  return JSON.stringify(value);
}
function serializePrimitive(value) {
  switch (typeof value) {
    case "number":
      if (isNaN(value)) {
        throw new Error("NaN is not allowed");
      }
      if (!isFinite(value)) {
        throw new Error("Infinity is not allowed");
      }
      return JSON.stringify(value);
    case "string":
      return serializeString(value);
    case "boolean":
      return value ? "true" : "false";
    default:
      return JSON.stringify(value);
  }
}
function enterValue(value, seen) {
  let wrappers = null;
  while (value !== null && typeof value === "object" && typeof value.toJSON === "function") {
    if (seen.has(value)) {
      throw new Error("Circular reference detected");
    }
    seen.add(value);
    (wrappers ??= []).push(value);
    value = value.toJSON();
  }
  if (value instanceof Number || value instanceof String || value instanceof Boolean) {
    value = value.valueOf();
  }
  if (value === null || typeof value !== "object") {
    if (wrappers !== null) {
      for (const wrapper of wrappers) seen.delete(wrapper);
    }
    return serializePrimitive(value);
  }
  if (seen.has(value)) {
    throw new Error("Circular reference detected");
  }
  seen.add(value);
  return {
    container: value,
    // null marks an array frame; object frames carry their sorted keys.
    // `sort()`'s default comparator orders by UTF-16 code unit, which is the
    // order JCS requires.
    keys: Array.isArray(value) ? null : Object.keys(value).sort(),
    // Next child to serialize; the frame resumes here after a nested
    // container's subtree completes.
    index: 0,
    // Whether no member has been emitted yet (controls comma placement).
    first: true,
    // toJSON wrappers to release from `seen` when this frame completes.
    wrappers
  };
}
function canonicalize(object) {
  if (object === null || typeof object !== "object") {
    return serializePrimitive(object);
  }
  const seen = /* @__PURE__ */ new Set();
  const root = enterValue(object, seen);
  if (typeof root !== "object") {
    return root;
  }
  let result = root.keys === null ? "[" : "{";
  const stack = [root];
  outer:
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const container = frame.container;
      if (frame.keys === null) {
        while (frame.index < container.length) {
          const i = frame.index++;
          if (i > 0) {
            result += ",";
          }
          const element = container[i];
          const value = element === void 0 || typeof element === "symbol" || typeof element === "function" ? null : element;
          if (value === null || typeof value !== "object") {
            result += serializePrimitive(value);
            continue;
          }
          const child = enterValue(value, seen);
          if (typeof child !== "object") {
            result += child === void 0 ? "null" : child;
            continue;
          }
          result += child.keys === null ? "[" : "{";
          stack.push(child);
          continue outer;
        }
        result += "]";
      } else {
        const keys = frame.keys;
        while (frame.index < keys.length) {
          const key = keys[frame.index++];
          const value = container[key];
          if (value === void 0 || typeof value === "symbol" || typeof value === "function") {
            continue;
          }
          if (value === null || typeof value !== "object") {
            if (frame.first) {
              frame.first = false;
            } else {
              result += ",";
            }
            result += serializeString(key) + ":" + serializePrimitive(value);
            continue;
          }
          const child = enterValue(value, seen);
          if (child === void 0) {
            continue;
          }
          if (frame.first) {
            frame.first = false;
          } else {
            result += ",";
          }
          result += serializeString(key) + ":";
          if (typeof child !== "object") {
            result += child;
            continue;
          }
          result += child.keys === null ? "[" : "{";
          stack.push(child);
          continue outer;
        }
        result += "}";
      }
      seen.delete(container);
      if (frame.wrappers !== null) {
        for (const wrapper of frame.wrappers) seen.delete(wrapper);
      }
      stack.pop();
    }
  return result;
}

// ../core/dist/crypto/jcs.js
var DEFAULT_JSON_LIMITS = {
  maxBytes: 2 * 1024 * 1024,
  maxDepth: 32,
  maxArrayLength: 1e4,
  maxStringLength: 1e6
};
var OPENAPI_JSON_LIMITS = {
  maxBytes: 20 * 1024 * 1024,
  maxDepth: 128,
  maxArrayLength: 1e5,
  maxStringLength: 5e6
};
function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 55296 && c <= 56319) {
      const n = s.charCodeAt(i + 1);
      if (!(n >= 56320 && n <= 57343))
        return true;
      i++;
    } else if (c >= 56320 && c <= 57343) {
      return true;
    }
  }
  return false;
}
function assertJsonValue(value, maxDepth = 256, depth = 0) {
  if (depth > maxDepth)
    throw new WbError("JSON_TOO_DEEP", `JSON nesting exceeds ${maxDepth} levels.`);
  if (value === null || typeof value === "boolean")
    return;
  if (typeof value === "string") {
    if (hasLoneSurrogate(value))
      throw new WbError("INVALID_UNICODE", "Strings must not contain lone surrogates.");
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw new WbError("INVALID_NUMBER", "NaN and Infinity are not valid JSON numbers.");
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value)
      assertJsonValue(item, maxDepth, depth + 1);
    return;
  }
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new WbError("INVALID_JSON_VALUE", "Only plain JSON objects can be canonicalized.");
    }
    for (const [k, v] of Object.entries(value)) {
      if (hasLoneSurrogate(k))
        throw new WbError("INVALID_UNICODE", "Object keys must not contain lone surrogates.");
      if (v === void 0)
        throw new WbError("INVALID_JSON_VALUE", `Property "${k}" is undefined.`);
      assertJsonValue(v, maxDepth, depth + 1);
    }
    return;
  }
  throw new WbError("INVALID_JSON_VALUE", `Unsupported JSON value of type ${typeof value}.`);
}
function canonicalize2(value) {
  assertJsonValue(value);
  const out = canonicalize(value);
  if (typeof out !== "string")
    throw new WbError("INVALID_JSON_VALUE", "Value cannot be canonicalized.");
  return out;
}
function canonicalBytes(value) {
  return utf8Encode(canonicalize2(value));
}
function parseStrictJson(input, limits = {}) {
  const lim = { ...DEFAULT_JSON_LIMITS, ...limits };
  let text;
  if (typeof input === "string") {
    if (utf8Encode(input).length > lim.maxBytes)
      throw new WbError("JSON_TOO_LARGE", `JSON exceeds ${lim.maxBytes} bytes.`);
    text = input;
  } else {
    if (input.length > lim.maxBytes)
      throw new WbError("JSON_TOO_LARGE", `JSON exceeds ${lim.maxBytes} bytes.`);
    text = utf8DecodeStrict(input);
  }
  if (text.charCodeAt(0) === 65279)
    text = text.slice(1);
  let pos = 0;
  const fail = (msg) => {
    throw new WbError("MALFORMED_JSON", `${msg} at position ${pos}.`);
  };
  const ws = () => {
    while (pos < text.length) {
      const c = text.charCodeAt(pos);
      if (c === 32 || c === 10 || c === 13 || c === 9)
        pos++;
      else
        break;
    }
  };
  const parseString = () => {
    pos++;
    let out = "";
    let start = pos;
    while (true) {
      if (pos >= text.length)
        fail("Unterminated string");
      const c = text.charCodeAt(pos);
      if (c === 34) {
        out += text.slice(start, pos);
        pos++;
        break;
      }
      if (c < 32)
        fail("Unescaped control character in string");
      if (c === 92) {
        out += text.slice(start, pos);
        const e = text[pos + 1];
        pos += 2;
        switch (e) {
          case '"':
            out += '"';
            break;
          case "\\":
            out += "\\";
            break;
          case "/":
            out += "/";
            break;
          case "b":
            out += "\b";
            break;
          case "f":
            out += "\f";
            break;
          case "n":
            out += "\n";
            break;
          case "r":
            out += "\r";
            break;
          case "t":
            out += "	";
            break;
          case "u": {
            const hex = text.slice(pos, pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex))
              fail("Invalid unicode escape");
            out += String.fromCharCode(parseInt(hex, 16));
            pos += 4;
            break;
          }
          default:
            fail("Invalid escape sequence");
        }
        start = pos;
      } else {
        pos++;
      }
      if (out.length + (pos - start) > lim.maxStringLength) {
        throw new WbError("JSON_STRING_TOO_LONG", `String exceeds ${lim.maxStringLength} characters.`);
      }
    }
    if (hasLoneSurrogate(out))
      throw new WbError("INVALID_UNICODE", "Strings must not contain lone surrogates.");
    return out;
  };
  const parseNumber = () => {
    const m = /^-?(?:0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(pos, pos + 400));
    if (!m)
      fail("Invalid number");
    const lit = m[0];
    pos += lit.length;
    const n = Number(lit);
    if (!Number.isFinite(n))
      throw new WbError("INVALID_NUMBER", "Number is outside the IEEE-754 double range.");
    if (!m[1] && !m[2] && !Number.isSafeInteger(n)) {
      throw new WbError("UNSUPPORTED_NUMBER_PRECISION", "Integer exceeds the IEEE-754 safe integer range and would lose precision.");
    }
    return n;
  };
  const parseValue = (depth) => {
    if (depth > lim.maxDepth)
      throw new WbError("JSON_TOO_DEEP", `JSON nesting exceeds ${lim.maxDepth} levels.`);
    ws();
    const c = text[pos];
    if (c === "{") {
      pos++;
      const obj = /* @__PURE__ */ Object.create(null);
      const seen = /* @__PURE__ */ new Set();
      ws();
      if (text[pos] === "}") {
        pos++;
        return Object.assign({}, obj);
      }
      while (true) {
        ws();
        if (text[pos] !== '"')
          fail("Expected string key");
        const key = parseString();
        if (seen.has(key))
          throw new WbError("DUPLICATE_KEY", `Duplicate object key "${key}".`);
        seen.add(key);
        ws();
        if (text[pos] !== ":")
          fail("Expected ':'");
        pos++;
        obj[key] = parseValue(depth + 1);
        ws();
        if (text[pos] === ",") {
          pos++;
          continue;
        }
        if (text[pos] === "}") {
          pos++;
          break;
        }
        fail("Expected ',' or '}'");
      }
      const plain = {};
      for (const k of Object.keys(obj)) {
        Object.defineProperty(plain, k, { value: obj[k], enumerable: true, writable: true, configurable: true });
      }
      return plain;
    }
    if (c === "[") {
      pos++;
      const arr = [];
      ws();
      if (text[pos] === "]") {
        pos++;
        return arr;
      }
      while (true) {
        arr.push(parseValue(depth + 1));
        if (arr.length > lim.maxArrayLength)
          throw new WbError("JSON_ARRAY_TOO_LARGE", `Array exceeds ${lim.maxArrayLength} elements.`);
        ws();
        if (text[pos] === ",") {
          pos++;
          continue;
        }
        if (text[pos] === "]") {
          pos++;
          break;
        }
        fail("Expected ',' or ']'");
      }
      return arr;
    }
    if (c === '"')
      return parseString();
    if (c === "t" && text.startsWith("true", pos)) {
      pos += 4;
      return true;
    }
    if (c === "f" && text.startsWith("false", pos)) {
      pos += 5;
      return false;
    }
    if (c === "n" && text.startsWith("null", pos)) {
      pos += 4;
      return null;
    }
    if (c === "-" || c !== void 0 && c >= "0" && c <= "9")
      return parseNumber();
    return fail("Unexpected token");
  };
  const value = parseValue(0);
  ws();
  if (pos !== text.length)
    fail("Unexpected trailing content");
  return value;
}

// ../core/dist/crypto/hash.js
function sha256Hex(data) {
  return bytesToHex(sha256(typeof data === "string" ? utf8Encode(data) : data));
}
function sha256Canonical(value) {
  return sha256Hex(canonicalBytes(value));
}
function withoutSignature(artifact) {
  const copy = { ...artifact };
  delete copy.signature;
  return copy;
}

// ../core/dist/util.js
function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/")
          i++;
      } else
        re += "[^/]*";
    } else if (c === "?")
      re += "[^/]";
    else
      re += c.replace(/[.+^$|()[\]{}\\]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}
var matchGlob = (glob, path) => globToRegExp(glob).test(path);
function matchHost(pattern, host) {
  const p = pattern.toLowerCase();
  const h = host.toLowerCase();
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith("." + base);
  }
  return p === h || !p.includes(":") && h.split(":")[0] === p;
}
function effectId(...parts) {
  return "fx_" + sha256Hex(parts.join("\0")).slice(0, 12);
}

// ../core/dist/config.js
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, normalize } from "node:path";
var CONFIG_FILE = "worldbranch.json";
var DEFAULT_POLICY = {
  schema: "worldbranch.policy.v1",
  name: "default",
  rules: {
    sql_no_unbounded_write: true,
    sql_max_rows_per_table: 25,
    sql_protected_tables: [],
    sql_allow_schema_changes: false,
    http_deny_hosts: [],
    http_max_requests: 50,
    fs_deny_paths: [".env", ".env.*", "**/*.pem", "**/*.key", "secrets/**"],
    fs_max_files_changed: 100,
    warn_unmanaged_writes: true
  }
};
function relPath(p, field) {
  if (typeof p !== "string" || !p || isAbsolute(p))
    throw new WbError("INVALID_CONFIG", field + " entries must be relative paths inside the project.");
  const n = normalize(p).split("\\").join("/").replace(/\/$/, "");
  if (n === ".." || n.startsWith("../"))
    throw new WbError("INVALID_CONFIG", field + " entries must stay inside the project.");
  return n;
}
var strList = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
function parseConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new WbError("INVALID_CONFIG", "worldbranch.json must be an object.");
  const v = value;
  const http = v.http && typeof v.http === "object" ? v.http : {};
  const adapters = {};
  for (const [k, list] of Object.entries(http.adapters ?? {}))
    adapters[k] = strList(list);
  const credentials = {};
  for (const [host, hdrs] of Object.entries(http.credentials ?? {})) {
    credentials[host] = {};
    for (const [h, src] of Object.entries(hdrs ?? {}))
      if (typeof src === "string")
        credentials[host][h.toLowerCase()] = src;
  }
  return {
    project: typeof v.project === "string" && v.project ? v.project : "project",
    sqlite: strList(v.sqlite).map((p) => relPath(p, "sqlite")),
    fs: strList(v.fs).map((p) => relPath(p, "fs")),
    http: { allow_get: strList(http.allow_get), adapters, credentials },
    policy: typeof v.policy === "string" ? relPath(v.policy, "policy") : void 0
  };
}
function loadConfig(projectRoot) {
  const file = join(projectRoot, CONFIG_FILE);
  if (!existsSync(file))
    throw new WbError("CONFIG_NOT_FOUND", "No " + CONFIG_FILE + " in " + projectRoot + '. Run "worldbranch init" first.');
  return parseConfig(parseStrictJson(readFileSync(file)));
}
function parsePolicy(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new WbError("INVALID_POLICY", "Policy must be an object.");
  const v = value;
  if (v.schema !== "worldbranch.policy.v1")
    throw new WbError("INVALID_POLICY", "Policy schema must be worldbranch.policy.v1.");
  const r = v.rules && typeof v.rules === "object" ? v.rules : {};
  const num = (x) => typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : void 0;
  const bool = (x) => typeof x === "boolean" ? x : void 0;
  const rules = {};
  const set = (k, val) => {
    if (val !== void 0)
      rules[k] = val;
  };
  set("sql_no_unbounded_write", bool(r.sql_no_unbounded_write));
  set("sql_max_rows_per_table", num(r.sql_max_rows_per_table));
  set("sql_protected_tables", Array.isArray(r.sql_protected_tables) ? strList(r.sql_protected_tables) : void 0);
  set("sql_allow_schema_changes", bool(r.sql_allow_schema_changes));
  set("http_deny_hosts", Array.isArray(r.http_deny_hosts) ? strList(r.http_deny_hosts) : void 0);
  set("http_max_requests", num(r.http_max_requests));
  set("fs_deny_paths", Array.isArray(r.fs_deny_paths) ? strList(r.fs_deny_paths) : void 0);
  set("fs_max_files_changed", num(r.fs_max_files_changed));
  set("warn_unmanaged_writes", bool(r.warn_unmanaged_writes));
  return { schema: "worldbranch.policy.v1", name: typeof v.name === "string" && v.name ? v.name.slice(0, 80) : "custom", rules };
}
function loadPolicy(projectRoot, config) {
  if (!config.policy)
    return DEFAULT_POLICY;
  return parsePolicy(parseStrictJson(readFileSync(join(projectRoot, config.policy))));
}

// ../core/dist/policy.js
function unboundedWrites(sql) {
  const out = [];
  const cleaned = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''");
  for (const stmt of cleaned.split(";")) {
    const m = /^\s*(DELETE\s+FROM|UPDATE(?:\s+OR\s+\w+)?)\s+["\x60[]?([A-Za-z_][\w]*)/i.exec(stmt);
    if (!m)
      continue;
    if (/\bWHERE\b/i.test(stmt))
      continue;
    out.push({ verb: m[1].toUpperCase().startsWith("DELETE") ? "DELETE" : "UPDATE", table: m[2] });
  }
  return out;
}
function evaluatePolicy(policy, input) {
  const r = policy.rules;
  const findings = [];
  const { effects } = input;
  const sqlRows = effects.filter((e) => e.kind === "sql.insert" || e.kind === "sql.update" || e.kind === "sql.delete");
  if (r.sql_no_unbounded_write) {
    const seen = /* @__PURE__ */ new Set();
    for (const s of input.statements) {
      for (const w of unboundedWrites(s.sql)) {
        const tag = s.db + "|" + w.verb + "|" + w.table;
        if (seen.has(tag))
          continue;
        seen.add(tag);
        const ids = sqlRows.filter((e) => e.adapter === "sqlite" && "table" in e && e.table === w.table && e.db === s.db && e.kind === (w.verb === "DELETE" ? "sql.delete" : "sql.update")).map((e) => e.id);
        findings.push({ rule: "sql_no_unbounded_write", severity: "block", message: w.verb + " on " + w.table + " without a WHERE clause (" + ids.length + " rows affected).", effect_ids: ids });
      }
    }
  }
  if (r.sql_max_rows_per_table !== void 0) {
    const by = /* @__PURE__ */ new Map();
    for (const e of sqlRows)
      if ("table" in e)
        by.set(e.db + "#" + e.table, [...by.get(e.db + "#" + e.table) ?? [], e.id]);
    for (const [t, ids] of [...by.entries()].sort())
      if (ids.length > r.sql_max_rows_per_table)
        findings.push({ rule: "sql_max_rows_per_table", severity: "block", message: ids.length + " rows changed in " + t + " (limit " + r.sql_max_rows_per_table + ").", effect_ids: ids });
  }
  for (const t of r.sql_protected_tables ?? []) {
    const ids = effects.filter((e) => e.adapter === "sqlite" && "table" in e && e.table === t).map((e) => e.id);
    if (ids.length)
      findings.push({ rule: "sql_protected_tables", severity: "block", message: "Protected table " + t + " was modified.", effect_ids: ids });
  }
  if (!r.sql_allow_schema_changes) {
    const ids = effects.filter((e) => e.kind === "sql.schema").map((e) => e.id);
    if (ids.length)
      findings.push({ rule: "sql_allow_schema_changes", severity: "block", message: ids.length + " schema change(s) detected; V1 never promotes DDL automatically.", effect_ids: ids });
  }
  const http = effects.filter((e) => e.kind === "http.request");
  for (const pat of r.http_deny_hosts ?? []) {
    const ids = http.filter((e) => e.kind === "http.request" && matchHost(pat, e.host)).map((e) => e.id);
    if (ids.length)
      findings.push({ rule: "http_deny_hosts", severity: "block", message: ids.length + " request(s) to denied host pattern " + pat + ".", effect_ids: ids });
  }
  if (r.http_max_requests !== void 0 && http.length > r.http_max_requests)
    findings.push({ rule: "http_max_requests", severity: "block", message: http.length + " mutating HTTP requests (limit " + r.http_max_requests + ").", effect_ids: http.map((e) => e.id) });
  const fsx = effects.filter((e) => e.adapter === "fs");
  for (const g of r.fs_deny_paths ?? []) {
    const ids = fsx.filter((e) => "path" in e && (matchGlob(g, e.path) || matchGlob(g, e.path.split("/").pop() ?? ""))).map((e) => e.id);
    if (ids.length)
      findings.push({ rule: "fs_deny_paths", severity: "block", message: ids.length + " change(s) to denied path " + g + ".", effect_ids: ids });
  }
  if (r.fs_max_files_changed !== void 0 && fsx.length > r.fs_max_files_changed)
    findings.push({ rule: "fs_max_files_changed", severity: "block", message: fsx.length + " files changed (limit " + r.fs_max_files_changed + ").", effect_ids: fsx.map((e) => e.id) });
  if (r.warn_unmanaged_writes && input.unmanaged_writes?.length)
    findings.push({ rule: "warn_unmanaged_writes", severity: "warn", message: input.unmanaged_writes.length + " write(s) outside declared roots were not isolated: " + [...new Set(input.unmanaged_writes.map((w) => w.path))].slice(0, 3).join(", "), effect_ids: [] });
  return findings;
}
function blockedIds(findings) {
  return new Set(findings.filter((f) => f.severity === "block").flatMap((f) => f.effect_ids));
}

// ../../node_modules/.pnpm/@noble+ed25519@3.3.0/node_modules/@noble/ed25519/index.js
var freeze = Object.freeze;
var P = 0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffedn;
var N = 0x1000000000000000000000000000000014def9dea2f79cd65812631a5cf5d3edn;
var _d = 0x52036cee2b6ffe738cc740797779e89800700a4d4141d8ab75eb4dca135978a3n;
var Gx = 0x216936d3cd6e53fec0a4e231fdd6dc5c692cc7609525a7b2c9562d608f25d51an;
var Gy = 0x6666666666666666666666666666666666666666666666666666666666666658n;
var _a = P - 1n;
var ed25519_CURVE = freeze({
  p: P,
  n: N,
  h: 8n,
  a: _a,
  d: _d,
  Gx,
  Gy
});
var LEN = 32;
var isBytes2 = (a) => {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && a.BYTES_PER_ELEMENT === 1;
};
var abytes2 = (value, length, title = "") => {
  if (isBytes2(value) && (length === void 0 || value.length === length))
    return value;
  const bytes = isBytes2(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = (title ? `"${title}" ` : "") + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
};
var snapshotBytes = (value, title = "", length) => Uint8Array.from(abytes2(value, length, title));
var padh = (n, pad) => n.toString(16).padStart(pad, "0");
var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => padh(i, 2));
var bytesToHex2 = (bytes) => {
  const batch = [];
  let hex = "";
  for (const byte of abytes2(bytes)) {
    batch.push(hexes[byte]);
    if (batch.length === 4096) {
      hex += batch.join("");
      batch.length = 0;
    }
  }
  return hex + batch.join("");
};
var hexToBytes = (hex) => {
  const e = "hex invalid";
  if (typeof hex !== "string")
    throw new TypeError(e);
  if (hex.length % 2 || !/^[\da-f]*$/i.test(hex))
    throw new RangeError(e);
  const array = new Uint8Array(hex.length / 2);
  for (let ai = 0, hi = 0; ai < array.length; ai++, hi += 2) {
    const n1 = hex.charCodeAt(hi);
    const n2 = hex.charCodeAt(hi + 1);
    array[ai] = ((n1 & 15) + (n1 >> 6) * 9) * 16 + (n2 & 15) + (n2 >> 6) * 9;
  }
  return array;
};
var concatBytes = (...arrays) => {
  let sum = 0;
  for (const a of arrays)
    sum += abytes2(a).length;
  const res = new Uint8Array(sum);
  let pad = 0;
  for (const a of arrays) {
    res.set(a, pad);
    pad += a.length;
  }
  return res;
};
var arange = (n, min, max, msg = "bad number: out of range") => {
  if (typeof n !== "bigint")
    throw new TypeError(msg);
  if (min <= n && n < max)
    return n;
  throw new RangeError(msg);
};
var abool2 = (value, title) => {
  if (typeof value !== "boolean")
    throw new TypeError(`"${title}" expected boolean, got type=${typeof value}`);
  return value;
};
var mod = (a, b = P) => {
  if (typeof a !== "bigint" || typeof b !== "bigint")
    throw new TypeError("mod: expected bigint");
  return (a %= b) >= 0n ? a : b + a;
};
var P_MASK = (1n << 255n) - 1n;
var modP = (num) => {
  if (num < 0n)
    throw new RangeError("negative coordinate");
  let r = (num >> 255n) * 19n + (num & P_MASK);
  r = (r >> 255n) * 19n + (r & P_MASK);
  return r % P;
};
var modN = (a) => mod(a, N);
var invert = (number, modulo) => {
  if (number === 0n)
    throw new Error("invert: expected non-zero number");
  if (modulo <= 1n)
    throw new Error("invert: expected modulus > 1, got " + modulo);
  let a = mod(number, modulo);
  let b = modulo;
  let x = 0n, u = 1n;
  while (a !== 0n) {
    const q = b / a;
    const r = b - a * q;
    const m = x - u * q;
    b = a, a = r, x = u, u = m;
  }
  const gcd = b;
  if (gcd !== 1n)
    throw new Error("invert: does not exist");
  return mod(x, modulo);
};
var _hash = (name) => {
  const fn = hashes[name];
  if (typeof fn !== "function")
    throw new Error("hashes." + name + " not set");
  return fn;
};
var callHash = (...m) => abytes2(_hash("sha512")(concatBytes(...m)), 64, "digest");
var apoint = (p) => {
  if (p instanceof Point)
    return p;
  throw new TypeError("Point expected");
};
var B256 = 2n ** 256n;
var TWO_P = 2n * P;
var Point = class _Point {
  static BASE;
  static ZERO;
  X;
  Y;
  Z;
  T;
  // The constructor checks coordinate bounds and that Z is invertible. Use assertValidity()
  // to check the curve equation and the relation between the extended coordinates.
  constructor(X, Y, Z, T) {
    const max = B256;
    this.X = arange(X, 0n, max);
    this.Y = arange(Y, 0n, max);
    this.Z = arange(Z, 1n, max);
    if (Z === P || Z === TWO_P)
      throw new RangeError("bad point: projective Z is zero modulo p");
    this.T = arange(T, 0n, max);
    freeze(this);
  }
  static CURVE() {
    return ed25519_CURVE;
  }
  static fromAffine(p) {
    return new _Point(p.x, p.y, 1n, modP(p.x * p.y));
  }
  /** RFC8032 5.1.3: Uint8Array to Point. */
  static fromBytes(bytes, zip215 = false) {
    const normed = snapshotBytes(bytes, "point", LEN);
    abool2(zip215, "zip215");
    const lastByte = normed[31];
    normed[31] = lastByte & ~128;
    const y = bytesToNumberLE(normed);
    if (!zip215)
      arange(y, 0n, P);
    const y2 = modP(y * y);
    const u = mod(y2 - 1n);
    const v = modP(_d * y2 + 1n);
    let { isValid, value: x } = uvRatio(u, v);
    if (!isValid)
      throw new Error("bad point: y not sqrt");
    const isLastByteOdd = !!(lastByte & 128);
    if (!zip215 && x === 0n && isLastByteOdd)
      throw new Error("bad point: x==0, isLastByteOdd");
    if (isLastByteOdd !== !!(x & 1n))
      x = mod(-x);
    return new _Point(x, y, 1n, modP(x * y));
  }
  static fromHex(hex, zip215) {
    return _Point.fromBytes(hexToBytes(hex), zip215);
  }
  get x() {
    return this.toAffine().x;
  }
  get y() {
    return this.toAffine().y;
  }
  /** Checks if the point is valid and on-curve. */
  assertValidity() {
    const a = _a;
    const d = _d;
    const p = this;
    if (p.is0())
      throw new Error("bad point: ZERO");
    const { X, Y, Z, T } = p;
    const X2 = modP(X * X);
    const Y2 = modP(Y * Y);
    const Z2 = modP(Z * Z);
    const Z4 = modP(Z2 * Z2);
    const aX2 = modP(X2 * a);
    const left = modP(Z2 * (aX2 + Y2));
    const right = mod(Z4 + modP(d * modP(X2 * Y2)));
    if (left !== right)
      throw new Error("bad point: equation left != right (1)");
    const XY = modP(X * Y);
    const ZT = modP(Z * T);
    if (XY !== ZT)
      throw new Error("bad point: equation left != right (2)");
    return this;
  }
  /** Equality check: compare points P&Q. */
  equals(other) {
    const { X: X1, Y: Y1, Z: Z1 } = this;
    const { X: X2, Y: Y2, Z: Z2 } = apoint(other);
    return modP(X1 * Z2) === modP(X2 * Z1) && modP(Y1 * Z2) === modP(Y2 * Z1);
  }
  is0() {
    return this.equals(I);
  }
  /** Flip point over y coordinate. */
  negate() {
    return new _Point(mod(-this.X), this.Y, this.Z, mod(-this.T));
  }
  /** Point doubling. Complete formula. Cost: `4M + 4S + 1*a + 6add + 1*2`. */
  double() {
    const { X: X1, Y: Y1, Z: Z1 } = this;
    const a = _a;
    const A = modP(X1 * X1);
    const B = modP(Y1 * Y1);
    const C = modP(2n * Z1 * Z1);
    const D = modP(a * A);
    const x1y1 = mod(X1 + Y1);
    const E = mod(modP(x1y1 * x1y1) - A - B);
    const G2 = mod(D + B);
    const F = mod(G2 - C);
    const H = mod(D - B);
    const X3 = modP(E * F);
    const Y3 = modP(G2 * H);
    const T3 = modP(E * H);
    const Z3 = modP(F * G2);
    return new _Point(X3, Y3, Z3, T3);
  }
  /** Point addition. Complete formula. Cost: `9M + 1*a + 1*d + 7add`. */
  add(other) {
    const { X: X1, Y: Y1, Z: Z1, T: T1 } = this;
    const { X: X2, Y: Y2, Z: Z2, T: T2 } = apoint(other);
    const a = _a;
    const d = _d;
    const A = modP(X1 * X2);
    const B = modP(Y1 * Y2);
    const C = modP(modP(T1 * d) * T2);
    const D = modP(Z1 * Z2);
    const E = mod(modP(mod(X1 + Y1) * mod(X2 + Y2)) - A - B);
    const F = mod(D - C);
    const G2 = mod(D + C);
    const H = mod(B - modP(a * A));
    const X3 = modP(E * F);
    const Y3 = modP(G2 * H);
    const T3 = modP(E * H);
    const Z3 = modP(F * G2);
    return new _Point(X3, Y3, Z3, T3);
  }
  subtract(other) {
    return this.add(apoint(other).negate());
  }
  /**
   * Point-by-scalar multiplication. Safe mode requires `1 <= n < CURVE.n`.
   * Unsafe mode additionally permits `n = 0` and returns the identity point for that case.
   * Uses {@link wNAF} for base point.
   * Uses fake point to mitigate side-channel leakage.
   * @param n - scalar by which point is multiplied
   * @param safe - safe mode guards against timing attacks; unsafe mode is faster
   */
  multiply(n, safe = true) {
    abool2(safe, "safe");
    if (!safe && n === 0n)
      return I;
    arange(n, 1n, N);
    if (!safe && this.is0())
      return I;
    if (n === 1n)
      return this;
    if (this.equals(G))
      return wNAF(n).p;
    let p = I;
    let f = G;
    let d = this;
    for (let i = 0; safe ? i < 256 : n > 0n; i++) {
      if (n & 1n)
        p = p.add(d);
      else if (safe)
        f = f.add(d);
      d = d.double();
      n >>= 1n;
    }
    return p;
  }
  multiplyUnsafe(scalar) {
    return this.multiply(scalar, false);
  }
  /** Convert point to 2d xy affine point. (X, Y, Z) ∋ (x=X/Z, y=Y/Z) */
  toAffine() {
    const { X, Y, Z } = this;
    if (this.equals(I))
      return { x: 0n, y: 1n };
    const iz = invert(Z, P);
    if (modP(Z * iz) !== 1n)
      throw new Error("invalid inverse");
    return { x: modP(X * iz), y: modP(Y * iz) };
  }
  toBytes() {
    const { x, y } = this.toAffine();
    const b = numTo32bLE(y);
    b[31] |= x & 1n ? 128 : 0;
    return b;
  }
  toHex() {
    return bytesToHex2(this.toBytes());
  }
  clearCofactor() {
    return this.multiply(8n, false);
  }
  isSmallOrder() {
    return this.clearCofactor().is0();
  }
  isTorsionFree() {
    return this.multiply(N / 2n, false).double().add(this).is0();
  }
};
var G = new Point(Gx, Gy, 1n, mod(Gx * Gy));
var I = new Point(0n, 1n, 1n, 0n);
Point.BASE = G;
Point.ZERO = I;
var numTo32bLE = (num) => hexToBytes(padh(arange(num, 0n, B256), 64)).reverse();
var bytesToNumberLE = (b) => BigInt("0x" + bytesToHex2(Uint8Array.from(abytes2(b)).reverse()));
var pow2 = (x, power) => {
  let r = x;
  while (power-- > 0) {
    r = modP(r * r);
  }
  return r;
};
var pow_2_252_3 = (x) => {
  const x2 = modP(x * x);
  const b2 = modP(x2 * x);
  const b4 = modP(pow2(b2, 2) * b2);
  const b5 = modP(pow2(b4, 1) * x);
  const b10 = modP(pow2(b5, 5) * b5);
  const b20 = modP(pow2(b10, 10) * b10);
  const b40 = modP(pow2(b20, 20) * b20);
  const b80 = modP(pow2(b40, 40) * b40);
  const b160 = modP(pow2(b80, 80) * b80);
  const b240 = modP(pow2(b160, 80) * b80);
  const b250 = modP(pow2(b240, 10) * b10);
  return modP(pow2(b250, 2) * x);
};
var RM1 = 0x2b8324804fc1df0b2b4d00993dfbd7a72f431806ad2fe478c4ee1b274a0ea0b0n;
var uvRatio = (u, v) => {
  const v3 = modP(v * modP(v * v));
  const v7 = modP(modP(v3 * v3) * v);
  const pow = pow_2_252_3(modP(u * v7));
  let x = modP(u * modP(v3 * pow));
  const vx2 = modP(v * modP(x * x));
  const root1 = x;
  const root2 = modP(x * RM1);
  const useRoot1 = vx2 === u;
  const useRoot2 = vx2 === mod(-u);
  const noRoot = vx2 === mod(-u * RM1);
  if (useRoot1)
    x = root1;
  if (useRoot2 || noRoot)
    x = root2;
  if ((mod(x) & 1n) === 1n)
    x = mod(-x);
  return { isValid: useRoot1 || useRoot2, value: x };
};
var modL_LE = (hash) => modN(bytesToNumberLE(hash));
var hashedToExtK = (hashed) => {
  const copy = snapshotBytes(hashed);
  const head = copy.slice(0, 32);
  head[0] &= 248;
  head[31] &= 127;
  head[31] |= 64;
  const prefix = copy.slice(32);
  const scalar = modL_LE(head);
  const point = G.multiply(scalar);
  const pointBytes = point.toBytes();
  return { head, prefix, scalar, point, pointBytes };
};
var getExtendedPublicKey = (secretKey) => hashedToExtK(callHash(abytes2(secretKey, LEN, "secretKey")));
var getPublicKey = (secretKey) => getExtendedPublicKey(secretKey).pointBytes;
var hashFinishSync = ({ input, finish }) => finish(callHash(input));
var _sign = (e, rBytes, msg) => {
  const { pointBytes: A, scalar: s } = e;
  const r = modL_LE(rBytes);
  const R = G.multiply(r).toBytes();
  const hashable = concatBytes(R, A, msg);
  const finish = (hashed) => {
    const S = modN(r + modL_LE(hashed) * s);
    return abytes2(concatBytes(R, numTo32bLE(S)), 64);
  };
  return { input: hashable, finish };
};
var sign = (message, secretKey) => {
  const m = snapshotBytes(message, "message");
  const e = getExtendedPublicKey(secretKey);
  return hashFinishSync(_sign(e, callHash(e.prefix, m), m));
};
var hashes = {
  sha512Async: async (message) => {
    const s = globalThis?.crypto?.subtle;
    if (!s)
      throw new Error("crypto.subtle must be defined, consider polyfill");
    return new Uint8Array(await s.digest("SHA-512", concatBytes(message)));
  },
  sha512: void 0
};
var precompute = () => {
  const points = [];
  let p = G;
  let b;
  for (let w = 0; w < 33; w++) {
    b = p;
    points.push(b);
    for (let i = 1; i < 128; i++) {
      b = b.add(p);
      points.push(b);
    }
    p = b.double();
  }
  return points;
};
var Gpows;
var ctneg = (cnd, p) => {
  const n = p.negate();
  return cnd ? n : p;
};
var wNAF = (n) => {
  const comp = Gpows ??= precompute();
  let p = I;
  let f = G;
  for (let w = 0; w < 33; w++) {
    let wbits = Number(n & 255n);
    n >>= 8n;
    if (wbits > 128) {
      wbits -= 256;
      n += 1n;
    }
    const off = w * 128;
    const offP = off + Math.abs(wbits) - 1;
    const isOddW = w % 2 !== 0;
    const isNeg = wbits < 0;
    if (wbits === 0) {
      f = f.add(ctneg(isOddW, comp[off]));
    } else {
      p = p.add(ctneg(isNeg, comp[offP]));
    }
  }
  if (n !== 0n)
    throw new Error("invalid wnaf");
  return { p, f };
};

// ../core/dist/crypto/ed25519.js
hashes.sha512 = sha512;
function randomBytes(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}
function generateKeyPair() {
  const seed = randomBytes(32);
  return { privateKey: base64urlEncode(seed), publicKey: base64urlEncode(getPublicKey(seed)) };
}
function keyPairFromSeed(seed) {
  if (seed.length !== 32)
    throw new WbError("INVALID_PRIVATE_KEY", "Ed25519 seed must be 32 bytes.");
  return { privateKey: base64urlEncode(seed), publicKey: base64urlEncode(getPublicKey(seed)) };
}
function publicKeyFromPrivate(privateKey) {
  return base64urlEncode(getPublicKey(decodePrivateKey(privateKey)));
}
function decodePrivateKey(privateKey) {
  try {
    return base64urlDecodeStrict(privateKey, 32);
  } catch {
    throw new WbError("INVALID_PRIVATE_KEY", "Private key must be a 32-byte base64url Ed25519 seed.");
  }
}
function signBytes(message, privateKey) {
  return base64urlEncode(sign(message, decodePrivateKey(privateKey)));
}

// ../core/dist/sign.js
function keyIdFor(publicKey) {
  return sha256Hex(base64urlDecodeStrict(publicKey, 32)).slice(0, 16);
}
function signerFor(privateKey) {
  const public_key = publicKeyFromPrivate(privateKey);
  return { alg: "Ed25519", key_id: keyIdFor(public_key), public_key };
}
var DEMO_KEY = keyPairFromSeed(new Uint8Array(Buffer.from(sha256Hex("worldbranch public demo key v1"), "hex")));
function signDocument(doc, privateKey) {
  const unsigned = { ...withoutSignature(doc), signer: signerFor(privateKey) };
  return { ...unsigned, signature: signBytes(canonicalBytes(unsigned), privateKey) };
}

// ../core/dist/sqldiff.js
import { DatabaseSync } from "node:sqlite";
var quoteIdent = (s) => '"' + s.replace(/"/g, '""') + '"';
function toSqlValue(v) {
  if (v === null || v === void 0)
    return null;
  if (typeof v === "number" || typeof v === "string")
    return v;
  if (typeof v === "bigint")
    return Number(v);
  if (v instanceof Uint8Array)
    return { $blob: base64urlEncode(v) };
  return String(v);
}
function tables(db) {
  const out = /* @__PURE__ */ new Map();
  const rows = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  for (const r of rows) {
    const cols = db.prepare("SELECT name, pk FROM pragma_table_info(?) ORDER BY pk").all(r.name);
    const pk = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    out.set(r.name, { name: r.name, sql: r.sql, pk });
  }
  return out;
}
function readRows(db, t) {
  const keyCols = t.pk.length ? t.pk : ["rowid"];
  const select = t.pk.length ? "SELECT * FROM " + quoteIdent(t.name) : "SELECT rowid AS rowid, * FROM " + quoteIdent(t.name);
  const out = /* @__PURE__ */ new Map();
  for (const raw of db.prepare(select).all()) {
    const row = {};
    for (const [k, v] of Object.entries(raw))
      row[k] = toSqlValue(v);
    const key = {};
    for (const k of keyCols)
      key[k] = row[k] ?? null;
    if (!t.pk.length)
      delete row.rowid;
    out.set(canonicalize2(key), { key, row });
  }
  return out;
}
var keyLabel = (key) => Object.entries(key).map(([k, v]) => k + "=" + (v !== null && typeof v === "object" ? "<blob>" : String(v))).join(",");
function diffSqlite(dbLabel, basePath, branchPath) {
  const base = new DatabaseSync(basePath, { readOnly: true });
  const branch = new DatabaseSync(branchPath, { readOnly: true });
  try {
    const bt = tables(base);
    const nt = tables(branch);
    const names = [.../* @__PURE__ */ new Set([...bt.keys(), ...nt.keys()])].sort();
    const effects = [];
    for (const name of names) {
      const a = bt.get(name);
      const b = nt.get(name);
      if (!a || !b || a.sql !== b.sql) {
        effects.push({ id: effectId("sql.schema", dbLabel, name), kind: "sql.schema", adapter: "sqlite", target: dbLabel + "#" + name, db: dbLabel, table: name, summary: !a ? "CREATE TABLE " + name : !b ? "DROP TABLE " + name : "ALTER TABLE " + name, promotable: false, before_sql: a?.sql ?? null, after_sql: b?.sql ?? null });
        if (!a || !b)
          continue;
        if (a.pk.join() !== b.pk.join())
          continue;
      }
      const ra = readRows(base, a);
      const rb = readRows(branch, b);
      const keys = [.../* @__PURE__ */ new Set([...ra.keys(), ...rb.keys()])].sort();
      for (const k of keys) {
        const x = ra.get(k);
        const y = rb.get(k);
        if (x && y) {
          const cols = [.../* @__PURE__ */ new Set([...Object.keys(x.row), ...Object.keys(y.row)])];
          const changed = cols.filter((c) => canonicalize2(x.row[c] ?? null) !== canonicalize2(y.row[c] ?? null)).sort();
          if (!changed.length)
            continue;
          effects.push({ id: effectId("sql.update", dbLabel, name, k), kind: "sql.update", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(x.key) + "]", db: dbLabel, table: name, key: x.key, before: x.row, after: y.row, changed, summary: "UPDATE " + name + " SET " + changed.join(", ") + " WHERE " + keyLabel(x.key), promotable: true });
        } else if (y) {
          effects.push({ id: effectId("sql.insert", dbLabel, name, k), kind: "sql.insert", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(y.key) + "]", db: dbLabel, table: name, key: y.key, before: null, after: y.row, changed: Object.keys(y.row).sort(), summary: "INSERT INTO " + name + " (" + keyLabel(y.key) + ")", promotable: Boolean(b.pk.length) });
        } else if (x) {
          effects.push({ id: effectId("sql.delete", dbLabel, name, k), kind: "sql.delete", adapter: "sqlite", target: dbLabel + "#" + name + "[" + keyLabel(x.key) + "]", db: dbLabel, table: name, key: x.key, before: x.row, after: null, changed: [], summary: "DELETE FROM " + name + " WHERE " + keyLabel(x.key), promotable: true });
        }
      }
    }
    return effects;
  } finally {
    base.close();
    branch.close();
  }
}
function snapshotSqlite(src, dest) {
  const db = new DatabaseSync(src, { readOnly: true });
  try {
    db.prepare("VACUUM INTO ?").run(dest);
  } finally {
    db.close();
  }
}

// ../core/dist/fsdiff.js
import { existsSync as existsSync2, readdirSync, readFileSync as readFileSync2, statSync } from "node:fs";
import { join as join2 } from "node:path";

// ../core/dist/linediff.js
function sideBySide(oldText, newText) {
  const a = oldText.replace(/\r\n/g, "\n").split("\n");
  const b = newText.replace(/\r\n/g, "\n").split("\n");
  const m = a.length;
  const n = b.length;
  const lcs = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i2 = m - 1; i2 >= 0; i2--)
    for (let j2 = n - 1; j2 >= 0; j2--)
      lcs[i2][j2] = a[i2] === b[j2] ? lcs[i2 + 1][j2 + 1] + 1 : Math.max(lcs[i2 + 1][j2], lcs[i2][j2 + 1]);
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j])
      ops.push({ kind: "same", ai: i++, bi: j++ });
    else if (lcs[i + 1][j] >= lcs[i][j + 1])
      ops.push({ kind: "del", ai: i++ });
    else
      ops.push({ kind: "add", bi: j++ });
  }
  while (i < m)
    ops.push({ kind: "del", ai: i++ });
  while (j < n)
    ops.push({ kind: "add", bi: j++ });
  const rows = [];
  for (let k = 0; k < ops.length; ) {
    const op = ops[k];
    if (op.kind === "same") {
      rows.push({ left: { n: op.ai + 1, text: a[op.ai], kind: "same" }, right: { n: op.bi + 1, text: b[op.bi], kind: "same" } });
      k++;
      continue;
    }
    const dels = [];
    const adds = [];
    while (k < ops.length && ops[k].kind !== "same") {
      const o = ops[k];
      if (o.kind === "del")
        dels.push(o.ai);
      else
        adds.push(o.bi);
      k++;
    }
    for (let x = 0; x < Math.max(dels.length, adds.length); x++) {
      const d = dels[x];
      const ad = adds[x];
      rows.push({ left: d === void 0 ? null : { n: d + 1, text: a[d], kind: "del" }, right: ad === void 0 ? null : { n: ad + 1, text: b[ad], kind: "add" } });
    }
  }
  return rows;
}
function lineStats(oldText, newText, oldMissing = false, newMissing = false) {
  const a = oldMissing ? [] : oldText.replace(/\r\n/g, "\n").split("\n");
  const b = newMissing ? [] : newText.replace(/\r\n/g, "\n").split("\n");
  if (oldMissing)
    return { added: b.length, removed: 0 };
  if (newMissing)
    return { added: 0, removed: a.length };
  if (a.length > 3e3 || b.length > 3e3) {
    const sa = new Set(a);
    const sb = new Set(b);
    return { added: b.filter((l) => !sa.has(l)).length, removed: a.filter((l) => !sb.has(l)).length };
  }
  let same = 0;
  for (const r of sideBySide(oldText, newText))
    if (r.left?.kind === "same")
      same++;
  return { added: b.length - same, removed: a.length - same };
}

// ../core/dist/fsdiff.js
var MAX_INLINE_TEXT = 256 * 1024;
function listFiles(dir, prefix = "") {
  if (!existsSync2(dir))
    return [];
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const rel = prefix ? prefix + "/" + ent.name : ent.name;
    if (ent.isDirectory())
      out.push(...listFiles(join2(dir, ent.name), rel));
    else if (ent.isFile())
      out.push(rel);
  }
  return out;
}
function decodeText(buf) {
  if (buf.length > MAX_INLINE_TEXT || buf.includes(0))
    return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}
function diffTree(rootLabel, baseDir, branchDir) {
  const files = [.../* @__PURE__ */ new Set([...listFiles(baseDir), ...listFiles(branchDir)])].sort();
  const effects = [];
  for (const rel of files) {
    const path = rootLabel + "/" + rel;
    const a = existsSync2(join2(baseDir, rel)) ? readFileSync2(join2(baseDir, rel)) : null;
    const b = existsSync2(join2(branchDir, rel)) ? readFileSync2(join2(branchDir, rel)) : null;
    const ha = a ? sha256Hex(a) : null;
    const hb = b ? sha256Hex(b) : null;
    if (ha === hb)
      continue;
    const ta = a ? decodeText(a) : null;
    const tb = b ? decodeText(b) : null;
    const binary = a !== null && ta === null || b !== null && tb === null;
    const stats = binary ? { added: 0, removed: 0 } : lineStats(ta ?? "", tb ?? "", a === null, b === null);
    const kind = a === null ? "fs.add" : b === null ? "fs.delete" : "fs.modify";
    const verb = kind === "fs.add" ? "Create" : kind === "fs.delete" ? "Delete" : "Modify";
    effects.push({
      id: effectId(kind, path),
      kind,
      adapter: "fs",
      target: path,
      path,
      summary: verb + " " + path + (binary ? " (binary)" : " (+" + stats.added + " \u2212" + stats.removed + ")"),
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

// ../core/dist/branch.js
import { spawn } from "node:child_process";
import { constants, copyFileSync, cpSync, existsSync as existsSync3, mkdirSync, readdirSync as readdirSync2, readFileSync as readFileSync3, writeFileSync } from "node:fs";
import { dirname, join as join3, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
var STATE_DIR = ".worldbranch";
function createRunId(now, seed) {
  const stamp = now.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const rnd = seed ? sha256Hex(seed).slice(0, 6) : sha256Hex(now + Math.random()).slice(0, 6);
  return "run_" + stamp + "_" + rnd;
}
var FICLONE = constants.COPYFILE_FICLONE;
function createBranch(projectRoot, config, opts = {}) {
  const root = resolve(projectRoot);
  const now = opts.now ?? (/* @__PURE__ */ new Date()).toISOString();
  const runId = opts.runId ?? createRunId(now);
  if (!/^[A-Za-z0-9_.-]{1,80}$/.test(runId))
    throw new WbError("INVALID_RUN_ID", "Run ids may contain letters, digits, '.', '_' and '-'.");
  const runDir = join3(root, STATE_DIR, "runs", runId);
  if (existsSync3(runDir))
    throw new WbError("RUN_EXISTS", "Run " + runId + " already exists.");
  const baseDir = join3(runDir, "base");
  const worldDir = join3(runDir, "world");
  const map = [];
  for (const rel of config.sqlite) {
    const real = join3(root, rel);
    const base = join3(baseDir, rel);
    const branch = join3(worldDir, rel);
    mkdirSync(dirname(base), { recursive: true });
    mkdirSync(dirname(branch), { recursive: true });
    if (existsSync3(real))
      snapshotSqlite(real, base);
    else
      new DatabaseSync2(base).close();
    copyFileSync(base, branch, FICLONE);
    map.push({ rel, real, branch, type: "file" });
  }
  for (const rel of config.fs) {
    const real = join3(root, rel);
    const base = join3(baseDir, rel);
    const branch = join3(worldDir, rel);
    mkdirSync(base, { recursive: true });
    mkdirSync(branch, { recursive: true });
    if (existsSync3(real)) {
      cpSync(real, base, { recursive: true, mode: FICLONE, verbatimSymlinks: true });
      cpSync(real, branch, { recursive: true, mode: FICLONE, verbatimSymlinks: true });
    }
    map.push({ rel, real, branch, type: "dir" });
  }
  const session = { schema: "worldbranch.session.v1", run_id: runId, label: opts.label ?? "", project: config.project, project_root: root, run_dir: runDir, base_dir: baseDir, world_dir: worldDir, log_path: join3(runDir, "effects.ndjson"), created_at: now, command: opts.command ?? [], sqlite: config.sqlite, fs: config.fs, map, http: config.http };
  writeFileSync(join3(runDir, "session.json"), JSON.stringify(session, null, 2) + "\n");
  writeFileSync(session.log_path, "");
  return session;
}
function preloadPath() {
  const explicit = process.env.WORLDBRANCH_PRELOAD;
  if (explicit && existsSync3(explicit))
    return explicit;
  const sibling = fileURLToPath(new URL("./preload.js", import.meta.url));
  if (existsSync3(sibling))
    return sibling;
  const built = fileURLToPath(new URL("../dist/preload.js", import.meta.url));
  if (existsSync3(built))
    return built;
  throw new WbError("PRELOAD_MISSING", "Effect interceptor not found; build @worldbranch/core first.");
}
function runInBranch(session, argv, opts = {}) {
  if (!argv.length)
    throw new WbError("NO_COMMAND", "Nothing to run. Usage: worldbranch run -- <command>");
  const importFlag = "--import=" + pathToFileURL(preloadPath()).href;
  const env = { ...process.env, ...opts.env, WORLDBRANCH_SESSION: session.run_dir, NODE_OPTIONS: [process.env.NODE_OPTIONS ?? "", importFlag].join(" ").trim() };
  return new Promise((res, rej) => {
    const child = spawn(argv[0], argv.slice(1), { cwd: session.project_root, env, stdio: opts.onOutput || opts.quiet ? ["ignore", "pipe", "pipe"] : "inherit" });
    if (opts.onOutput || opts.quiet) {
      child.stdout?.on("data", (d) => opts.onOutput?.(d.toString()));
      child.stderr?.on("data", (d) => opts.onOutput?.(d.toString()));
    }
    child.on("error", rej);
    child.on("exit", (code) => res(code));
  });
}
function readLog(path) {
  if (!existsSync3(path))
    return [];
  return readFileSync3(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
function collectDiff(session, opts) {
  const effects = [];
  for (const rel of session.sqlite)
    effects.push(...diffSqlite(rel, join3(session.base_dir, rel), join3(session.world_dir, rel)));
  for (const rel of session.fs)
    effects.push(...diffTree(rel, join3(session.base_dir, rel), join3(session.world_dir, rel)));
  const statements = [];
  const passthrough = [];
  const denied = [];
  const unmanaged = [];
  readLog(session.log_path).forEach((l, i) => {
    const seq = i + 1;
    if (l.t === "sql")
      statements.push({ seq, db: String(l.db), sql: String(l.sql) });
    else if (l.t === "pass")
      passthrough.push({ seq, method: String(l.method), url: String(l.url), status: Number(l.status) });
    else if (l.t === "deny")
      denied.push({ seq, method: String(l.method), url: String(l.url), reason: String(l.reason) });
    else if (l.t === "unmanaged")
      unmanaged.push({ seq, op: String(l.op), path: String(l.path) });
    else if (l.t === "http") {
      const e = l;
      const u = new URL(e.url);
      effects.push({ id: effectId("http", e.method, e.url, String(seq), e.body_sha256 ?? ""), kind: "http.request", adapter: "http", seq, target: e.method + " " + u.host + u.pathname, summary: e.method + " " + u.host + u.pathname + " \u2192 simulated " + e.simulated_response.status + " (" + e.simulated_response.adapter + ")", promotable: true, method: e.method, url: e.url, host: e.host, headers: e.headers, body: e.body, body_sha256: e.body_sha256, simulated_response: e.simulated_response });
    }
  });
  const findings = evaluatePolicy(opts.policy, { effects, statements, unmanaged_writes: unmanaged });
  const blocked = blockedIds(findings);
  const count = (a) => effects.filter((e) => e.adapter === a).length;
  const diff = {
    schema: "worldbranch.diff.v1",
    run_id: session.run_id,
    created_at: opts.now ?? (/* @__PURE__ */ new Date()).toISOString(),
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
function writeDiff(session, diff) {
  const p = join3(session.run_dir, "diff.json");
  writeFileSync(p, JSON.stringify(diff, null, 2) + "\n");
  return p;
}

// src/run.ts
function readInputs(env = process.env) {
  const get = (n) => (env["INPUT_" + n.toUpperCase()] ?? "").trim();
  return { command: get("command"), workingDirectory: get("working-directory") || ".", label: get("label"), signingKey: get("signing-key"), failOnBlocked: (get("fail-on-blocked") || "true") !== "false" };
}
function splitCommand(cmd) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while (m = re.exec(cmd)) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}
var esc = (s) => s.replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function renderSummary(diff) {
  const blocked = blockedIds(diff.policy.findings);
  const s = diff.summary;
  const out = [];
  out.push("## WorldBranch Effect Diff");
  out.push("");
  out.push("**" + s.total + " side effects captured** (" + s.sqlite + " SQL rows, " + s.fs + " files, " + s.http + " HTTP requests) \xB7 **" + s.promotable + " promotable** \xB7 **" + s.blocked + " blocked by policy** \xB7 nothing was applied to production.");
  out.push("");
  out.push("Run `" + diff.run_id + "` \xB7 command `" + esc(diff.command.join(" ")) + "` \xB7 exit " + diff.exit_code + (diff.simulated ? " \xB7 simulated demo" : ""));
  out.push("");
  if (diff.policy.findings.length) {
    out.push("### Policy " + esc(diff.policy.name));
    out.push("");
    out.push("| Severity | Rule | Finding |");
    out.push("| --- | --- | --- |");
    for (const f of diff.policy.findings) out.push("| " + (f.severity === "block" ? "\u{1F6D1} block" : "\u26A0\uFE0F warn") + " | " + f.rule + " | " + esc(f.message) + " |");
    out.push("");
  }
  out.push("### Effects");
  out.push("");
  out.push("| | Effect | Id |");
  out.push("| --- | --- | --- |");
  const rows = diff.effects.slice(0, 60);
  for (const e of rows) out.push("| " + (blocked.has(e.id) ? "\u{1F6D1}" : "\u2705") + " | " + esc(e.summary) + " | `" + e.id + "` |");
  if (diff.effects.length > rows.length) out.push("| | \u2026 " + (diff.effects.length - rows.length) + " more in the diff artifact | |");
  out.push("");
  out.push("<sub>Signed Ed25519 \xB7 key " + diff.signer.key_id + " \xB7 verify with `npx worldbranch verify diff.json`</sub>");
  return out.join("\n") + "\n";
}
async function run(env = process.env) {
  const inputs = readInputs(env);
  if (!inputs.command) throw new Error("Input 'command' is required.");
  const root = resolve2(inputs.workingDirectory);
  const config = loadConfig(root);
  const key = inputs.signingKey || generateKeyPair().privateKey;
  const argv = splitCommand(inputs.command);
  const session = createBranch(root, config, { label: inputs.label, command: argv });
  const code = await runInBranch(session, argv);
  const diff = collectDiff(session, { policy: loadPolicy(root, config), privateKey: key, exitCode: code });
  const path = writeDiff(session, diff);
  const summary = renderSummary(diff);
  writeFileSync2(join4(session.run_dir, "summary.md"), summary);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, ["run-id=" + diff.run_id, "effects=" + diff.summary.total, "blocked=" + diff.summary.blocked, "promotable=" + diff.summary.promotable, "diff-path=" + path, "run-dir=" + session.run_dir].join("\n") + "\n");
  return { diff, path, failed: inputs.failOnBlocked && diff.summary.blocked > 0 };
}

// src/main.ts
run().then(({ diff, failed }) => {
  console.log("WorldBranch: " + diff.summary.total + " effects captured, " + diff.summary.blocked + " blocked by policy.");
  if (failed) {
    console.log("::error title=WorldBranch::" + diff.summary.blocked + " side effect(s) were blocked by policy " + diff.policy.name + ".");
    process.exitCode = 1;
  }
}, (e) => {
  console.log("::error title=WorldBranch::" + (e instanceof Error ? e.message : String(e)));
  process.exitCode = 1;
});
