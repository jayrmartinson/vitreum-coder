// workshop_launch_args.mjs — a llama.cpp preset from the settings -> the llama-server start line (Day 2, Nov 20, 2026).
// Part of the Workshop Lead. Used by launch_workshop_brain.cjs and checked by the self-test; it starts nothing itself.
// The address comes from backend.baseUrl (127.0.0.1 only), the rest from the preset:
//   model, ctx (-c), gpuLayers (-ngl, 99), flashAttn (-fa on/off), kvQuant (-ctk/-ctv), --jinja, each LoRA that is on
//   (--lora <path>, or --lora-scaled <path> <scale> when its scale is not 1), enableThinking (--chat-template-kwargs),
//   tensorSplit, nCpuMoe (--n-cpu-moe), sampling (--temp --top-p --top-k --min-p), then backend.serverArgs and extraArgs.
// gpus picks the cards (CUDA_VISIBLE_DEVICES, counted in PCI order like nvidia-smi).
const FLAG = { temp: "--temp", top_p: "--top-p", top_k: "--top-k", min_p: "--min-p", repeat_penalty: "--repeat-penalty", presence_penalty: "--presence-penalty" };

function presetArgs(backend, p) {
  const u = new URL(backend.baseUrl);
  const args = ["--host", u.hostname.replace(/^\[|\]$/g, ""), "--port", u.port || "80", "-m", p.model, "--alias", backend.model || "coder",
    "-ngl", String(p.gpuLayers ?? 99), "-c", String(p.ctx || 32768), "-fa", p.flashAttn === false ? "off" : "on"];
  if (p.kvQuant) args.push("-ctk", p.kvQuant, "-ctv", p.kvQuant);
  args.push("--jinja");
  for (const l of p.loras || []) {
    if (l.enabled === false) continue;
    if ((l.scale ?? 1) === 1) args.push("--lora", l.path); else args.push("--lora-scaled", l.path, String(l.scale));
  }
  if (p.enableThinking === true || p.enableThinking === false) args.push("--chat-template-kwargs", JSON.stringify({ enable_thinking: p.enableThinking }));
  if (p.tensorSplit) args.push("--tensor-split", p.tensorSplit);
  if (p.nCpuMoe > 0) args.push("--n-cpu-moe", String(p.nCpuMoe));
  for (const [k, flag] of Object.entries(FLAG)) if (p.sampling && typeof p.sampling[k] === "number") args.push(flag, String(p.sampling[k]));
  args.push(...(backend.serverArgs || []), ...(p.extraArgs || []));
  const env = { CUDA_DEVICE_ORDER: "PCI_BUS_ID" };
  if (p.gpus) env.CUDA_VISIBLE_DEVICES = p.gpus;
  return { args, env };
}

// which preset to start. An explicit key wins (--choice, or the one picked in Settings when the page starts the brain).
// Otherwise, with the cards' free memory known: the selected preset, then the others marked auto, the first whose cards
// each have at least minFreeMB free (one number for every card, or one per card in order); if none fits, the single-card
// auto preset on the card with the most free memory. No card readings: nothing is picked automatically.
function pickPreset(presets, gpus, { choice = "", selected = "" } = {}) {
  const find = (k) => presets.find((p) => p.key.toUpperCase() === String(k).toUpperCase());
  if (choice) return find(choice) || null;
  if (!gpus || !gpus.length) return null;
  const free = (i) => { const g = gpus.find((x) => x.idx === i); return g ? g.freeMB : -1; };
  const cards = (p) => (p.gpus ? p.gpus.split(",").map(Number) : gpus.map((g) => g.idx));
  const fits = (p) => cards(p).every((c, i) => free(c) >= (Array.isArray(p.minFreeMB) ? (p.minFreeMB[i] ?? p.minFreeMB[p.minFreeMB.length - 1]) : p.minFreeMB || 0));
  const sel = selected ? find(selected) : null;
  const order = [...(sel ? [sel] : []), ...presets.filter((p) => p !== sel && p.auto !== false)];
  const hit = order.find(fits);
  if (hit) return hit;
  const singles = presets.filter((p) => p.auto !== false && cards(p).length === 1);
  if (singles.length) return singles.reduce((a, b) => (free(cards(b)[0]) > free(cards(a)[0]) ? b : a));
  return sel || presets[0] || null;
}

export { presetArgs, pickPreset };
