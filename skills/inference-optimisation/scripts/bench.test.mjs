// bench.test.mjs — unit + CLI smoke tests for bench_gguf.mjs / bench_live.mjs / bench.mjs.
// Pure Node ESM (node:test, node:assert/strict). Never spawns llama-server or llama-bench.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGgufHeader, estimateKvGiB } from "./bench_gguf.mjs";
import { detectSpill, buildServerArgs } from "./bench_live.mjs";
import { calcInterleaved } from "./bench.mjs"; // main() guard keeps this import side-effect free

// --- synthetic GGUF v3 writers (little-endian, matches bench_gguf.mjs Sr reader) ---
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const s = (str) => { const b = Buffer.from(str, "utf8"); return Buffer.concat([u64(b.length), b]); };
const kvU32 = (key, v) => Buffer.concat([s(key), u32(4), u32(v)]); // KV type 4 = u32
const kvStr = (key, v) => Buffer.concat([s(key), u32(8), s(v)]); // KV type 8 = STRING
const kvArrU32 = (key, arr) => Buffer.concat([s(key), u32(9), u32(4), u64(arr.length), ...arr.map(u32)]);
const tensorInfo = (name, dims) => Buffer.concat([s(name), u32(dims.length), ...dims.map(u64), u32(0), u64(0)]);
const ggufFile = (kv, tensors = []) =>
  Buffer.concat([Buffer.from("GGUF"), u32(3), u64(tensors.length), u64(kv.length), ...kv, ...tensors]);
const denseBytes = ggufFile([
  kvStr("general.architecture", "llama"),
  kvU32("general.file_type", 15), // -> Q4_K_M
  kvU32("llama.block_count", 32),
  kvU32("llama.attention.head_count", 8),
  kvU32("llama.attention.head_count_kv", 8),
  kvU32("llama.attention.key_length", 128),
]);
const moeBytes = ggufFile([
  kvStr("general.architecture", "qwen4exp"),
  kvU32("general.file_type", 18), // -> Q6_K
  kvU32("qwen4exp.block_count", 41),
  kvArrU32("qwen4exp.attention.head_count_kv", [2, 2, 2, 2]), // per-layer array -> avg 2
  kvU32("qwen4exp.attention.key_length", 128),
  kvU32("qwen4exp.expert_count", 256),
  kvU32("qwen4exp.expert_used_count", 8),
], [tensorInfo("mtp.0.weight", [128, 128])]); // tensor name drives hasMtp

test("readGgufHeader + estimateKvGiB on a dense GGUF v3 model", () => {
  const p = path.join(os.tmpdir(), `bench-test-dense-${process.pid}.gguf`);
  try {
    fs.writeFileSync(p, denseBytes);
    const g = readGgufHeader(p);
    assert.equal(g.arch, "llama"); assert.equal(g.fileType, "Q4_K_M");
    assert.equal(g.blockCount, 32); assert.equal(g.headCountKv, 8);
    assert.equal(g.keyLength, 128); assert.equal(g.hasMtp, false);
    const kv = estimateKvGiB(g, 8192);
    assert.ok(kv && typeof kv === "object", "estimateKvGiB should return {f16,q8_0,q4_0}");
    // base = 2*32*8*((128+128)/2)*8192 GiB = 0.5 -> f16 = 1.0; q8_0 > q4_0 > 0
    assert.equal(kv.f16, 1.0); assert.ok(kv.q8_0 > kv.q4_0 && kv.q4_0 > 0);
  } finally { fs.rmSync(p, { force: true }); }
});

test("readGgufHeader on a MoE + MTP GGUF v3 model (per-layer KV array)", () => {
  const p = path.join(os.tmpdir(), `bench-test-moe-${process.pid}.gguf`);
  try {
    fs.writeFileSync(p, moeBytes);
    const g = readGgufHeader(p);
    assert.equal(g.arch, "qwen4exp"); assert.equal(g.fileType, "Q6_K");
    assert.equal(g.blockCount, 41);
    assert.equal(g.headCountKv, 2, "per-layer head_count_kv array should average to 2");
    assert.equal(g.expertCount, 256); assert.equal(g.expertUsedCount, 8);
    assert.equal(g.hasMtp, true, "tensor named mtp.0.weight must set hasMtp");
    const kv = estimateKvGiB(g, 8192);
    assert.ok(kv && Number.isFinite(kv.f16));
  } finally { fs.rmSync(p, { force: true }); }
});

test("calcInterleaved: normal deltas, no thermal drift", () => {
  const r = calcInterleaved({ pp: 100, tg: 50 }, { pp: 110, tg: 60 }, { pp: 102, tg: 52 });
  assert.equal(r.baseAvgPp, 101); assert.equal(r.baseAvgTg, 51);
  assert.equal(r.ppDeltaPct, 8.9); // (110-101)/101*100
  assert.equal(r.tgDeltaPct, 17.6); // (60-51)/51*100
  assert.equal(r.driftPct, 3.9); // |52-50|/51*100
  assert.equal(r.thermalDrift, false);
});

test("calcInterleaved: >4% base divergence flags thermalDrift", () => {
  const r = calcInterleaved({ pp: 100, tg: 100 }, { pp: 100, tg: 100 }, { pp: 100, tg: 120 });
  assert.equal(r.driftPct, 18.2); // 20/110*100
  assert.equal(r.thermalDrift, true);
});

test("detectSpill: clean run", () => {
  const r = detectSpill({ freeMiB: 4096, livePp: 600, benchPp512: 600 });
  assert.equal(r.spill, false); assert.deepEqual(r.reasons, []);
});

test("detectSpill: low free VRAM", () => {
  const r = detectSpill({ freeMiB: 256, livePp: 600, benchPp512: 600 });
  assert.equal(r.spill, true);
  assert.ok(r.reasons.some((x) => /low free VRAM/.test(x)));
});

test("detectSpill: prefill collapse", () => {
  const r = detectSpill({ freeMiB: 4096, livePp: 180, benchPp512: 600 });
  assert.equal(r.spill, true);
  assert.ok(r.reasons.some((x) => /prefill collapsed/.test(x)));
});

test("buildServerArgs: layer split, lora, -np value, fa from winner, spec draft", () => {
  const args = buildServerArgs({
    port: 8123, modelPath: "C:/models/test.gguf",
    preset: {
      gpuLayers: 32, ctx: 4096, gpus: "0,1", tensorSplit: "1,1",
      loras: [{ enabled: true, path: "C:/loras/a.gguf" }, { enabled: false, path: "C:/loras/b.gguf" }],
      extraArgs: ["-np", "1", "-b", "2048", "--no-reasoning-preserve"],
    },
    winner: { fa: 0, b: 512, ub: 256, kv: null },
    specDraftNMax: 2,
  });
  const has = (flag, value) => args.indexOf(flag) >= 0 && args[args.indexOf(flag) + 1] === value;
  assert.ok(has("--split-mode", "layer"), "multi-GPU must use --split-mode layer");
  assert.ok(has("--tensor-split", "1,1"));
  assert.ok(args.includes("--lora") && args.includes("C:/loras/a.gguf"));
  assert.ok(!args.includes("--lora-scaled"), "never --lora-scaled");
  assert.ok(!args.includes("C:/loras/b.gguf"), "disabled lora must be skipped");
  assert.ok(has("-np", "1"), "-np must keep its value");
  assert.ok(has("-fa", "off"), "-fa follows winner.fa");
  assert.ok(args.indexOf("2048") < 0, "reserved -b from extraArgs must not leak");
  assert.ok(has("--spec-type", "draft-mtp") && has("--spec-draft-n-max", "2"));
});

test("CLI smoke: bench.mjs --dry-run prints planned matrix and exits 0", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const out = execFileSync(process.execPath, [path.join(here, "bench.mjs"), "--dry-run"],
    { encoding: "utf8", timeout: 30000 });
  assert.ok(out.includes("Planned llama-bench Matrix"), "dry-run should print the planned matrix");
});

test("CLI smoke: bench.mjs --show-ledger renders a clean Markdown table", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const ledger = path.join(os.tmpdir(), `bench-test-ledger-${process.pid}.jsonl`);
  try {
    fs.writeFileSync(ledger, JSON.stringify({
      timestamp: "2026-12-11T08:00:00.000Z", preset: "qwen4", model: "test.gguf",
      flags: "fa=1 kv=q8_0 -b 512 -ub 256 mtp=2", pp: 610.2, tg: 58.4,
      vramUsedMiB: 12345, spillWarning: false,
    }) + "\n");
    const out = execFileSync(process.execPath,
      [path.join(here, "bench.mjs"), "--show-ledger", ledger],
      { encoding: "utf8", timeout: 30000 });
    assert.ok(out.includes("| Date | Preset | Model | Flags | pp | tg | VRAM | Spill |"));
    assert.ok(out.includes("fa=1 kv=q8_0 -b 512 -ub 256 mtp=2"));
    assert.ok(!out.includes("[object Object]"), "flags must render as a readable string");
  } finally { fs.rmSync(ledger, { force: true }); }
});