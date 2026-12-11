// workshop_catalog.mjs — the setup wizard's short list of open-weight coding models (Day 3A, Nov 20, 2026), matched to
// the PC it runs on. Part of the Workshop Lead.
//
// Every entry was checked by hand on Nov 20, 2026:
//   hf       the exact .gguf file on Hugging Face (repo, file name, approximate size). These URLs are the ONLY ones the
//            wizard may download (POST /api/wizard/download refuses everything else).
//   ollama   the tag in the Ollama library (ollama.com/library/<tag>); the only tags the wizard may pull
//   lmstudio the model's id in LM Studio (lmstudio.ai/models/<id>), or the Hugging Face repo to search for in LM Studio
// The model files come from ggml-org (the llama.cpp project's own conversions), from Qwen itself, or (Qwen4, split into
// shards) from Unsloth.
//
// What fits is worked out here, not in the page: weights + the context's memory (KV cache at q8_0) + a little room for the
// program, against the cards' total memory (or, with no NVIDIA card, against the computer's memory). The sizes and the
// per-token memory are close estimates, so the wizard keeps a margin and says "Tight fit" near the edge.
import { paramsFromSize } from "./workshop_gguf_params.mjs";                      // a hand-picked .gguf's size guess (recommendCustom)

const GB = 1e9, MB = 1048576;
const HF = (repo, file, gb) => ({ repo, file, url: `https://huggingface.co/${repo}/resolve/main/${file}`, sizeGB: gb, bytes: Math.round(gb * GB) });
// a quant split into shards (<stem>-00001-of-0000N.gguf …) in a folder of the repo (Step 3A, Dec 5, 2026): every shard's exact
// URL and byte size (checked against Hugging Face's listing). The wizard downloads them all into <download folder>\<stem>\;
// file / url name shard 1, the one llama.cpp is pointed at (it finds the others beside it).
function HF_SPLIT(repo, dir, stem, sizes) {
  const n = sizes.length, pad = (x) => String(x).padStart(5, "0");
  const parts = sizes.map((bytes, i) => { const file = `${stem}-${pad(i + 1)}-of-${pad(n)}.gguf`; return Object.freeze({ file, path: `${dir}/${file}`, url: `https://huggingface.co/${repo}/resolve/main/${dir}/${file}`, bytes }); });
  const bytes = sizes.reduce((s, b) => s + b, 0);
  return { repo, file: parts[0].file, path: parts[0].path, url: parts[0].url, folder: stem, parts: Object.freeze(parts), sizeGB: Math.round(bytes / 1e7) / 100, bytes };
}

// tiers, smallest first (the wizard shows them as groups)
const TIERS = Object.freeze([
  { id: "small", nameKey: "cat.tierSmall" },       // up to 8 GB of graphics memory, or no graphics card
  { id: "mid", nameKey: "cat.tierMid" },           // 12-16 GB
  { id: "big", nameKey: "cat.tier24" },            // 24 GB
  { id: "multi", nameKey: "cat.tierMulti" },       // 48 GB and more, usually two cards
]);

// kvMB: memory per 1,024 tokens of context with an 8-bit KV cache (approximate); maxCtx: the model's own window
// rank: higher is the stronger coder; the "Recommended for your PC" badge goes to the strongest one that fits easily
const MODELS = Object.freeze([
  { id: "qwen3.5-4b", tier: "small", rank: 1, label: "Qwen3.5 4B", cpuOk: true,
    noteKey: "cat.n.qwen35_4b", hf: HF("ggml-org/Qwen3.5-4B-GGUF", "Qwen3.5-4B-Q4_K_M.gguf", 3.0),
    ollama: "qwen3.5:4b", lmstudio: "qwen/qwen3.5-4b", kvMB: 16, maxCtx: 262144, thinking: false, family: "qwen35" },
  { id: "qwen2.5-coder-7b", tier: "small", rank: 2, label: "Qwen2.5 Coder 7B", cpuOk: true,
    noteKey: "cat.n.qwen25c_7b", hf: HF("Qwen/Qwen2.5-Coder-7B-Instruct-GGUF", "qwen2.5-coder-7b-instruct-q4_k_m.gguf", 4.7),
    ollama: "qwen2.5-coder:7b", lmstudio: "Qwen/Qwen2.5-Coder-7B-Instruct-GGUF", kvMB: 30, maxCtx: 32768, thinking: null, family: "qwen25" },
  { id: "qwen2.5-coder-14b", tier: "mid", rank: 3, label: "Qwen2.5 Coder 14B", cpuOk: false,
    noteKey: "cat.n.qwen25c_14b", hf: HF("Qwen/Qwen2.5-Coder-14B-Instruct-GGUF", "qwen2.5-coder-14b-instruct-q4_k_m.gguf", 9.0),
    ollama: "qwen2.5-coder:14b", lmstudio: "Qwen/Qwen2.5-Coder-14B-Instruct-GGUF", kvMB: 104, maxCtx: 32768, thinking: null, family: "qwen25" },
  { id: "qwen3-coder-30b", tier: "big", rank: 4, label: "Qwen3 Coder 30B-A3B", cpuOk: false,
    noteKey: "cat.n.qwen3c_30b", hf: HF("ggml-org/Qwen3-Coder-30B-A3B-Instruct-GGUF", "Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf", 18.0),
    ollama: "qwen3-coder:30b", lmstudio: "qwen/qwen3-coder-30b", kvMB: 52, maxCtx: 262144, thinking: null, family: "qwen3coder" },
  { id: "qwen3.8-27b", tier: "big", rank: 5, label: "Qwen3.8 27B", cpuOk: false,
    noteKey: "cat.n.qwen38_27b", hf: HF("ggml-org/Qwen3.8-27B-GGUF", "Qwen3.8-27B-Q4_K_M.gguf", 19.4),
    ollama: "qwen3.8:27b", lmstudio: "qwen/qwen3.8-27b", kvMB: 35, maxCtx: 262144, thinking: false, family: "qwen3" },
  { id: "qwen3-coder-30b-q8", tier: "multi", rank: 6, label: "Qwen3 Coder 30B-A3B · 8-bit", cpuOk: false,
    noteKey: "cat.n.qwen3c_30b_q8", hf: HF("ggml-org/Qwen3-Coder-30B-A3B-Instruct-GGUF", "Qwen3-Coder-30B-A3B-Instruct-Q8_0.gguf", 32.5),
    ollama: "qwen3-coder:30b-a3b-q8_0", lmstudio: "qwen/qwen3-coder-30b", kvMB: 52, maxCtx: 262144, thinking: null, family: "qwen3coder" },
  { id: "qwen3.8-27b-q8", tier: "multi", rank: 7, label: "Qwen3.8 27B · 8-bit", cpuOk: false,
    noteKey: "cat.n.qwen38_27b_q8", hf: HF("ggml-org/Qwen3.8-27B-GGUF", "Qwen3.8-27B-Q8_0.gguf", 28.6),
    ollama: "qwen3.8:27b-q8_0", lmstudio: "qwen/qwen3.8-27b", kvMB: 35, maxCtx: 262144, thinking: false, family: "qwen3" },
  { id: "gemma-4-e4b", tier: "small", rank: 1.5, label: "Gemma 4 E4B", cpuOk: true,
    noteKey: "cat.n.gemma4_e4b", hf: HF("ggml-org/gemma-4-E4B-it-GGUF", "gemma-4-E4B-it-Q4_0.gguf", 4.6),
    ollama: "gemma4:e4b", lmstudio: "google/gemma-4-e4b", kvMB: 20, maxCtx: 131072, thinking: null, family: "gemma4" },
  { id: "gemma-4-12b", tier: "mid", rank: 2.5, label: "Gemma 4 12B", cpuOk: false,
    noteKey: "cat.n.gemma4_12b", hf: HF("ggml-org/gemma-4-12B-it-GGUF", "gemma-4-12B-it-Q4_0.gguf", 7.2),
    ollama: "gemma4:12b", lmstudio: "google/gemma-4-12b", kvMB: 48, maxCtx: 262144, thinking: null, family: "gemma4" },
  { id: "gemma-4-26b", tier: "big", rank: 4.2, label: "Gemma 4 26B-A4B", cpuOk: false,
    noteKey: "cat.n.gemma4_26b", hf: HF("ggml-org/gemma-4-26B-A4B-it-GGUF", "gemma-4-26B-A4B-it-Q4_0.gguf", 14.6),
    ollama: "gemma4:26b", lmstudio: "google/gemma-4-26b-a4b", kvMB: 40, maxCtx: 262144, thinking: null, family: "gemma4" },
  { id: "inkling-2-mini", tier: "big", rank: 4.5, label: "Inkling 2 Mini", cpuOk: false, noSplit: true,
    noteKey: "cat.n.inkling2_mini", hf: HF("ggml-org/Inkling-2-Mini-GGUF", "Inkling-2-Mini-IQ4_NL.gguf", 17.6),
    ollama: "inkling-2-mini:26b-a5b", lmstudio: "ggml-org/Inkling-2-Mini-GGUF", kvMB: 96, maxCtx: 262144, thinking: null, family: "inkling", extraArgs: ["-ub", "128"] },
  { id: "devstral-small-2-q8", tier: "multi", rank: 6.5, label: "Devstral Small 2 · 8-bit", cpuOk: false,
    noteKey: "cat.n.devstral2_q8", hf: HF("ggml-org/Devstral-Small-2-24B-Instruct-2512-GGUF", "Devstral-Small-2-24B-Instruct-2512-Q8_0.gguf", 25.1),
    ollama: "devstral-small-2:24b-instruct-2512-q8_0", lmstudio: "mistralai/devstral-small-2-2512", kvMB: 84, maxCtx: 262144, thinking: null, family: "devstral" },
  // Qwen4 35B-A3B (Step 3A, Dec 5, 2026): Unsloth's dynamic quants, two shards each. Shard 2 is only the per-layer token
  // embeddings (per_layer_token_embd), which "-ot per_layer_token_embd=CPU" keeps in system memory, so gpuGB (shard 1's
  // tensors, read from the GGUF headers) is what the cards hold and cpuGB what the computer's memory must hold. 11 of the 41
  // layers keep a KV cache (the rest are recurrent); kvMB also counts the attention indexer's keys. Thinking stays on (null).
  // The tuning (-np 1, mmap, MTP drafting, batch sizes) is the one measured on a dual RTX 3090 Ti PC with the 0xSero
  // inference-optimisation skill. Ollama and LM Studio offer their own build of the model (not these exact quants).
  // Ranked first in their tiers (Dec 5, 2026): the "Recommended for your PC" pick whenever the cards and the computer's
  // memory hold it; a PC short on memory (cpuGB) falls back to the Qwen3.8 27B builds.
  { id: "qwen4-35b-a3b-iq4xs", tier: "big", rank: 5.5, label: "Qwen4 35B-A3B · IQ4_XS", cpuOk: false,
    noteKey: "cat.n.qwen4_35b_iq4xs", hf: HF_SPLIT("unsloth/Qwen4-35B-A3B-GGUF", "UD-IQ4_XS", "Qwen4-35B-A3B-UD-IQ4_XS", [20516282464, 11520258240]),
    gpuGB: 20.51, cpuGB: 11.52, ollama: "qwen4:35b-a3b", lmstudio: "qwen/qwen4-35b-a3b", kvMB: 24, maxCtx: 262144, thinking: null, family: "qwen4", kvQuant: "q8_0",
    extraArgs: ["-np", "1", "--load-mode", "mmap", "--lazy-mode", "on", "-ot", "per_layer_token_embd=CPU", "--spec-type", "draft-mtp", "--spec-draft-n-max", "2", "--top-k", "20", "--min-p", "0.0", "--presence-penalty", "0.0", "-b", "2048", "-ub", "2048", "--reasoning-budget", "4096"] },
  { id: "qwen4-35b-a3b-q6k", tier: "multi", rank: 7.5, label: "Qwen4 35B-A3B · Q6_K_XL", cpuOk: false,
    noteKey: "cat.n.qwen4_35b_q6k", hf: HF_SPLIT("unsloth/Qwen4-35B-A3B-GGUF", "UD-Q6_K_XL", "Qwen4-35B-A3B-UD-Q6_K_XL", [30450999392, 21760487616]),
    gpuGB: 30.44, cpuGB: 21.76, ollama: "qwen4:35b-a3b", lmstudio: "qwen/qwen4-35b-a3b", kvMB: 24, maxCtx: 262144, thinking: null, family: "qwen4", kvQuant: "q8_0",
    extraArgs: ["-np", "1", "--load-mode", "mmap", "--lazy-mode", "on", "-ot", "per_layer_token_embd=CPU", "--spec-type", "draft-mtp", "--spec-draft-n-max", "2", "--top-k", "20", "--min-p", "0.0", "--presence-penalty", "0.0", "-b", "8192", "-ub", "1024", "--reasoning-budget", "4096"] },
].map((m) => Object.freeze({ ...m, hf: Object.freeze(m.hf) })));

// the samplers each family's makers suggest for coding (non-thinking use)
const SAMPLING = Object.freeze({
  qwen3: { temp: 0.7, top_p: 0.8, top_k: 20, min_p: 0 },
  qwen35: { temp: 0.7, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5 },   // Qwen3.5's own non-thinking default
  qwen3coder: { temp: 0.7, top_p: 0.8, top_k: 20, min_p: 0, repeat_penalty: 1.05 },
  qwen25: { temp: 0.7, top_p: 0.8, top_k: 20, min_p: 0.05, repeat_penalty: 1.05 },
  gemma4: { temp: 1.0, top_p: 0.95, top_k: 64, min_p: 0 },
  inkling: { temp: 1.0, top_p: 1.0, top_k: 0, min_p: 0 },
  devstral: { temp: 0.15, top_p: 0.95, top_k: 0, min_p: 0 },
  qwen4: { temp: 1.0, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 0 },   // the GGUF's own general.sampling (thinking on)
});

const CTX_STEPS = [4096, 8192, 16384, 32768, 65536, 131072];
const CTX_CAP = 65536;                      // a beginner's window: 64k at most, even when more would fit
const OVERHEAD_MB = 1200, PER_EXTRA_GPU_MB = 400, MARGIN = 0.92;
const CPU_SHARE = 0.6;                      // with no graphics card, the model may use about 60% of the computer's memory

// the PC as the wizard sees it: { gpus: [{ idx, totalMB, freeMB }], ramGB }
function machine(hw = {}) {
  const gpus = (hw.gpus || []).filter((g) => Number(g.totalMB) > 0).map((g) => ({ idx: Number(g.idx), totalMB: Number(g.totalMB), freeMB: Number(g.freeMB) || 0 }));
  const vramMB = gpus.reduce((s, g) => s + g.totalMB, 0), freeMB = gpus.reduce((s, g) => s + g.freeMB, 0);
  const ramMB = Math.max(0, Number(hw.ramGB) || 0) * 1024;
  return { gpus, cpu: !gpus.length, vramMB, freeMB, ramMB, budgetMB: gpus.length ? vramMB : ramMB * CPU_SHARE };
}
// what the cards hold: the whole file, or gpuGB when part of it is kept in the computer's memory (Qwen4's -ot embeddings)
const weightsMB = (m) => ((m.gpuGB ?? m.hf.sizeGB) * GB) / MB;
// a model that keeps cpuGB in the computer's memory needs that much (plus 4 GB for the system) when the memory is known
const ramShort = (m, mc) => !!m.cpuGB && mc.ramMB > 0 && mc.ramMB < (m.cpuGB * GB) / MB + 4096;
const needMB = (m, ctx, gpuCount) => weightsMB(m) + OVERHEAD_MB + Math.max(0, gpuCount - 1) * PER_EXTRA_GPU_MB + (ctx / 1024) * m.kvMB;

const singleMc = (mc) => {
  const big = mc.gpus.reduce((a, g) => (g.totalMB > a.totalMB ? g : a));
  return { ...mc, gpus: [big], vramMB: big.totalMB, budgetMB: big.totalMB };
};
const scopeMc = (m, mc) => (m.noSplit && mc.gpus.length > 1 ? singleMc(mc) : mc);

// the biggest context step that fits (8k at least, the model's own window and 64k at most)
function bestCtx(m, mc) {
  const s = scopeMc(m, mc), room = s.budgetMB * MARGIN, cap = Math.min(m.maxCtx, CTX_CAP, s.cpu ? 16384 : m.tier === "small" ? 32768 : CTX_CAP);
  let best = 0;
  for (const c of CTX_STEPS) if (c <= cap && needMB(m, c, s.gpus.length) <= room) best = c;
  return best;
}
// llama.cpp's --tensor-split: each card's share by its total memory, in whole GB ("24,24"; "24,12")
function tensorSplit(mc) { return mc.gpus.length > 1 ? mc.gpus.map((g) => Math.max(1, Math.round(g.totalMB / 1024))).join(",") : ""; }

// "fits easily" | "tight" | "too-big"
function fitOf(m, mc) {
  const s = scopeMc(m, mc);
  if ((s.cpu && !m.cpuOk) || ramShort(m, mc)) return "too-big";
  const ctx = bestCtx(m, s);
  if (ctx >= 32768 || (ctx >= 16384 && (s.cpu || m.maxCtx <= 32768))) return "easy";
  return ctx >= 8192 ? "tight" : needMB(m, 4096, s.gpus.length) <= s.budgetMB ? "tight" : "too-big";
}

// where a model sits (Pass 4B): "cpu" (no NVIDIA card), "single" (fits the one card), "one" (several cards, but one of
// them alone holds it at the same context, so it isn't split), "split" (needs more than the biggest card, fits them all),
// "none" (too big for this PC). Models with noSplit stay on one card and never split across multiple GPUs.
function placementOf(m, mc) {
  if (mc.cpu) return fitOf(m, mc) === "too-big" ? "none" : "cpu";
  if (ramShort(m, mc)) return "none";
  const ctx = Math.max(bestCtx(m, mc), 8192);
  if (mc.gpus.length === 1) return needMB(m, 8192, 1) <= mc.vramMB ? "single" : "none";
  const one = singleMc(mc);
  if (m.noSplit) return needMB(m, 8192, 1) <= one.vramMB ? "one" : "none";
  if (bestCtx(m, one) >= ctx) return "one";
  return needMB(m, 8192, mc.gpus.length) <= mc.vramMB ? "split" : "none";
}
// the settings a model gets on this PC; a model that one card holds at full context stays on that card (not split)
function recommend(m, mc) {
  const s = scopeMc(m, mc), ctx = Math.max(bestCtx(m, s), s.cpu ? 4096 : 8192), place = placementOf(m, mc);
  const cards = place === "one" || (m.noSplit && mc.gpus.length > 1) ? singleMc(mc).gpus : mc.gpus;
  return {
    ctx, kvQuant: m.kvQuant || "q8_0", flashAttn: !s.cpu, gpuLayers: s.cpu ? 0 : 99,
    gpus: cards.map((g) => String(g.idx)).join(","), tensorSplit: place === "one" || m.noSplit ? "" : tensorSplit(mc),
    enableThinking: m.thinking, sampling: { ...SAMPLING[m.family] }, extraArgs: m.extraArgs ? [...m.extraArgs] : [], placement: place,
  };
}
// extra arguments: the catalog's tuning first, then every flag of the user's own that the tuning doesn't set (a flag that can
// be given more than once, like -ot, is kept unless it is the very same one). The page's wizArgs() does the same.
const ARG_ALIAS = { "--parallel": "-np", "--batch-size": "-b", "--ubatch-size": "-ub", "--override-tensor": "-ot", "--ctx-size": "-c" };
const REPEATABLE = new Set(["-ot", "--override-kv", "--lora", "--lora-scaled", "--control-vector"]);
const isFlag = (a) => /^--?[A-Za-z]/.test(a);
function argGroups(list) { const out = []; for (const a0 of Array.isArray(list) ? list : []) { const a = String(a0); if (isFlag(a) || !out.length) out.push([a]); else out[out.length - 1].push(a); } return out; }
const flagOf = (g) => { const f = g[0].split("=")[0]; return ARG_ALIAS[f] || f; };
function mergeArgs(base = [], user = []) {
  const b = argGroups(base), flags = new Set(b.map(flagOf)), same = new Set(b.map((g) => JSON.stringify([flagOf(g), ...g.slice(1)])));
  const keep = argGroups(user).filter((g) => !same.has(JSON.stringify([flagOf(g), ...g.slice(1)])) && (!flags.has(flagOf(g)) || REPEATABLE.has(flagOf(g))));
  return [...b, ...keep].flat();
}
// a llama.cpp preset's settings for a catalog model on this PC (what the wizard's Finish writes), keeping the user's own
// extra flags from an existing preset for the same file
function presetFor(m, mc, existing = null) {
  const rec = recommend(m, mc);
  return { ctx: rec.ctx, gpus: rec.gpus, tensorSplit: rec.tensorSplit, kvQuant: rec.kvQuant, flashAttn: rec.flashAttn, gpuLayers: rec.gpuLayers, enableThinking: rec.enableThinking,
    sampling: { ...rec.sampling }, extraArgs: mergeArgs(rec.extraArgs, existing && existing.extraArgs) };
}
// the plain-English line under the cards: "Auto-configured for your hardware: 64k context, q8_0 KV cache, dual-GPU split"
function summaryParts(rec, mc) {
  const parts = [`${Math.round(rec.ctx / 1024)}k context`, `${rec.kvQuant} KV cache`];
  if (mc.cpu) parts.push("runs on the processor");
  else if (rec.placement === "one") parts.push("one GPU");
  else if (mc.gpus.length === 2) parts.push("dual-GPU split");
  else if (mc.gpus.length > 2) parts.push(`${mc.gpus.length}-GPU split`);
  else parts.push("one GPU");
  if (rec.enableThinking === false) parts.push("thinking off for speed");
  return parts;
}

// the whole list for this PC: each model with its fit, its badge and its settings; one is "recommended"
function catalogFor(hw) {
  const mc = machine(hw);
  const list = MODELS.map((m) => {
    const fit = fitOf(m, mc), rec = recommend(m, mc);
    return { id: m.id, tier: m.tier, label: m.label, noteKey: m.noteKey, cpuOk: m.cpuOk, sizeGB: m.hf.sizeGB,
      hf: { ...m.hf }, ollama: m.ollama, lmstudio: m.lmstudio, needGB: Math.round(needMB(m, 8192, Math.max(1, m.noSplit ? 1 : mc.gpus.length)) / 102.4) / 10,
      fit, badge: fit === "easy" ? "easy" : fit === "tight" ? "tight" : "more", rec, placement: rec.placement, summary: summaryParts(rec, mc) };
  });
  const best = list.filter((x) => x.fit === "easy").sort((a, b) => MODELS.find((m) => m.id === b.id).rank - MODELS.find((m) => m.id === a.id).rank)[0];
  if (best) best.badge = "recommended";
  const maxGpuMB = mc.gpus.reduce((a, g) => Math.max(a, g.totalMB), 0);
  return { machine: { gpuCount: mc.gpus.length, cpu: mc.cpu, vramGB: Math.round(mc.vramMB / 102.4) / 10, maxGpuGB: Math.round(maxGpuMB / 102.4) / 10, freeGB: Math.round(mc.freeMB / 102.4) / 10, ramGB: Math.round(mc.ramMB / 102.4) / 10 },
    tiers: TIERS, models: list, recommended: best ? best.id : null, starters: API_STARTERS };
}

// quick fill for a custom API in the wizard: the address only (the model id and the key file are the user's). Kept here,
// not in the page, so the page itself never holds an outside address.
const API_STARTERS = Object.freeze([["xAI", "https://api.x.ai/v1"], ["OpenRouter", "https://openrouter.ai/api/v1"], ["DeepSeek", "https://api.deepseek.com/v1"], ["Local vLLM", "http://127.0.0.1:8000/v1"]]);

// the allowlists: an exact catalog URL / Ollama tag, or nothing
const byUrl = (url) => MODELS.find((m) => m.hf.url === url) || null;
const byOllamaTag = (tag) => MODELS.find((m) => m.ollama === tag) || null;
const byId = (id) => MODELS.find((m) => m.id === id) || null;

// a .gguf picked by hand (the wizard's own-file fold, Settings → General → Coder Models), Dec 7, 2026:
//   recommended ctx = min(the model's tier by parameter count, what fits comfortably in memory, the file's own context_length)
// Tiers, in billions of parameters (from the header, its size label or the file name: workshop_gguf_params.mjs; the file
// size at about 0.7 GB per billion only when none of those says): up to 1.5 -> 8k, up to 3.5 -> 16k, up to 6 -> 24k, up to
// 11 -> 32k, bigger -> 64k (the beginner's cap). The way the weights are stored (Q4, Q8, F16) doesn't move a model between
// tiers. The fit ("easy" / "tight" / "too-big") is judged on memory alone, not on the tier. Tune in Settings → Advanced can change it.
const PARAM_TIERS = Object.freeze([[1.5, 8192], [3.5, 16384], [6, 24576], [11, 32768]]);
const tierCtx = (b) => (PARAM_TIERS.find(([lim]) => b <= lim) || [0, CTX_CAP])[1];
function recommendCustom({ sizeGB = 0, maxCtx = 0, kvMB = 0, paramsB = 0 } = {}, hw = {}) {
  const gb = Math.max(0.1, Number(sizeGB) || 0.1), b = Number(paramsB) > 0 ? Number(paramsB) : paramsFromSize(gb) || 0.1;
  const mc = machine(hw), native = Number(maxCtx) > 0 ? Math.min(Number(maxCtx), CTX_CAP) : CTX_CAP, cap = Math.min(native, tierCtx(b));
  const estKv = kvMB > 0 ? kvMB : Math.max(16, Math.min(128, Math.round(gb * 4)));
  const fitM = { hf: { sizeGB: gb }, kvMB: estKv, maxCtx: native, cpuOk: gb <= 16, thinking: null, family: "" }, m = { ...fitM, maxCtx: cap };
  const rec = recommend(m, mc), s = scopeMc(m, mc);
  // the cap itself can sit between the usual steps (24k for a 4B, or a 40k native window): taken when it fits comfortably too
  if (cap > rec.ctx && !s.cpu && needMB(m, cap, s.gpus.length) <= s.budgetMB * MARGIN) rec.ctx = cap;
  rec.ctx = Math.min(cap, rec.ctx);
  return { rec, fit: fitOf(fitM, mc), summary: summaryParts(rec, mc), maxCtx: maxCtx || null, kvMB: Math.round(estKv), paramsB: b };
}

export { API_STARTERS, CTX_STEPS, MODELS, SAMPLING, TIERS, bestCtx, byId, byOllamaTag, byUrl, catalogFor, fitOf, machine, mergeArgs, needMB, placementOf, presetFor, recommend, recommendCustom, summaryParts, tensorSplit };
