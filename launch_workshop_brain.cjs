// launch_workshop_brain.cjs — starts the Workshop's llama.cpp brain from a preset in workshop_config.json (Day 2, Nov 20, 2026).
// The presets, llama-server's path and the address all come from the settings (Settings → Advanced on the page, or the
// file itself); workshop_launch_args.mjs turns a preset into the start line. If the brain is Ollama, LM Studio or another
// API, there is nothing to start here and this says so. No NVIDIA reading: nothing is picked automatically.
//   node launch_workshop_brain.cjs               the menu, with a 10-second automatic pick
//   node launch_workshop_brain.cjs --choice=L    that preset
//   node launch_workshop_brain.cjs --last        the last one started (last_brain_choice.txt), else the menu's pick
//   --if-configured (Start Vitreum.bat, Dec 5, 2026): "nothing to start" is not an error. With no llama.cpp preset yet (a
//   fresh install: the setup wizard makes one), a brain that is Ollama / LM Studio / an API, one already answering on its
//   port, or Enter for "start nothing", it says so and exits with code 2 (SKIPPED), so the launcher still opens the page
//   and does not hand the Lead a brain it didn't start. 0 = a brain was started here; 1 = a real failure.
const { execSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const http = require("http");
const { pathToFileURL } = require("url");

const LOG_FILE = path.join(__dirname, "last_brain_launch.log");
const LAST_CHOICE_FILE = path.join(__dirname, "last_brain_choice.txt");
const IF_CONFIGURED = process.argv.includes("--if-configured"), SKIPPED = 2;
// nothing to start: plain words, then exit 2 under --if-configured (0 without it, as before)
const skip = (msg) => { console.log(msg); process.exit(IF_CONFIGURED ? SKIPPED : 0); };
// is something already answering /health on this port? (1.5 s at most)
const answering = (port) => new Promise((res) => {
  const req = http.get({ host: "127.0.0.1", port, path: "/health", timeout: 1500 }, (r) => { r.resume(); res(r.statusCode === 200); });
  req.on("timeout", () => { req.destroy(); res(false); }); req.on("error", () => res(false));
});

function getGpuStatus() {
  try {
    const out = execSync("nvidia-smi --query-gpu=index,name,memory.used,memory.free --format=csv,noheader,nounits", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    return out.trim().split("\n").map((line) => {
      const [idx, name, used, free] = line.split(",").map((s) => s.trim());
      return { idx: Number(idx), name, usedGB: (Number(used) / 1024).toFixed(1), freeMB: Number(free), freeGB: (Number(free) / 1024).toFixed(1) };
    });
  } catch {
    // nvidia-smi is missing or not answering: say so, and guess nothing (it used to pretend two free 24 GB cards)
    return [];
  }
}

(async () => {
  const { CONFIG } = await import(pathToFileURL(path.join(__dirname, "workshop_config.mjs")).href);
  const { presetArgs, pickPreset } = await import(pathToFileURL(path.join(__dirname, "workshop_launch_args.mjs")).href);
  const be = CONFIG.backend;
  if (be.type !== "llamacpp") skip(`\nThe Workshop's brain is ${be.type} at ${be.baseUrl}${be.model ? " (" + be.model + ")" : ""}. There is nothing to start here: keep that server running yourself.`);
  const presets = be.presets;
  if (!presets.length) {
    if (IF_CONFIGURED) skip("\nNo brain is set up yet, so none is started. The page opens next: its setup wizard picks a model for this PC.");
    console.error("\nNo llama.cpp presets in workshop_config.json yet. Add one in the Workshop page: Settings → Advanced (or run the setup wizard)."); process.exit(1);
  }
  if (IF_CONFIGURED && await answering(new URL(be.baseUrl).port || "80")) skip(`\nA brain is already answering at ${be.baseUrl}; it is used as it is (and left running when the Lead stops).`);
  const SERVER = be.llamaServer || "llama-server";
  const gpus = getGpuStatus();
  const autoPick = pickPreset(presets, gpus, { selected: be.preset });

  console.log("\n=== WORKSHOP GPU & BRAIN SELECTOR ===");
  if (!gpus.length) console.log("  No NVIDIA GPU answered (nvidia-smi is missing or not working). Nothing is picked automatically.");
  for (const g of gpus) console.log(`  GPU ${g.idx}${CONFIG.gpuLabels[String(g.idx)] ? " [" + CONFIG.gpuLabels[String(g.idx)] + "]" : ""}: ${g.freeGB} GB free (${g.usedGB} GB in use)`);
  console.log("\nChoose how to launch:");
  for (const p of presets) console.log(`  [${p.key}] ${p.label || p.model}${p.key.toUpperCase() === String(be.preset).toUpperCase() ? "   (selected in Settings)" : ""}`);
  const keys = presets.map((p) => p.key.toUpperCase()), list = keys.join(", ");

  const cliChoiceArg = process.argv.find((a) => a.startsWith("--choice="));
  const useLast = process.argv.includes("--last");
  if (cliChoiceArg || useLast) {
    let picked = cliChoiceArg ? cliChoiceArg.slice(9).trim().toUpperCase() : "";
    if (!picked && useLast) { try { picked = fs.readFileSync(LAST_CHOICE_FILE, "utf8").trim().toUpperCase(); } catch {} }
    const p = (keys.includes(picked) && pickPreset(presets, gpus, { choice: picked })) || autoPick;
    if (p) start(p);
    else { console.error("\nNo NVIDIA GPU answered and no valid --choice was given, so no brain was started."); process.exit(1); }
  } else if (!autoPick) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`\nPress ${list} then Enter (or just Enter to start nothing): `, (ans) => {
      rl.close();
      const c = (ans || "").trim().toUpperCase();
      if (keys.includes(c)) start(pickPreset(presets, gpus, { choice: c }));
      else { console.log("No brain was started."); process.exit(IF_CONFIGURED ? SKIPPED : 1); }
    });
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const timer = setTimeout(() => { rl.close(); start(autoPick); }, 10000);
    rl.question(`\nPress ${list} then Enter (Auto-picking [${autoPick.key}] in 10 seconds): `, (ans) => {
      clearTimeout(timer); rl.close();
      const c = (ans || "").trim().toUpperCase();
      start((keys.includes(c) && pickPreset(presets, gpus, { choice: c })) || autoPick);
    });
  }

  function start(p) {
    try { fs.writeFileSync(LAST_CHOICE_FILE, p.key, "utf8"); } catch {}
    const { args, env } = presetArgs(be, p);
    const port = new URL(be.baseUrl).port || "80";
    console.log(`\nLoading ${p.label || p.model}${env.CUDA_VISIBLE_DEVICES ? " (GPU " + env.CUDA_VISIBLE_DEVICES + ")" : ""} from disk...`);
    const logFd = fs.openSync(LOG_FILE, "w");
    const child = spawn(SERVER, args, { env: { ...process.env, ...env }, stdio: ["ignore", logFd, logFd], detached: true, windowsHide: true });
    let done = false, giveUp = null;
    const finish = (code) => { if (done) return; done = true; clearInterval(waitHealth); clearTimeout(giveUp); try { fs.closeSync(logFd); } catch {} process.exit(code); };
    child.on("error", (e) => { console.error(`\nCould not start ${SERVER}: ${e.message}. Check backend.llamaServer in workshop_config.json.`); finish(1); });
    child.on("exit", (code) => {
      if (done) return;
      console.error(`\nBrain failed to start (exit code ${code}). Last log lines (${LOG_FILE}):\n`);
      try { console.error(fs.readFileSync(LOG_FILE, "utf8").trim().split(/\r?\n/).slice(-20).join("\n")); } catch {}
      finish(1);
    });
    // a llama-server that never answers (stalled on load) must not hold Start Vitreum.bat forever: 5 minutes, then it is
    // stopped (this one process, the one started here) and the log is named
    giveUp = setTimeout(() => {
      if (done) return;
      console.error(`\nThe brain did not answer on ${be.baseUrl} within 5 minutes, so it was stopped. See ${LOG_FILE} for what llama-server printed.`);
      try { child.kill(); } catch {}
      finish(1);
    }, 300000);
    const waitHealth = setInterval(() => {
      http.get(`http://127.0.0.1:${port}/health`, (res) => {
        if (res.statusCode === 200) { child.unref(); console.log(`Brain ready on ${be.baseUrl}${env.CUDA_VISIBLE_DEVICES ? " (GPU " + env.CUDA_VISIBLE_DEVICES + ")" : ""}!`); finish(0); }
      }).on("error", () => {});
    }, 1500);
  }
})().catch((e) => { console.error(e); process.exit(1); });
