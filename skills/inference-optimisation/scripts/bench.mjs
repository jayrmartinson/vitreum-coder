#!/usr/bin/env node
// bench.mjs — Zero-dependency local hardware & llama-bench sweep for Vitreum / Workshop.
// Read-only: never edits workshop_config.json and never stops or kills any running server.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGgufHeader, estimateKvGiB } from "./bench_gguf.mjs";
import { verifyLiveServer } from "./bench_live.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, "..", "..", "..");
const ARGS = process.argv.slice(2);
const flag = (name) => ARGS.includes(name);
const opt = (name) => { const i = ARGS.indexOf(name); return i >= 0 && i + 1 < ARGS.length ? ARGS[i + 1] : ""; };

const DRY_RUN = flag("--dry-run");
const FORCE = flag("--force");
const LIVE_ONLY = flag("--live");
const CONFIG_PATH = opt("--config") || path.join(APP_DIR, "workshop_config.json");
const PRESET_ARG = opt("--preset");
const FAST = flag("--fast");
const SKIP_LIVE = flag("--skip-live");
const LEDGER_PATH = opt("--ledger");
const SHOW_LEDGER_PATH = opt("--show-ledger");

function readJson(p) {
  return JSON.parse(readFileSync(p, "utf8"));
}

function queryGpus() {
  try {
    const out = execFileSync("nvidia-smi", [
      "--query-gpu=index,name,memory.total,memory.used,memory.free",
      "--format=csv,noheader,nounits"
    ], { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] });
    return out.trim().split(/\r?\n/).filter(Boolean).map((line) => {
      const [idx, name, total, used, free] = line.split(",").map((s) => s.trim());
      return { index: idx, name, totalMiB: Number(total) || 0, usedMiB: Number(used) || 0, freeMiB: Number(free) || 0 };
    });
  } catch {
    return [];
  }
}

function findLlamaBench(serverPath) {
  const exe = process.platform === "win32" ? "llama-bench.exe" : "llama-bench";
  const candidates = [];
  if (serverPath) candidates.push(path.join(path.dirname(serverPath), exe));
  candidates.push(path.join(APP_DIR, "bin", "llama-cpp", exe));
  candidates.push(path.join(APP_DIR, "llama-cpp-next", exe));
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  return "";
}

async function checkServer(baseUrl) {
  if (!baseUrl) return { up: false };
  const clean = baseUrl.replace(/\/+$/, "");
  for (const suffix of ["/health", "/v1/models"]) {
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 2000);
      const r = await fetch(clean + suffix, { signal: ac.signal });
      clearTimeout(t);
      if (r.ok || r.status === 503) return { up: true, status: r.status, endpoint: clean + suffix };
    } catch {}
  }
  return { up: false };
}

async function liveProbe(baseUrl, modelName) {
  const clean = baseUrl.replace(/\/+$/, "");
  const body = {
    model: modelName || "local",
    messages: [{ role: "user", content: "Count from 1 to 80 in a single line, separated by spaces." }],
    max_tokens: 128,
    temperature: 0,
    stream: true
  };
  const t0 = performance.now();
  let tFirst = 0;
  let chunks = 0;
  let usage = null;
  let timings = null;
  const r = await fetch(clean + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const dec = new TextDecoder();
  let buf = "";
  for await (const part of r.body) {
    buf += dec.decode(part, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const j = JSON.parse(data);
        const delta = j.choices && j.choices[0] && j.choices[0].delta;
        if (delta && (delta.content || delta.reasoning_content)) {
          if (!tFirst) tFirst = performance.now();
          chunks++;
        }
        if (j.usage) usage = j.usage;
        if (j.timings) timings = j.timings;
      } catch {}
    }
  }
  const tEnd = performance.now();
  const ttftMs = tFirst ? Math.round(tFirst - t0) : Math.round(tEnd - t0);
  const genSec = Math.max(0.01, (tEnd - (tFirst || t0)) / 1000);
  const tokens = (timings && timings.predicted_n) || (usage && usage.completion_tokens) || chunks;
  const tg = (timings && timings.predicted_per_second) || (tokens / genSec);
  const pp = timings && timings.prompt_per_second ? timings.prompt_per_second : null;
  return { ttftMs, tokens, tg: Number(tg.toFixed(1)), pp: pp ? Number(pp.toFixed(1)) : null };
}

function buildMatrix(preset) {
  const curFa = preset && (preset.flashAttn === false || preset.fa === false) ? 0 : 1;
  const curKv = (preset && preset.kvQuant) || "f16";
  const raw = [
    { name: "baseline (preset)", fa: curFa, kv: curKv, b: 2048, ub: 512 },
    { name: "fa=1, kv=q8_0, b=2048/512", fa: 1, kv: "q8_0", b: 2048, ub: 512 },
    { name: "fa=1, kv=f16, b=2048/512", fa: 1, kv: "f16", b: 2048, ub: 512 },
    { name: "fa=1, kv=q8_0, b=4096/256", fa: 1, kv: "q8_0", b: 4096, ub: 256 },
    { name: "fa=1, kv=q8_0, b=4096/512", fa: 1, kv: "q8_0", b: 4096, ub: 512 }
  ];
  const seen = new Set();
  return raw.filter((c) => {
    const k = `${c.fa}|${c.kv}|${c.b}|${c.ub}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Pure helper: compare a candidate against averaged base runs (base -> cand -> base).
export function calcInterleaved(baseBefore, cand, baseAfter) {
  const r1 = (x) => Math.round(x * 10) / 10;
  const baseAvgPp = Number((((baseBefore.pp || 0) + (baseAfter.pp || 0)) / 2).toFixed(1));
  const baseAvgTg = Number((((baseBefore.tg || 0) + (baseAfter.tg || 0)) / 2).toFixed(1));
  const ppDeltaPct = baseAvgPp > 0 ? r1(((cand.pp || 0) - baseAvgPp) / baseAvgPp * 100) : null;
  const tgDeltaPct = baseAvgTg > 0 ? r1(((cand.tg || 0) - baseAvgTg) / baseAvgTg * 100) : null;
  const driftPct = r1(Math.abs((baseAfter.tg || 0) - (baseBefore.tg || 0)) /
    Math.max(0.1, ((baseBefore.tg || 0) + (baseAfter.tg || 0)) / 2) * 100);
  return { baseAvgPp, baseAvgTg, ppDeltaPct, tgDeltaPct, driftPct, thermalDrift: driftPct > 4 };
}

function renderLedger(ledgerPath) {
  if (!existsSync(ledgerPath)) {
    console.log(`Ledger not found: ${ledgerPath}`);
    return;
  }
  const rows = readFileSync(ledgerPath, "utf8").split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
  console.log("| Date | Preset | Model | Flags | pp | tg | VRAM | Spill |");
  console.log("|---|---|---|---|---:|---:|---:|---|");
  for (const r of rows) {
    const flags = Array.isArray(r.flags) ? r.flags.join(" ") : (r.flags || "");
    console.log(`| ${r.timestamp || "—"} | ${r.preset || "—"} | ${r.model || "—"} | \`${flags}\` | ${r.pp ?? "—"} | ${r.tg ?? "—"} | ${r.vramUsedMiB != null ? r.vramUsedMiB + " MiB" : "—"} | ${r.spillWarning ? "YES" : "no"} |`);
  }
}

function runBenchCase(benchExe, modelPath, preset, c) {
  const args = [
    "-m", modelPath,
    "-ngl", String(preset?.gpuLayers ?? preset?.ngl ?? 99),
    "-fa", String(c.fa),
    "-b", String(c.b),
    "-ub", String(c.ub),
    "-p", "512",
    "-n", "128",
    "-r", "2",
    "-o", "json"
  ];
  if (c.kv) args.push("-ctk", c.kv, "-ctv", c.kv);
  for (const l of Array.isArray(preset && preset.loras) ? preset.loras : []) {
    if (l && l.enabled && l.path) args.push("--lora", String(l.path));
  }
  const gpus = preset && preset.gpus ? String(preset.gpus).trim() : "";
  const multi = gpus.includes(",");
  if (multi && preset && preset.tensorSplit) {
    args.push("-sm", "layer", "-ts", String(preset.tensorSplit).replace(/,/g, "/"));
  }
  const extra = Array.isArray(preset && preset.extraArgs) ? preset.extraArgs : [];
  const passPairs = { "-ot": "-ot", "--override-tensor": "-ot", "-lm": "-lm", "--load-mode": "-lm", "-lzm": "-lzm", "--lazy-mode": "-lzm" };
  for (let i = 0; i < extra.length; i++) {
    const mapped = passPairs[extra[i]];
    if (mapped && i + 1 < extra.length) {
      args.push(mapped, String(extra[i + 1]));
      i++;
    }
  }
  const env = Object.assign({}, process.env);
  if (gpus) env.CUDA_VISIBLE_DEVICES = gpus;

  const out = execFileSync(benchExe, args, {
    encoding: "utf8",
    env,
    timeout: 180000,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const rows = JSON.parse(out);
  const pp = rows.find((r) => r.n_prompt > 0 && r.n_gen === 0);
  const tg = rows.find((r) => r.n_gen > 0 && r.n_prompt === 0);
  return {
    pp: pp ? Number(pp.avg_ts.toFixed(1)) : null,
    tg: tg ? Number(tg.avg_ts.toFixed(1)) : null,
    args
  };
}

async function main() {
  if (SHOW_LEDGER_PATH) {
    renderLedger(SHOW_LEDGER_PATH);
    return;
  }
  const cfg = existsSync(CONFIG_PATH) ? readJson(CONFIG_PATH) : {};
  const be = cfg.backend || {};
  const presets = Array.isArray(be.presets) ? be.presets : [];
  const wantKey = PRESET_ARG || be.preset || "";
  const preset = presets.find((x) => x.key === wantKey) || presets[0] || null;
  const modelPath = (preset && preset.model) || be.model || "";
  const benchExe = findLlamaBench((preset && preset.llamaServer) || be.llamaServer || "");
  const gpus = queryGpus();
  const totalRamGB = (os.totalmem() / (1024 ** 3)).toFixed(1);
  const server = await checkServer(be.baseUrl);
  const modelSizeMiB = (modelPath && existsSync(modelPath)) ? Math.round(statSync(modelPath).size / (1024 ** 2)) : 0;

  console.log("# Vitreum Inference Benchmark Report\n");
  console.log("## 1. Hardware & Configuration");
  console.log(`- **CPU:** ${os.cpus()[0]?.model || "unknown"} (${os.cpus().length} threads)`);
  console.log(`- **System RAM:** ${totalRamGB} GiB`);
  if (gpus.length) {
    for (const g of gpus) console.log(`- **GPU ${g.index}:** ${g.name} (${g.freeMiB} MiB free / ${g.totalMiB} MiB total)`);
  } else {
    console.log("- **GPUs:** nvidia-smi not available (non-NVIDIA or CPU mode)");
  }
  console.log(`- **Backend:** ${be.type || "llamacpp"} (${be.baseUrl || "no URL"}) — ${server.up ? "RUNNING" : "stopped"}`);
  if (preset) {
    console.log(`- **Active Preset:** \`${preset.key}\` (${preset.label || "unnamed"}), gpus=\`${preset.gpus || "auto"}\`, split=\`${preset.tensorSplit || "auto"}\`, ctx=\`${preset.ctx || 0}\`, kv=\`${preset.kvQuant || "f16"}\`, fa=\`${preset.fa !== false}\``);
  }
  if (modelPath) {
    console.log(`- **Model:** \`${modelPath}\`${modelSizeMiB ? ` (${(modelSizeMiB / 1024).toFixed(2)} GiB)` : ""}`);
  }
  let gguf = null;
  if (modelPath && existsSync(modelPath) && modelPath.toLowerCase().endsWith(".gguf")) {
    try {
      gguf = readGgufHeader(modelPath);
      const kvCtx = (preset && preset.ctx) || 8192;
      console.log(`- **Architecture:** ${gguf.architecture ?? gguf.arch ?? "unknown"}`);
      console.log(`- **Quant:** ${gguf.fileType ?? gguf.quantization ?? gguf.quant ?? "unknown"}`);
      console.log(`- **Layers / KV heads:** ${gguf.blockCount ?? gguf.layerCount ?? gguf.layers ?? "?"} / ${gguf.headCountKv ?? "?"}`);
      if ((gguf.expertCount ?? 0) > 0) console.log(`- **MoE experts:** ${gguf.expertCount}`);
      console.log(`- **Built-in MTP:** ${gguf.hasMtp ? "yes" : "no"}`);
      const kv = estimateKvGiB(gguf, kvCtx);
      if (typeof kv === "number" && Number.isFinite(kv)) {
        console.log(`- **KV cache:** ~${kv.toFixed(2)} GiB @ ctx ${kvCtx}`);
      } else if (kv && typeof kv === "object") {
        console.log(`- **KV cache:** ` + Object.entries(kv).map(([k, v]) => `${k}: ~${Number(v).toFixed(2)} GiB`).join(", ") + ` @ ctx ${kvCtx}`);
      }
    } catch (e) {
      console.log(`- **GGUF header:** unreadable (${e.message})`);
    }
  }
  console.log(`- **llama-bench:** ${benchExe ? `\`${benchExe}\`` : "not found"}\n`);

  if (server.up && !DRY_RUN) {
    console.log("## 2. Live Server Baseline");
    try {
      const res = await liveProbe(be.baseUrl, preset ? preset.label : be.model);
      console.log(`- **TTFT:** ${res.ttftMs} ms`);
      console.log(`- **Decode (tg):** ${res.tg} tok/s (${res.tokens} tokens)`);
      if (res.pp) console.log(`- **Prefill (pp):** ${res.pp} tok/s`);
      console.log("");
    } catch (e) {
      console.log(`- Live probe skipped (${e.message}).\n`);
    }
  }

  if (LIVE_ONLY || (be.type && be.type !== "llamacpp")) {
    console.log("## 3. Sweep Status");
    console.log("Direct `llama-bench` sweep applies to `llamacpp` presets. Use the live baseline above with `SKILL.md`.");
    return;
  }

  if (!benchExe || !modelPath || !existsSync(modelPath)) {
    console.log("## 3. Sweep Status");
    console.log("Cannot run `llama-bench` sweep: missing `llama-bench` binary or `.gguf` model path.");
    return;
  }

  const matrix = buildMatrix(preset);
  if (DRY_RUN) {
    console.log("## 3. Planned llama-bench Matrix (--dry-run)");
    console.log("| Case | FA | KV | Batch | uBatch |");
    console.log("|---|---|---|---|---|");
    for (const c of matrix) console.log(`| ${c.name} | ${c.fa} | ${c.kv} | ${c.b} | ${c.ub} |`);
    return;
  }

  const targetGpuIndices = (preset && preset.gpus ? String(preset.gpus).split(",").map((s) => s.trim()) : gpus.map((g) => g.index));
  const freeTargetMiB = gpus.filter((g) => targetGpuIndices.includes(g.index)).reduce((a, b) => a + b.freeMiB, 0);
  const tightVram = modelSizeMiB > 0 && freeTargetMiB > 0 && freeTargetMiB < modelSizeMiB + 1500;

  if (server.up && !FORCE) {
    console.log("## 3. Full GPU Sweep Paused (Brain Is Running)");
    console.log(`The brain is currently running${tightVram ? ` and free VRAM (${freeTargetMiB} MiB) is below the model size (${modelSizeMiB} MiB)` : ""}.`);
    console.log("Stop the brain in Vitreum first so your GPU(s) are free, then run:\n");
    console.log("```powershell");
    console.log(`node "${fileURLToPath(import.meta.url)}"`);
    console.log("```\n");
    console.log("Or pass `--force` if you intentionally want to run `llama-bench` alongside the active server.");
    return;
  }

  console.log("## 3. llama-bench GPU Sweep (pp512 / tg128, 2 reps" + (FAST ? ", --fast single pass" : ", interleaved base -> cand -> base") + ")");
  console.log(FAST
    ? "| Case | FA | KV | Batch / uBatch | pp512 (tok/s) | tg128 (tok/s) |"
    : "| Case | FA | KV | Batch / uBatch | pp512 (tok/s) | tg128 (tok/s) | Δ vs base avg |");
  console.log(FAST ? "|---|---|---|---|---:|---:|" : "|---|---|---|---|---:|---:|---|");
  const results = [];
  const errRow = (c, e) => {
    const firstLine = String(e.stderr || e.message || "error").split(/\r?\n/)[0].slice(0, 90);
    console.log(`| ${c.name} | ${c.fa} | ${c.kv} | ${c.b} / ${c.ub} | err | ${firstLine} |`);
  };
  if (FAST) {
    for (const c of matrix) {
      try {
        const r = runBenchCase(benchExe, modelPath, preset, c);
        results.push({ ...c, ...r });
        console.log(`| ${c.name} | ${c.fa} | ${c.kv} | ${c.b} / ${c.ub} | ${r.pp ?? "—"} | ${r.tg ?? "—"} |`);
      } catch (e) { errRow(c, e); }
    }
  } else {
    let baseBefore = null;
    for (let i = 0; i < matrix.length; i++) {
      const c = matrix[i];
      try {
        const cand = runBenchCase(benchExe, modelPath, preset, c);
        results.push({ ...c, ...cand });
        if (i === 0) {
          baseBefore = cand;
          console.log(`| ${c.name} | ${c.fa} | ${c.kv} | ${c.b} / ${c.ub} | ${cand.pp ?? "—"} | ${cand.tg ?? "—"} | (baseline) |`);
          continue;
        }
        if (!baseBefore) { errRow(c, new Error("baseline run failed")); continue; }
        const baseAfter = runBenchCase(benchExe, modelPath, preset, matrix[0]);
        const cmp = calcInterleaved(baseBefore, cand, baseAfter);
        baseBefore = baseAfter;
        console.log(`| ${c.name} | ${c.fa} | ${c.kv} | ${c.b} / ${c.ub} | ${cand.pp ?? "—"} | ${cand.tg ?? "—"} | pp ${cmp.ppDeltaPct ?? "—"}% / tg ${cmp.tgDeltaPct ?? "—"}%${cmp.thermalDrift ? ` **[DRIFT] ${cmp.driftPct}%**` : ""} |`);
      } catch (e) { errRow(c, e); }
    }
  }

  const ok = results.filter((r) => r.tg != null);
  if (ok.length) {
    const bestTg = [...ok].sort((a, b) => b.tg - a.tg)[0];
    const bestPp = [...ok].filter((r) => r.pp != null).sort((a, b) => b.pp - a.pp)[0];
    console.log("\n## 4. Winners");
    console.log(`- **Fastest decode (tg128):** \`${bestTg.name}\` -> **${bestTg.tg} tok/s** (pp512: ${bestTg.pp ?? "—"} tok/s)`);
    if (bestPp) console.log(`- **Fastest prefill (pp512):** \`${bestPp.name}\` -> **${bestPp.pp} tok/s** (tg128: ${bestPp.tg} tok/s)`);
    const nearPeak = ok.filter((r) => r.tg >= bestTg.tg * 0.97);
    const bestOverall = [...nearPeak].sort((a, b) => (b.pp ?? 0) - (a.pp ?? 0) || b.tg - a.tg)[0] || bestTg;

    let live = null;
    const serverExe = [
      (preset && preset.llamaServer) || be.llamaServer || "",
      benchExe ? path.join(path.dirname(benchExe), process.platform === "win32" ? "llama-server.exe" : "llama-server") : ""
    ].find((p) => p && existsSync(p)) || "";
    if (!DRY_RUN && !SKIP_LIVE && serverExe && modelPath && existsSync(modelPath)) {
      try {
        live = await verifyLiveServer({
          serverExe, modelPath, preset,
          winner: { ...bestOverall, fa: bestOverall.fa === 1 },
          gguf, queryGpus
        });
      } catch (e) {
        live = { ok: false, error: e.message };
      }
    }

    console.log("VITREUM_WINNER_JSON:" + JSON.stringify({
      name: bestOverall.name, fa: bestOverall.fa === 1, kv: bestOverall.kv, b: bestOverall.b, ub: bestOverall.ub,
      pp: bestOverall.pp ?? null, tg: bestOverall.tg ?? null,
      specType: live && live.ok && live.specType ? live.specType : null,
      specDraftNMax: live && live.ok ? (live.specDraftNMax ?? 0) : 0,
      vramUsedMiB: live && live.ok ? (live.vramUsedMiB ?? null) : null,
      spillWarning: !!(live && live.ok && live.spill && live.spill.spill),
      verified: !!(live && live.ok)
    }));

    console.log("\n## 5. Live Server Verification");
    if (live && live.ok) {
      console.log(`- **Live prefill (pp):** ${live.base?.pp ?? "—"} tok/s`);
      console.log(`- **Live decode (tg):** ${live.base?.tg ?? "—"} tok/s`);
      console.log(`- **TTFT:** ${live.base?.ttftMs ?? "—"} ms`);
      console.log(`- **VRAM used (target GPUs):** ${live.vramUsedMiB ?? "—"} MiB (free: ${live.freeMiB ?? "—"} MiB)`);
      if (live.spill && live.spill.spill) {
        console.log(`- **⚠ WDDM spill suspected:** ${(live.spill.reasons || []).join("; ")}`);
      } else {
        console.log("- **WDDM spill:** none detected");
      }
      const mtpRuns = (live.mtpRuns || []).filter(Boolean);
      if (mtpRuns.length) {
        for (const m of mtpRuns) {
          const baseTg = live.base?.tg ?? 0;
          const pct = ((m.tg - baseTg) / Math.max(0.1, baseTg) * 100).toFixed(1);
          console.log(`- **MTP A/B:** draft-mtp n-max ${m.specDraftNMax}: tg ${m.tg ?? "—"} tok/s (${Number(pct) >= 0 ? "+" : ""}${pct}%)`);
        }
        console.log(`- **Selected spec:** ${live.specType || "none"}, n-max ${live.specDraftNMax ?? 0} (tg ${live.best?.tg ?? "—"} tok/s)`);
      } else {
        console.log("- **MTP A/B:** not attempted (no MTP model, LoRA configured, spill, or MTP disabled)");
      }
    } else if (live) {
      console.log(`- Live verification failed: ${live.error || "unknown error"}`);
    } else {
      console.log(`- Skipped (${DRY_RUN ? "dry run" : SKIP_LIVE ? "--skip-live" : serverExe ? "no model on disk" : "`llama-server` binary not found"}).`);
    }

    if (LEDGER_PATH && !DRY_RUN) {
      try {
        appendFileSync(LEDGER_PATH, JSON.stringify({
          timestamp: new Date().toISOString(),
          preset: (preset && preset.key) || "default",
          model: path.basename(modelPath),
          flags: `fa=${bestOverall.fa} kv=${bestOverall.kv} -b ${bestOverall.b} -ub ${bestOverall.ub}` + (live && live.ok && live.specDraftNMax ? ` mtp=${live.specDraftNMax}` : ""),
          benchPp: bestOverall.pp ?? null,
          benchTg: bestOverall.tg ?? null,
          pp: live && live.ok ? (live.base?.pp ?? null) : (bestOverall.pp ?? null),
          tg: live && live.ok ? (live.base?.tg ?? null) : (bestOverall.tg ?? null),
          vramUsedMiB: live && live.ok ? (live.vramUsedMiB ?? null) : null,
          spillWarning: !!(live && live.ok && live.spill && live.spill.spill),
          specDraftNMax: live && live.ok ? (live.specDraftNMax ?? 0) : 0
        }) + "\n");
        console.log(`\nLedger record appended: ${LEDGER_PATH}`);
      } catch (e) {
        console.log(`\nLedger append failed: ${e.message}`);
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error("bench.mjs error:", e.message);
    process.exit(1);
  });
}