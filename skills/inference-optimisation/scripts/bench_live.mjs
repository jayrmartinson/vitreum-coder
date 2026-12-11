// bench_live.mjs — live llama-server verification with VRAM spill detection.
// Pure Node.js ESM: node:child_process, node:net, node:fs. No npm packages.
import { spawn, execFileSync } from "node:child_process";
import net from "node:net";
import fs from "node:fs";

export function detectSpill({ freeMiB, livePp, benchPp512 }) {
  const reasons = [];
  if (Number.isFinite(freeMiB) && freeMiB < 512)
    reasons.push(`low free VRAM (${freeMiB} MiB < 512 MiB)`);
  if (livePp > 0 && benchPp512 > 0 && livePp < benchPp512 * 0.5)
    reasons.push(`prefill collapsed (${livePp} vs bench ${benchPp512} tok/s)`);
  return { spill: reasons.length > 0, reasons };
}

export function buildServerArgs({ port, modelPath, preset, winner, specDraftNMax }) {
  const args = [
    "--host", "127.0.0.1", "--port", String(port),
    "-m", String(modelPath),
    "-ngl", String(preset.gpuLayers ?? preset.ngl ?? 99), "-c", String(preset.ctx || 8192),
    "-fa", winner.fa ? "on" : "off",
    "-b", String(winner.b), "-ub", String(winner.ub), "--jinja",
  ];
  if (winner.kv) args.push("-ctk", String(winner.kv), "-ctv", String(winner.kv));
  if (typeof preset.gpus === "string" && preset.gpus.includes(",") && preset.tensorSplit)
    args.push("--split-mode", "layer", "--tensor-split", String(preset.tensorSplit));
  const loraPaths = Array.isArray(preset.loras)
    ? preset.loras.filter((l) => l && l.enabled && l.path).map((l) => String(l.path))
    : [];
  if (typeof preset.lora === "string" && preset.lora) loraPaths.push(preset.lora);
  for (const p of loraPaths) args.push("--lora", p);
  if (preset.mmproj && fs.existsSync(preset.mmproj)) args.push("--mmproj", preset.mmproj);
  // Preserve safe extraArgs; never duplicate flags we set ourselves.
  const safe = new Set(["-ot", "--override-tensor", "-lm", "--load-mode", "-lzm",
    "--lazy-mode", "-np", "--no-reasoning-preserve", "--reasoning-budget"]);
  const reserved = new Set(["-b", "-ub", "--spec-type", "--spec-draft-n-max"]);
  const boolFlags = new Set(["--no-reasoning-preserve"]);
  const extra = preset.extraArgs || [];
  for (let i = 0; i < extra.length; i++) {
    const flag = String(extra[i]);
    if (!safe.has(flag) || reserved.has(flag)) continue;
    args.push(flag);
    if (!boolFlags.has(flag) && i + 1 < extra.length) args.push(String(extra[++i]));
  }
  if (specDraftNMax > 0)
    args.push("--spec-type", "draft-mtp", "--spec-draft-n-max", String(specDraftNMax));
  return args;
}

export async function verifyLiveServer({ serverExe, modelPath, preset, winner, gguf, queryGpus }) {
  const getFreePort = () => new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
  // Kill ONLY the exact child PID — never taskkill /IM llama-server.exe.
  const killPid = (child) => {
    try { child.kill(); } catch { /* already gone */ }
    if (process.platform === "win32" && child.pid &&
        child.exitCode === null && child.signalCode === null) {
      try {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } catch { /* already exited */ }
    }
  };
  const benchPp512 = Number(winner && winner.pp) || Number(preset.benchPp512) || 0;
  const probe = async (base, body) => {
    const t0 = Date.now();
    const res = await fetch(`${base}/completion`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, temperature: 0, stream: false }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const wallMs = Date.now() - t0;
    const json = await res.json();
    const t = json.timings || {};
    return {
      pp: Number(t.prompt_per_second) || 0,
      tg: Number(t.predicted_per_second) || 0,
      ttftMs: wallMs,
    };
  };
  const runOneLive = async (specDraftNMax) => {
    const port = await getFreePort();
    const args = buildServerArgs({ port, modelPath, preset, winner, specDraftNMax });
    const env = { ...process.env };
    if (preset.gpus) env.CUDA_VISIBLE_DEVICES = String(preset.gpus);
    const child = spawn(serverExe, args, { env, stdio: "ignore" });
    const base = `http://127.0.0.1:${port}`;
    const rec = { specDraftNMax, port };
    try {
      const deadline = Date.now() + 90_000;
      let up = false;
      while (Date.now() < deadline) {
        try { const r = await fetch(`${base}/health`); if (r.ok) { up = true; break; } } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!up) return { ...rec, ok: false, error: "server not healthy within 90s" };
      const gpus = (await queryGpus()) || [];
      const targetIds = preset.gpus
        ? String(preset.gpus).split(",").map((s) => s.trim())
        : gpus.map((g) => String(g.index ?? ""));
      const picked = targetIds.length ? gpus.filter((g) => targetIds.includes(String(g.index))) : gpus;
      const usedMiB = picked.reduce((s, g) => s + (Number(g.usedMiB ?? (g.totalMiB - g.freeMiB)) || 0), 0);
      const freeList = picked.map((g) => g.freeMiB).filter((v) => Number.isFinite(v));
      const freeMiB = freeList.length ? Math.min(...freeList) : NaN;
      Object.assign(rec, { ok: true, usedMiB, freeMiB });
      const shortRes = await probe(base, { prompt: "Explain briefly what a transformer is.", n_predict: 128 });
      const medRes = await probe(base, { prompt: "the quick brown fox jumps over the lazy dog near the river bank. ".repeat(400), n_predict: 64 });
      Object.assign(rec, { tg: shortRes.tg, pp: medRes.pp, ttftMs: medRes.ttftMs });
      rec.spill = detectSpill({ freeMiB: rec.freeMiB, livePp: rec.pp, benchPp512 });
      return rec;
    } catch (e) {
      return { ...rec, ok: false, error: String((e && e.message) || e) };
    } finally {
      killPid(child);
    }
  };
  const hasLora = (Array.isArray(preset.loras) && preset.loras.some((l) => l && l.enabled && l.path))
    || (typeof preset.lora === "string" && !!preset.lora);
  const baseRun = await runOneLive(0);
  const mtpRuns = [];
  if (gguf && gguf.hasMtp && !hasLora && !baseRun.spill?.spill && baseRun.ok) {
    for (const n of [2, 3]) {
      const run = await runOneLive(n);
      mtpRuns.push(run);
      if (n === 2 && !(run.ok && !run.spill?.spill && run.tg > baseRun.tg * 1.10)) break;
    }
  }
  const good = mtpRuns
    .filter((r) => r.ok && !r.spill?.spill && r.tg > baseRun.tg * 1.05)
    .sort((a, b) => b.tg - a.tg)[0];
  const best = good || baseRun;
  return {
    ok: baseRun.ok === true,
    base: baseRun,
    mtpRuns,
    best,
    specType: good ? "draft-mtp" : "none",
    specDraftNMax: good ? good.specDraftNMax : 0,
    vramUsedMiB: baseRun.usedMiB ?? 0,
    freeMiB: Number.isFinite(baseRun.freeMiB) ? baseRun.freeMiB : 0,
    spill: baseRun.spill || { spill: false, reasons: [] },
  };
}