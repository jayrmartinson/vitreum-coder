// workshop_wizard_engine.mjs — the setup wizard's walkthrough helpers (Day 3B, Nov 20, 2026). Part of the Workshop Lead.
//   - the local engine: llama.cpp's own build for this PC, from the official ggml-org/llama.cpp GitHub releases only,
//     downloaded, checked (GitHub's sha256 when given), unpacked with the system's tar into <app>\bin\llama-cpp\
//   - Ollama and LM Studio: is the program on this PC, is its server answering, and what it has (never a raw
//     ECONNREFUSED: the page gets a state and shows the next step in plain words)
//   - starting Ollama's or LM Studio's server: two fixed commands (ollama serve / lms server start), the program found
//     here in its usual places, never a command or path from the page
//   - installing Ollama or LM Studio (Pass 4A): the PC's own package manager (winget on Windows, Homebrew on macOS) with
//     fixed words per program, shell: false, run as the one wizard job (live status, Cancel); nothing from the page
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from "node:fs";
import { execFile, spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { APP_DIR, DEFAULT_URLS, baseUrlFor, live } from "./workshop_config.mjs";
import { WizardError, findLlamaServer } from "./workshop_wizard_api.mjs";

const no = (msg, status = 400) => { throw new WizardError(msg, status); };
const RELEASES_API = "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10";
// an engine file must be exactly one of the official release assets
const ASSET_URL = /^https:\/\/github\.com\/ggml-org\/llama\.cpp\/releases\/download\/(b\d{3,6})\/((llama-b\d{3,6}-bin-[a-z0-9.-]+)|(cudart-llama-bin-win-cuda-[\d.]+-x64))\.(zip|tar\.gz)$/;
const GH_HOST = /^(github\.com|api\.github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com|[a-z0-9-]+\.githubusercontent\.com)$/i;
const ghHostOk = (u) => u.protocol === "https:" && GH_HOST.test(u.hostname);
const LINKS = { llamacpp: "https://github.com/ggml-org/llama.cpp/releases", ollama: "https://ollama.com/download", lmstudio: "https://lmstudio.ai/download" };
const checkEngineUrl = (url) => ASSET_URL.test(String(url));

// which build fits this PC, best first: Windows + NVIDIA -> CUDA 12.x with its cudart runtime zip (the widest driver
// support), then CUDA 13.x with its cudart, then Vulkan, then CPU; Windows otherwise -> Vulkan / CPU; macOS -> Apple
// Silicon or Intel; Linux -> Vulkan with a graphics card, CPU without. Each choice is all-or-nothing: a CUDA build
// without its matching cudart file is not a choice. Files GitHub still lists as uploading are not counted.
function choicesFor(release, { platform = process.platform, arch = process.arch, nvidia = false, urlOk = checkEngineUrl } = {}) {
  const list = (release?.assets || []).filter((a) => a && urlOk(a.browser_download_url) && (a.state === undefined || a.state === "uploaded"));
  const find = (re) => list.filter((a) => re.test(a.name)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const one = (build, re) => ({ build, assets: find(re).slice(-1) });
  if (platform === "win32" && arch === "arm64") return [one("Windows ARM (CPU)", /-bin-win-cpu-arm64\.zip$/)];
  if (platform === "win32") {
    const cuda = (v) => {
      for (const main of find(new RegExp(`^llama-b\\d+-bin-win-cuda-${v}\\.[\\d.]+-x64\\.zip$`)).reverse()) {
        const ver = main.name.match(/cuda-([\d.]+)-x64/)[1], rt = list.find((a) => a.name === `cudart-llama-bin-win-cuda-${ver}-x64.zip`);
        if (rt) return { build: `Windows · NVIDIA CUDA ${ver}`, assets: [main, rt] };
      }
      return { build: `Windows · NVIDIA CUDA ${v}.x`, assets: [] };
    };
    return [...(nvidia ? [cuda("12"), cuda("13")] : []), one("Windows · Vulkan (any graphics card)", /-bin-win-vulkan-x64\.zip$/), one("Windows · CPU", /-bin-win-cpu-x64\.zip$/)];
  }
  if (platform === "darwin") return [arch === "arm64" ? one("macOS · Apple Silicon", /-bin-macos-arm64\.(zip|tar\.gz)$/) : one("macOS · Intel", /-bin-macos-x64\.(zip|tar\.gz)$/)];
  if (platform === "linux") {
    const a = arch === "arm64" ? "arm64" : "x64";
    return [...(nvidia ? [one(`Linux · Vulkan (${a})`, new RegExp(`-bin-ubuntu-vulkan-${a}\\.(zip|tar\\.gz)$`))] : []), one(`Linux · CPU (${a})`, new RegExp(`-bin-ubuntu-${a}\\.(zip|tar\\.gz)$`))];
  }
  return [];
}
const asPlan = (release, c) => ({ build: c.build, tag: release?.tag_name || "", assets: c.assets.map((a) => ({ name: a.name, url: a.browser_download_url, size: Number(a.size) || 0, sha: String(a.digest || "").replace(/^sha256:/, "").toLowerCase() })) });
// GitHub's release list (newest first; llama.cpp marks every bNNNN build a prerelease, so /releases/latest finds none):
// skip drafts, then take the best kind of build that any listed release has complete, from the newest release that
// has it. A build still being uploaded simply lacks files and is passed over for the one before it.
function pickRelease(releases, opts = {}) {
  const list = (Array.isArray(releases) ? releases : [releases]).filter((r) => r && typeof r === "object" && r.draft !== true).slice(0, 30);
  const per = list.map((r) => choicesFor(r, opts));
  const kinds = Math.max(0, ...per.map((c) => c.length));
  for (let k = 0; k < kinds; k++) for (let i = 0; i < list.length; i++) if (per[i][k]?.assets.length) return asPlan(list[i], per[i][k]);
  return { build: per[0]?.[0]?.build || "", tag: "", assets: [] };
}
// one release (as before) or GitHub's whole list
const pickAssets = (release, opts) => pickRelease(release, opts);
// the llama-server program inside an unpacked folder (the zips keep it at the top or in build/bin)
function findServerIn(dir, depth = 4) {
  const exe = new Set(["llama-server.exe", "llama-server"]);
  let names = []; try { names = readdirSync(dir, { withFileTypes: true }); } catch { return ""; }
  for (const e of names) if (e.isFile() && exe.has(e.name.toLowerCase())) return path.join(dir, e.name);
  if (depth) for (const e of names) if (e.isDirectory()) { const f = findServerIn(path.join(dir, e.name), depth - 1); if (f) return f; }
  return "";
}
const untar = (file, dir, tar = "tar") => new Promise((res, rej) => execFile(tar, ["-xf", file, "-C", dir], { windowsHide: true, timeout: 300000 }, (e, so, se) => (e ? rej(new Error(`unpacking failed: ${String(se || e.message).trim().slice(0, 200)}`)) : res())));

// the install itself, as a job of the wizard's one-at-a-time runner (progress, Cancel)
// the staged engine into place (Dec 6, 2026): an older one is first moved aside to <target>.old-<time> (never deleted); if
// moving the new one in then fails, the older one goes back where it was before the error is passed on
function swapInEngine(stage, target, { rename = renameSync, exists = existsSync, now = Date.now } = {}) {
  let oldDir = "";
  if (exists(target)) { oldDir = `${target}.old-${now()}`; rename(target, oldDir); }
  try { rename(stage, target); }
  catch (e) { if (oldDir) { try { rename(oldDir, target); } catch {} } throw e; }
  return oldDir;
}
function installEngine(jobs, { appDir = APP_DIR, platform = process.platform, arch = process.arch, nvidia = false, api = RELEASES_API, urlOk = checkEngineUrl, hostOk = ghHostOk } = {}) {
  const binDir = path.join(appDir, "bin"), target = path.join(binDir, "llama-cpp");
  return jobs.start("custom", { kind: "engine", id: "llama.cpp", label: "llama.cpp" }, async (j, t) => {
    j.status = "asking GitHub for the newest builds";
    if (!hostOk(new URL(api))) no("refused a release list that is not GitHub's");
    const r = await t.fetchImpl(api, { headers: { Accept: "application/vnd.github+json", "User-Agent": "Vitreum-setup" }, signal: t.signal });
    if (!r.ok) no(`GitHub answered ${r.status}; try again in a minute`, 502);
    const plan = pickAssets(await r.json(), { platform, arch, nvidia, urlOk });
    if (!plan.assets.length) no("no official llama.cpp build matches this computer", 502);
    if (!plan.assets.every((a) => urlOk(a.url))) no("refused a download that is not an official llama.cpp release file", 400);
    Object.assign(j, { build: plan.build, tag: plan.tag, total: plan.assets.reduce((s, a) => s + a.size, 0) });
    const stage = path.join(binDir, `.llama-cpp-new-${Date.now()}`), files = [];
    mkdirSync(stage, { recursive: true });
    try {
      for (const a of plan.assets) {
        j.status = `downloading ${a.name}`;
        const file = path.join(binDir, a.name), part = file + ".part";
        try { if (existsSync(part)) unlinkSync(part); } catch {}
        const { r: res } = await t.open(a.url, hostOk, "GitHub");
        const ref = {}, got = await t.streamTo(res, part, j, ref).catch((e) => { try { ref.out?.destroy(); unlinkSync(part); } catch {} throw e; });
        if (a.size && got.bytes !== a.size) { unlinkSync(part); no(`the download of ${a.name} stopped early`, 502); }
        if (a.sha && got.sha !== a.sha) { unlinkSync(part); no(`${a.name}'s checksum does not match GitHub's; it was removed`, 502); }
        files.push(part);
      }
      j.status = "unpacking";
      for (const f of files) await untar(f, stage);
      const exe = findServerIn(stage);
      if (!exe) no("the download did not contain llama-server", 502);
      if (platform !== "win32") try { chmodSync(exe, 0o755); } catch {}
      swapInEngine(stage, target);                                                // an older engine is kept, never deleted
      j.path = path.join(target, path.relative(stage, exe));
      j.status = "installed";
    } finally {
      for (const f of files) try { unlinkSync(f); } catch {}
      try { if (existsSync(stage)) rmSync(stage, { recursive: true, force: true }); } catch {}
    }
  });
}

// ---- Ollama and LM Studio on this PC ----
function which(names, env = process.env, isWin = process.platform === "win32") {
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 80)) for (const n of names) { if (!d) continue; const f = path.join(d, n); try { if (statSync(f).isFile()) return f; } catch {} }
  return "";
}
function detectService(name, { env = process.env, platform = process.platform, home = os.homedir(), exists = existsSync } = {}) {
  const isWin = platform === "win32", la = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const first = (list) => list.find((f) => { try { return f && exists(f); } catch { return false; } }) || "";
  if (name === "ollama") {
    const cli = first(isWin ? [path.join(la, "Programs", "Ollama", "ollama.exe")] : ["/usr/local/bin/ollama", "/opt/homebrew/bin/ollama", "/usr/bin/ollama", "/Applications/Ollama.app/Contents/Resources/ollama"]) || which(isWin ? ["ollama.exe"] : ["ollama"], env, isWin);
    return { installed: !!cli, cli };
  }
  if (name === "lmstudio") {
    const cli = first([path.join(home, ".lmstudio", "bin", isWin ? "lms.exe" : "lms"), path.join(home, ".cache", "lm-studio", "bin", isWin ? "lms.exe" : "lms")]) || which(isWin ? ["lms.exe"] : ["lms"], env, isWin);
    const app = first(isWin ? [path.join(la, "Programs", "LM Studio", "LM Studio.exe"), path.join(la, "Programs", "lm-studio", "LM Studio.exe")] : ["/Applications/LM Studio.app", path.join(home, "Applications", "LM Studio.app")]);
    return { installed: !!(cli || app), cli, app };
  }
  no("unknown service");
}
// the state of one backend, for the wizard's guide: { state: "missing" | "stopped" | "running", ... }
async function backendStatus(type, baseUrl, { detect = detectService, fetchImpl = fetch, findServer = findLlamaServer, manager = findManager } = {}) {
  if (type === "llamacpp") {
    const s = findServer("");
    let running = false; try { running = (await fetchImpl(`${new URL(baseUrlFor("llamacpp", baseUrl || DEFAULT_URLS.llamacpp)).origin}/health`, { signal: AbortSignal.timeout(1500) })).ok; } catch {}
    return { type, state: s.found ? (running ? "running" : "ready") : "missing", engine: s.found ? s.path : "", running, link: LINKS.llamacpp };
  }
  if (type !== "ollama" && type !== "lmstudio") return { type, state: "n/a" };
  const d = detect(type);
  const u = new URL(baseUrlFor(type, baseUrl || DEFAULT_URLS[type]));
  let running = false, models = [];
  try {
    const r = await fetchImpl(type === "ollama" ? `${u.origin}/api/tags` : `${u.origin}/v1/models`, { signal: AbortSignal.timeout(2500) });
    running = r.ok; const j = await r.json().catch(() => ({}));
    models = type === "ollama" ? (j.models || []).map((m) => m.name || m.model) : (j.data || []).map((m) => m.id);
  } catch {}
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  const pm = d.installed || running ? "" : manager();                        // winget / brew, only asked for when it would help
  return { type, state: running ? "running" : d.installed ? "stopped" : "missing", installed: d.installed, canStart: !running && local && !!d.cli,
    canInstall: !!pm, installer: pm ? pm.split(/[\\/]/).pop().replace(/\.exe$/i, "") : "", running, models: models.slice(0, 200).map(String), link: LINKS[type] };
}
// the only two programs the wizard may start, with fixed words
const SERVICES = Object.freeze({ ollama: ["serve"], lmstudio: ["server", "start"] });
function startService(name, { detect = detectService, spawnImpl = spawn } = {}) {
  if (!Object.hasOwn(SERVICES, name)) no("Only Ollama's or LM Studio's own server can be started here.");
  const d = detect(name);
  if (!d.cli) no(name === "ollama" ? "Ollama was not found on this PC." : "LM Studio's command-line helper (lms) was not found; start the server in LM Studio instead.");
  const child = spawnImpl(d.cli, [...SERVICES[name]], { detached: true, stdio: "ignore", windowsHide: true });
  child.on?.("error", () => {}); child.unref?.();
  return { started: true, service: name, program: path.basename(d.cli) };
}

// ---- installing Ollama or LM Studio here (Pass 4A) ----
// the PC's own package manager, with these words and no others: nothing from the page reaches the command line
const INSTALLS = Object.freeze({
  win32: Object.freeze({ manager: "winget", ollama: Object.freeze(["install", "-e", "--id", "Ollama.Ollama", "--accept-source-agreements", "--accept-package-agreements"]),
    lmstudio: Object.freeze(["install", "-e", "--id", "ElementLabs.LMStudio", "--accept-source-agreements", "--accept-package-agreements"]) }),
  darwin: Object.freeze({ manager: "brew", ollama: Object.freeze(["install", "--cask", "ollama"]), lmstudio: Object.freeze(["install", "--cask", "lm-studio"]) }),
});
const hasFile = (f) => { try { lstatSync(f); return true; } catch { return false; } };   // lstat: winget is an app alias (a reparse point)
// winget (Windows) or brew (macOS): its usual places, then PATH; "" when there is none
function findManager({ platform = process.platform, env = process.env, home = os.homedir(), present = hasFile } = {}) {
  if (!Object.hasOwn(INSTALLS, platform)) return "";
  const isWin = platform === "win32", P = isWin ? path.win32 : path.posix, exe = isWin ? "winget.exe" : "brew";
  const spots = isWin ? [P.join(env.LOCALAPPDATA || P.join(home, "AppData", "Local"), "Microsoft", "WindowsApps", exe)] : ["/opt/homebrew/bin/brew", "/usr/local/bin/brew", "/home/linuxbrew/.linuxbrew/bin/brew"];
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 80)) if (d && P.isAbsolute(d)) spots.push(P.join(d, exe));
  return spots.find((f) => { try { return present(f); } catch { return false; } }) || "";
}
const ALREADY = /already installed|no (available )?upgrade found|no newer package versions/i;
const plain = (line) => String(line).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[\u2580-\u259f\u25a0-\u25ff#=]{3,}/g, " ").replace(/\s+/g, " ").trim();
function killTree(child) {
  try { if (process.platform === "win32" && child.pid) execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {}); else child.kill("SIGTERM"); } catch {}
}
function installService(jobs, service, { platform = process.platform, manager, spawnImpl = spawn, kill = killTree } = {}) {
  if (typeof service !== "string" || !Object.hasOwn(SERVICES, service)) no("Only Ollama or LM Studio can be installed here.");
  const plan = Object.hasOwn(INSTALLS, platform) ? INSTALLS[platform] : null, prog = manager === undefined ? findManager({ platform }) : manager;
  if (!plan || !prog) no(platform === "win32" ? "winget was not found on this PC; use the download page instead." : platform === "darwin" ? "Homebrew (brew) was not found on this PC; use the download page instead." : "Installing from here works on Windows (winget) and macOS (Homebrew); use the download page instead.", 409);
  const args = [...plan[service]], label = service === "ollama" ? "Ollama" : "LM Studio";
  return jobs.start("custom", { kind: "service", id: service, label, manager: plan.manager, status: `asking ${plan.manager}…` }, (j, { signal }) => new Promise((resolve, reject) => {
    const child = spawnImpl(prog, args, { shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let tail = "", buf = "", settled = false, last = { t: Date.now(), b: 0 };
    const unit = { KB: 1024, MB: 1048576, GB: 1073741824 };
    const line = (raw) => {
      const s = plain(raw); if (!s || /^[-\\|/ ]+$/.test(s)) return;               // winget's spinner
      tail = (tail + "\n" + s).slice(-800);
      const m = s.match(/([\d.]+)\s*(KB|MB|GB)\s*\/\s*([\d.]+)\s*(KB|MB|GB)/i);
      if (m) {
        j.bytes = Math.round(+m[1] * unit[m[2].toUpperCase()]); j.total = Math.round(+m[3] * unit[m[4].toUpperCase()]);
        const now = Date.now(); if (now - last.t >= 1000) { j.mbps = Math.round(((j.bytes - last.b) / 1048576 / ((now - last.t) / 1000)) * 10) / 10; last = { t: now, b: j.bytes }; }
        j.status = "downloading"; return;
      }
      j.status = s.slice(0, 120);
    };
    const feed = (d) => { buf += String(d); const parts = buf.split(/[\r\n]+/); buf = parts.pop(); parts.forEach(line); if (buf.length > 400) { line(buf); buf = ""; } };
    child.stdout?.on("data", feed); child.stderr?.on("data", feed);
    const stop = () => kill(child);
    signal.addEventListener("abort", stop, { once: true });
    const end = (fn) => { if (settled) return; settled = true; signal.removeEventListener("abort", stop); fn(); };
    child.on("error", (e) => end(() => reject(new Error(`${plan.manager} could not be started: ${e.message}`))));
    child.on("close", (code) => end(() => {
      if (buf) line(buf);
      if (signal.aborted) return reject(new Error("cancelled"));
      if (code === 0 || ALREADY.test(tail)) { j.status = "installed"; j.mbps = 0; return resolve(); }
      reject(new Error(`${plan.manager} stopped (code ${code})${tail ? ": " + tail.split("\n").pop().slice(0, 160) : ""}`));
    }));
  }));
}

export { ASSET_URL, INSTALLS, LINKS, RELEASES_API, SERVICES, backendStatus, swapInEngine, findManager, installService, checkEngineUrl, detectService, findServerIn, ghHostOk, installEngine, pickAssets, pickRelease, startService };
