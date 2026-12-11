// bench_gguf.mjs -- streaming GGUF header reader for inference-optimisation benches.
// Never readFileSync: all access goes through fs.readSync (pread) so multi-GB models are safe.
import { openSync, readSync, closeSync } from 'node:fs';

// Official llama_ftype mapping for general.file_type; anything else falls back to `type_<N>`.
const TYPE_LABELS = {
  0: 'F32', 1: 'F16', 2: 'Q4_0', 3: 'Q4_1', 7: 'Q8_0', 8: 'Q5_0', 9: 'Q5_1', 10: 'Q2_K',
  11: 'Q3_K_S', 12: 'Q3_K_M', 13: 'Q3_K_L', 14: 'Q4_K_S', 15: 'Q4_K_M', 16: 'Q5_K_S',
  17: 'Q5_K_M', 18: 'Q6_K', 19: 'IQ2_XXS', 20: 'IQ2_XS', 21: 'Q2_K_S', 22: 'IQ3_XS',
  23: 'IQ3_XXS', 24: 'IQ1_S', 25: 'IQ4_NL', 26: 'IQ3_S', 27: 'IQ3_M', 28: 'IQ2_S',
  29: 'IQ2_M', 30: 'IQ4_XS', 31: 'IQ1_M', 32: 'BF16', 36: 'TQ1_0', 37: 'TQ2_0',
};
// Official GGUF v2/v3 KV value types: 0..7 + 10..12 fixed-size scalars, 8 = STRING, 9 = ARRAY.
const KV_SIZE = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const KV_STRING = 8, KV_ARRAY = 9;

// Minimal pread-based reader: advances by seeking (skipping) when bytes are not needed.
class Sr {
  constructor(fd) { this.fd = fd; this.pos = 0; }
  at(n) {
    const b = Buffer.allocUnsafe(n);
    let off = 0;
    while (off < n) {
      const k = readSync(this.fd, b, off, n - off, this.pos + off);
      if (k <= 0) break;
      off += k;
    }
    if (off < n) throw new Error(`unexpected EOF at offset ${this.pos} (wanted ${n} bytes, got ${off})`);
    this.pos += n;
    return b;
  }
  u8() { return this.at(1)[0]; }      i8() { return this.at(1).readInt8(0); }
  u16() { return this.at(2).readUInt16LE(0); }   i16() { return this.at(2).readInt16LE(0); }
  u32() { return this.at(4).readUInt32LE(0); }   i32() { return this.at(4).readInt32LE(0); }
  u64() { return Number(this.at(8).readBigUInt64LE(0)); }   i64() { return Number(this.at(8).readBigInt64LE(0)); }
  f32() { return this.at(4).readFloatLE(0); }
  f64() { return this.at(8).readDoubleLE(0); }
  str(n) { return this.at(n).toString('utf8'); }
  skip(n) { this.pos += n; } // seek forward without reading
}

// Skip one KV value of type t; nested arrays are handled recursively.
function skipValue(r, t) {
  if (t === KV_STRING) { r.skip(r.u64()); return; } // skip the string's bytes without loading them
  if (t === KV_ARRAY) { skipArray(r); return; }
  if (KV_SIZE[t] === undefined) {
    throw new Error(`cannot skip GGUF value of type ${t}`);
  }
  r.skip(KV_SIZE[t]);
}

function skipArray(r) {
  const elemType = r.u32();
  const n = r.u64();
  for (let i = 0; i < n; i++) skipValue(r, elemType);
}

function readKvValue(r, t, key) {
  switch (t) {
    case 0: return r.u8();
    case 1: return r.i8();
    case 2: return r.u16();
    case 3: return r.i16();
    case 4: return r.u32();
    case 5: return r.i32();
    case 6: return r.f32();
    case 7: return r.u8() !== 0;
    case KV_STRING: return r.str(r.u64());
    case KV_ARRAY: {
      const elemType = r.u32();
      const n = r.u64();
      // Per-layer head_count_kv arrays: average the positive elements instead of skipping.
      if (key && key.endsWith('.attention.head_count_kv') && n <= 256 && KV_SIZE[elemType] !== undefined) {
        let sum = 0, count = 0;
        for (let i = 0; i < n; i++) {
          const v = readKvValue(r, elemType, key);
          if (typeof v === 'number' && v > 0) { sum += v; count++; }
        }
        return count ? sum / count : undefined;
      }
      for (let i = 0; i < n; i++) skipValue(r, elemType);
      return undefined; // arrays are not retained
    }
    case 10: return r.u64();
    case 11: return r.i64();
    case 12: return r.f64();
    default: throw new Error(`unknown GGUF KV value type ${t} at offset ${r.pos - 4}`);
  }
}

// Parse the GGUF header of a model file (magic, version, counts, KV metadata, tensor-info table).
export function readGgufHeader(filePath) {
  const fd = openSync(filePath, 'r');
  try {
    const r = new Sr(fd);
    if (r.str(4) !== 'GGUF') throw new Error(`${filePath}: not a GGUF file (bad magic)`);
    const version = r.u32();
    if (version !== 2 && version !== 3) throw new Error(`${filePath}: unsupported GGUF version ${version}`);
    const tensorCount = r.u64();
    const kvCount = r.u64();

    const meta = {};
    for (let i = 0; i < kvCount; i++) {
      const key = r.str(r.u64());
      const v = readKvValue(r, r.u32(), key);
      if (v !== undefined) meta[key] = v;
    }

    // hasMtp: KV keys mentioning nextn/mtp, or any tensor name containing `mtp.` or `nextn`.
    let hasMtp = Object.keys(meta).some((k) => /nextn|mtp/i.test(k));
    for (let i = 0; !hasMtp && i < tensorCount; i++) {
      const name = r.str(r.u64());
      const nDims = r.u32();
      for (let d = 0; d < nDims; d++) r.u64(); // dims
      r.u32(); r.u64(); // tensor type, data offset
      if (/mtp\.|nextn/i.test(name)) { hasMtp = true; }
    }
    // (tensor data itself is never touched; only the info table is scanned.)

    const arch = meta['general.architecture'];
    const fileTypeNum = meta['general.file_type'];
    const a = (s) => meta[`${arch}.${s}`];
    const headCount = a('attention.head_count');
    const embLen = a('embedding_length');
    const keyLength = a('attention.key_length') ??
      (embLen !== undefined && headCount ? embLen / headCount : undefined);
    const valueLength = a('attention.value_length') ?? keyLength;

    return {
      filePath, version, tensorCount, kvCount,
      arch,
      fileType: fileTypeNum === undefined ? undefined
        : (TYPE_LABELS[fileTypeNum] || `type_${fileTypeNum}`),
      blockCount: a('block_count'),
      headCount,
      headCountKv: a('attention.head_count_kv') ?? headCount,
      keyLength,
      valueLength,
      contextLength: a('context_length'),
      expertCount: a('expert_count') || 0,
      expertUsedCount: a('expert_used_count') || 0,
      hasMtp,
    };
  } finally {
    closeSync(fd);
  }
}

// KV-cache size in GiB for `ctx` tokens at f16 / q8_0 / q4_0; null if fields are missing.
export function estimateKvGiB(gguf, ctx) {
  const { blockCount, headCountKv, keyLength, valueLength } = gguf || {};
  if (!ctx || ctx <= 0) return null;
  if (![blockCount, headCountKv, keyLength, valueLength].every((v) => Number.isFinite(v) && v > 0)) return null;
  const GiB = 1024 ** 3;
  const base = 2 * blockCount * headCountKv * ((keyLength + valueLength) / 2) * ctx / GiB;
  const r2 = (x) => Math.round(x * 100) / 100;
  return { f16: r2(base * 2), q8_0: r2(base * 1.0625), q4_0: r2(base * 0.5625) };
}