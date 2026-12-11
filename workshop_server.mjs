// workshop_server.mjs — 7. GPUs and stopping/starting the brain, and 10. the server: routes, assets, fonts
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import http from "node:http";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { execFile, execFileSync, spawn } from "node:child_process";
import { ARCHIVE, BRAIN, BRAIN_OWNED, BRAIN_PORT, CONFIG, IS_WIN, PORT, SESSIONS, TOKEN, W, WORKSHOP } from "./workshop_consts.mjs";
import { LIB, lib, recallAvailable } from "./workshop_helpers.mjs";
import { probeSandbox, sandboxNote } from "./workshop_tools.mjs";
import { brainInfo } from "./workshop_coder.mjs";
import { readThread, saveThread } from "./workshop_run.mjs";
import { undoTurnSnapshot } from "./workshop_snapshots.mjs";
import { LABELS, getHarness } from "./workshop_harness.mjs";
import { DELETED_THREADS, deleteThread, listThreads, pinThread, renameThread } from "./workshop_threads.mjs";
import { renderPage } from "./workshop_page.mjs";
import { APP_DIR, FENCE, live, needsSetup } from "./workshop_config.mjs";
import { label, ollamaLoad } from "./workshop_backends.mjs";
import { settingsRoute } from "./workshop_settings_api.mjs";
import { wizardRoute } from "./workshop_wizard_api.mjs";
import { cardsApi, readCapped } from "./workshop_cards.mjs";
import { loadLocale, safeJson } from "./workshop_i18n.mjs";
import { createMemoryKeeper } from "./workshop_memory_keeper.mjs";
import { FenceError, fence, rel } from "./workshop_fence.mjs";
import { BrowseError, browse } from "./workshop_wizard_browse.mjs";
import { pinBrowse } from "./workshop_pin_browse.mjs";
import { EngineUpdateError, applyEngineUpdate, checkEngineUpdate } from "./workshop_engine_update.mjs";
import { readRaw, saveConfig } from "./workshop_config_store.mjs";
import { profilesForPage, swapBrainProfile } from "./workshop_brain_profiles.mjs";
import { pageSkin, skinRoute } from "./workshop_skins.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { keeperOptsFor, projectPageVars, projectsRoute } from "./workshop_projects_api.mjs";
import { handlePreviewApi, handlePreviewStatic } from "./workshop_preview.mjs";   // Live Preview (v1.2)
import { tryHandleGpuProcs } from "./workshop_gpu_procs.mjs";                       // GPU Process Inspector (v1.2)

let active = null, benchBusy = false, engineBusy = false, swapBusy = false;   // swapBusy: a Brain Profile swap is under way (Dec 5, 2026)
let keeper = null;
// ======================================================================================================================
// 7. GPUs, STOPPING THE BRAIN
// ======================================================================================================================
let gpuCache = { t: 0, v: [] };
// temperature and load came with Day 3A (the clean looks show them); "[N/A]" from a card that can't say becomes null
const SMI_FIELDS = "index,name,memory.used,memory.free,memory.total,temperature.gpu,utilization.gpu";
const smiNum = (x) => (/^-?\d+(\.\d+)?$/.test(String(x)) ? +x : null);
function smiRows(text, labels = {}) {
  return String(text).trim().split(/\r?\n/).filter((l) => l.trim()).map((l) => { const [i, name, used, free, total, temp, util] = l.split(",").map((x) => x.trim());
    return { idx: +i, name, used: +used, free: +free, total: +total, temp: smiNum(temp), util: smiNum(util), slot: labels[String(+i)] || "" }; });
}
function gpus() {
  if (Date.now() - gpuCache.t < 2500) return Promise.resolve(gpuCache.v);
  return new Promise((r) => execFile("nvidia-smi", ["--query-gpu=" + SMI_FIELDS, "--format=csv,noheader,nounits"], { timeout: 4000, windowsHide: true }, (err, so) => {
    const v = err ? [] : smiRows(so, live().gpuLabels);
    gpuCache = { t: Date.now(), v }; r(v);
  }));
}
function listenersOn(port, out) {
  const pids = new Set();
  for (const line of String(out).split(/\r?\n/)) {
    const m = line.match(/^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)/i);
    if (m && +m[1] === port && +m[2] !== process.pid && +m[2] > 0) pids.add(+m[2]);
  }
  return [...pids];
}
function stopPortSync(port) {
  if (!IS_WIN) return [];
  try {
    const pids = listenersOn(port, execFileSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", windowsHide: true, timeout: 5000 }));
    for (const pid of pids) { try { execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 5000 }); } catch {} }
    return pids;
  } catch { return []; }
}
let lastStartAt = 0;
// Mutable ownership flag: starts from BRAIN_OWNED (--brain-owned) and flips to true in startBrain once this Lead
// process spawns its own llama.cpp server, so shutdown/exit can stop whatever we started, by PID only.
let brainOwned = BRAIN_OWNED;
// Which port to stop on exit: the current llamacpp backend's port when there is one, else the default brain port.
function ownedBrainPort() {
  const b = live().backend;
  if (b?.type === "llamacpp") return label(b).port || BRAIN_PORT;
  return BRAIN_PORT;
}
// Pure helper (exported for unit tests): should shutdown/exit stop a backend on its port? Only when this process owns
// a llama.cpp brain; Ollama and external API backends are never stopped here.
function shouldStopOnExit(owned, backend) { return !!owned && (!backend || backend.type === "llamacpp"); }
// Stop / Start follow the kind of brain (Day 2): llama.cpp is stopped by its port and started through the launcher with
// the preset picked in Settings; Ollama's model is unloaded (keep_alive: 0) or loaded; LM Studio and other APIs are not
// started or stopped by the Workshop, and the answer says so.
async function stopBrainAndLibrarian() {
  lastStartAt = 0;
  keeper?.yieldNow("brain stopped");
  active?.ac.abort();
  try { (await lib()).stopLibrarian(); } catch {}
  const b = live().backend, l = label(b);
  if (b.type === "llamacpp") return { stopped: stopPortSync(l.port), backend: l };
  if (b.type === "ollama") { try { await ollamaLoad(b, true); return { stopped: [b.model], unloaded: true, backend: l }; } catch (e) { return { stopped: [], note: e.message, backend: l }; } }
  return { stopped: [], note: "not started or stopped by the Workshop", backend: l };
}
// is the Workshop's own llama.cpp brain up? (something listening on its port, or its /health answering); asked only by
// the llama.cpp update in Settings → Advanced
function brainPortPids(port) {
  if (!IS_WIN) return Promise.resolve([]);
  return new Promise((r) => execFile("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", windowsHide: true, timeout: 5000 }, (err, so) => r(err ? [] : listenersOn(port, so))));
}
async function brainRunning() {
  const b = live().backend;
  if (b.type !== "llamacpp") return false;
  if ((await brainPortPids(label(b).port)).length) return true;
  try { const i = await brainInfo(); return !!(i.ok || i.loading); } catch { return false; }
}
async function startBrain(choiceOverride) {
  if (Date.now() - lastStartAt < 15000) return { started: true, alreadyStarting: true };
  const b = live().backend;
  if (b.type === "ollama") { lastStartAt = Date.now(); ollamaLoad(b).catch(() => {}); return { started: true, loading: b.model }; }
  if (b.type !== "llamacpp") return { started: false, note: "not started or stopped by the Workshop" };
  lastStartAt = Date.now();
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const launcher = path.join(dir, "launch_workshop_brain.cjs");
  if (!existsSync(launcher)) { lastStartAt = 0; throw new Error("launch_workshop_brain.cjs not found"); }
  const pick = (typeof choiceOverride === "string" && choiceOverride.trim()) ? choiceOverride.trim() : b.preset;
  const child = spawn(process.execPath, [launcher, pick ? `--choice=${pick}` : "--last"], { cwd: dir, stdio: "ignore", detached: process.platform !== "win32", windowsHide: true });
  child.unref();
  brainOwned = true; // any llama.cpp server we spawn here is owned by this Lead process and stopped on exit
  return { started: true, pid: child.pid };
}

// ======================================================================================================================
// 10. THE SERVER
// ======================================================================================================================
function readBody(req, limit = 1048576) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(new Error("too big")); req.destroy(); } else parts.push(c); });
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}
// fonts: installed ones are used first; Google Fonts files dropped into <app>\fonts\ (names as they
// come in the download) are served from here, so the page never reaches out to the internet
const FONT_FILES = [["Instrument Serif", "normal", "400", "InstrumentSerif-Regular.ttf"], ["Instrument Serif", "italic", "400", "InstrumentSerif-Italic.ttf"],
  ["Geist", "normal", "100 900", "Geist-VariableFont_wght.ttf"], ["Geist Mono", "normal", "100 900", "GeistMono-VariableFont_wght.ttf"]];
function fontFaces() {
  return FONT_FILES.map(([fam, style, weight, file]) => {
    const local = `local("${fam}${style === "italic" ? " Italic" : ""}")`;
    const url = existsSync(path.join(APP_DIR, "fonts", file)) ? `, url(/fonts/${file}) format("truetype")` : "";
    return `@font-face{font-family:"${fam}";font-style:${style};font-weight:${weight};src:${local}${url}}`;
  }).join("\n");
}
// The page's own pictures (<app>\assets\): one read-only door. Only a plain file name ending in .png, .webp,
// .jpg or .jpeg gets through: no folders, no "..", no slashes, nothing that is not a regular file. The name is checked
// before the disk is touched. (dir and join are swapped for a throwaway folder by the self-test.)
const ASSET_TYPES = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };
function assetFor(pathname, dir = path.join(APP_DIR, "assets"), join = path.join) {     // the app's own folder
  let name;
  try { name = decodeURIComponent(String(pathname).slice("/assets/".length)); } catch { return null; }
  if (!/^[A-Za-z0-9][\w.-]{0,80}\.(?:png|webp|jpe?g)$/i.test(name) || name.includes("..")) return null;
  try {
    const f = join(dir, name);
    if (!lstatSync(f).isFile()) return null;                                      // a folder or a link is not a picture
    return { type: ASSET_TYPES[path.extname(name).toLowerCase()], body: readFileSync(f) };
  } catch { return null; }
}
// the words for the page in the settings' language, plus the few values its messages fill in
// (read again for every page, so a language picked in Settings shows on the next load; the brain's name and port follow
// the brain picked in Settings)
const pageI18n = () => { const c = live(), loc = loadLocale(c.language), l = label(c.backend);
  return safeJson({ lang: loc.lang, dict: loc.dict, vars: { brainPort: l.port, brainLine: l.line, leadPort: PORT, cardsFile: `${c.folders.app}\\prompt_cards.json`, firstRun: needsSetup(),
    desk: FENCE.companions.size > 0, recall: recallAvailable(), sessions: activeProject().sessionsDir + "\\", deletedThreads: DELETED_THREADS, harness: { type: c.harness.type, label: LABELS[c.harness.type] || c.harness.type, external: c.harness.type !== "builtin" }, ...projectPageVars() } }); };
// Multi-Project Workspaces (Dec 7, 2026): a project switch restarts the memory keeper on that project's folders
function restartKeeper() { try { keeper?.stop(); } catch {} keeper = createMemoryKeeper({ isBusy: () => !!active, ...keeperOptsFor() }); keeper.start(); }
function startServer() {
  keeper = createMemoryKeeper({ isBusy: () => !!active });
  keeper.start();
  const server = http.createServer(async (req, res) => {
    const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };
    try {
      const host = String(req.headers.host || "").toLowerCase();
      if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) { res.writeHead(403); return res.end("The Workshop Lead only answers on this PC."); }
      const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
      if (req.method === "GET" && (u.pathname === "/" || u.pathname === "/index.html")) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; img-src 'self' data:; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
        // a skin pack that is gone or fails its checks gives skin "" (the built-in look), never an error
        { const c = live(), sk = pageSkin(c.skin); return res.end(renderPage({ token: TOKEN, fonts: fontFaces(), workspaceName: c.workspaceName, appName: c.appName, theme: c.theme, palette: c.customPalette, i18n: pageI18n(), skin: sk.skin, skinCss: sk.skinCss, visualDiffs: c.visualDiffs })); }
      }
      if (req.method === "GET" && u.pathname.startsWith("/fonts/")) {          // optional local fonts (<app>\fonts\)
        let name;
        try { name = decodeURIComponent(u.pathname.slice(7)); } catch { res.writeHead(400); return res.end("Bad request"); }
        const f = path.join(APP_DIR, "fonts", name);
        if (!/^[\w.-]+\.(woff2|woff|ttf|otf)$/i.test(name) || name.includes("..") || !existsSync(f)) { res.writeHead(404); return res.end(); }
        const type = { ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" }[W.extname(name).toLowerCase()];
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "max-age=86400" });
        return res.end(readFileSync(f));
      }
      if (req.method === "GET" && u.pathname.startsWith("/assets/")) {         // the page's pictures (<app>\assets\), read-only
        const a = assetFor(u.pathname);
        if (!a) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "Content-Type": a.type, "Cache-Control": "max-age=3600", "X-Content-Type-Options": "nosniff" });
        return res.end(a.body);
      }
      if (skinRoute(req, res, u)) return;                                      // a skin pack's pictures (<app>\skins\<id>\), read-only, nosniff
      if (await handlePreviewStatic(req, res, u)) return;                      // /preview/*: the active project's files, sandboxed (no token)
      if (!u.pathname.startsWith("/api/")) { res.writeHead(404); return res.end("Not found"); }
      // a browser says which page sent a request: only this page, on this port, may call the API (any other site: 403)
      const origin = req.headers.origin;
      if (origin !== undefined && origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`) return json(403, { error: "Only the Workshop Lead's own page may use it." });
      if (req.headers["x-lead-token"] !== TOKEN) return json(403, { error: "Missing or wrong page token (reload the page)." });

      if (req.method === "GET" && u.pathname === "/api/status") {
        const [brain, g] = await Promise.all([brainInfo(), gpus()]);
        const b = live().backend, pr = profilesForPage(live(), brain);         // Brain Profiles: secret-free; the active one follows the live brain's model
        return json(200, { brain, gpus: g, sandbox: sandboxNote, running: !!active, backend: label(b), preset: b.preset,
          presets: b.type === "llamacpp" ? b.presets.map((p) => ({ key: p.key, label: p.label })) : [], memory: keeper ? keeper.status() : null,
          profiles: pr.profiles, activeProfile: pr.activeProfile, swapping: swapBusy });
      }
      if (req.method === "GET" && u.pathname === "/api/sessions") return json(200, listThreads());
      if (req.method === "GET" && u.pathname === "/api/bench-ledger") {         // bench ledger history: last 10 valid rows, newest first
        let entries = [];
        try { entries = readFileSync(path.join(WORKSHOP, "bench_ledger.jsonl"), "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).slice(-10).reverse(); } catch {}
        return json(200, { ok: true, entries });
      }
      if (req.method === "GET" && u.pathname === "/api/session") {
        let t; try { t = readThread(u.searchParams.get("id")); } catch (e) { return json(404, { error: e.message }); }
        const { messages, ...shown } = t;                                     // the Coder's raw conversation stays on disk
        return json(200, shown);
      }
      if (req.method === "POST" && ["/api/session/rename", "/api/session/delete", "/api/session/pin"].includes(u.pathname)) {
        let b; try { b = JSON.parse(await readBody(req, 65536)); } catch { return json(400, { error: "bad request" }); }
        if (active && active.threadId === b.id) return json(409, { error: "That thread is running right now; stop it first." });
        try {
          if (u.pathname.endsWith("/rename")) return json(200, { title: renameThread(b.id, b.title) });
          if (u.pathname.endsWith("/pin")) return json(200, { pinned: pinThread(b.id, b.pinned === true) });
          return json(200, { movedTo: deleteThread(b.id) });
        } catch (e) { return json(400, { error: e.message }); }
      }
      // Rewind (Dec 5, 2026; workshop_snapshots.mjs): Undo Last Turn puts back the files the thread's latest turn changed.
      // Never while a task runs; a file changed since the turn is a conflict (409) unless the page sends force: true
      if (req.method === "POST" && u.pathname === "/api/session/undo") {
        if (active) return json(409, { error: "A task is running right now; wait for it to finish (or stop it) before undoing." });
        let b; try { b = JSON.parse(await readBody(req, 4096)); } catch { return json(400, { error: "bad request" }); }
        if (!b || typeof b !== "object" || typeof b.id !== "string" || !Number.isInteger(b.turn)) return json(400, { error: "bad request" });
        let t; try { t = readThread(b.id); } catch (e) { return json(404, { error: e.message }); }
        try {
          const r = await undoTurnSnapshot(t, b.turn, { force: b.force === true, save: saveThread });
          const { status, ...body } = r;
          return json(r.ok ? 200 : status || 400, body);
        } catch (e) { return json(500, { error: e.message }); }
      }
      // Pin a file → Browse… (Nov 23, 2026; workshop_pin_browse.mjs): the computer's own picker, then the same fence check
      // (and the same Desk rule) a turn applies to its pins; nothing is pinned here, the page adds what comes back
      if (req.method === "POST" && u.pathname === "/api/pin/browse") {
        let b; try { b = JSON.parse(await readBody(req, 65536)); } catch { return json(400, { error: "bad request" }); }
        const allowDesk = b && b.allowDesk === true && FENCE.companions.size > 0 && !getHarness(live()).isExternal;
        try { return json(200, await pinBrowse(b, { browse, fence, rel, FenceError, root: FENCE.root, allowDesk })); }
        catch (e) { return json(e instanceof BrowseError ? e.status : 500, { error: e.message }); }
      }
      if (u.pathname === "/api/cards") {                                       // the prompt cards, on disk (workshop_cards.mjs)
        const r = cardsApi(req.method, req.method === "PUT" ? await readCapped(req) : "");
        return json(r.status, r.body);
      }
      // while a Brain Profile swap stops, saves and starts, nothing else may start, stop or swap the brain's files
      if (swapBusy && req.method === "POST" && ["/api/run", "/api/run-bench", "/api/start-brain", "/api/stop-brain", "/api/engine/update"].includes(u.pathname)) return json(409, { error: "The brain is being switched to another profile; wait a moment." });
      // Brain Profiles (Dec 5, 2026; workshop_brain_profiles.mjs): a click in the LCD's list. Refused (409) while a task, a
      // benchmark, a llama.cpp update or another swap runs; 404 for a profile that isn't there (nothing stopped). Stops only
      // the Workshop's own brain (stopBrainAndLibrarian: its own port's PID), saves through saveConfig, then starts llama.cpp
      // with the profile's preset; Ollama, LM Studio and custom APIs are not started here
      if (req.method === "POST" && u.pathname === "/api/brain/swap") {
        let b; try { b = JSON.parse(await readBody(req, 4096)); } catch { return json(400, { error: "bad request" }); }
        if (!b || typeof b !== "object" || typeof b.id !== "string") return json(400, { error: "bad request" });
        if (swapBusy) return json(409, { error: "The brain is already being switched." });
        swapBusy = true;
        try {
          const r = await swapBrainProfile({ profileId: b.id, readCfg: () => readRaw(), saveCfg: (patch) => saveConfig(patch), stopBrain: stopBrainAndLibrarian, startBrain,
            isBusy: () => !!active || benchBusy || engineBusy, isBrainRunning: brainRunning, settleMs: 2000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
          const { status, ...body } = r;
          return json(status || (r.ok ? 200 : 500), body);
        } catch (e) { return json(500, { error: e.message }); }
        finally { swapBusy = false; }
      }
      // llama.cpp update (Dec 5, 2026; workshop_engine_update.mjs): only when the person clicks in Settings → Advanced, never
      // on start or on a timer. Check asks GitHub's official release list; Update refuses while a task or benchmark runs
      // (409), stops only the Workshop's own brain (its port) if it runs, archives the old engine folder, swaps, verifies,
      // and puts the old one back if the new llama-server does not answer --version
      if (req.method === "POST" && (u.pathname === "/api/engine/check" || u.pathname === "/api/engine/update")) {
        try { await readBody(req, 4096); } catch { return json(400, { error: "bad request" }); }
        if (u.pathname === "/api/engine/update" && (active || benchBusy)) return json(409, { error: "A task or benchmark is running; wait for it to finish (or stop it) before updating llama.cpp." });
        if (engineBusy) return json(409, { error: "llama.cpp is already being updated." });
        const be = live().backend, g = await gpus();
        const common = { serverPath: be.llamaServer || "", nvidia: g.length > 0, appDir: APP_DIR, root: FENCE.root, archiveDir: ARCHIVE, fence: FENCE };
        try {
          if (u.pathname === "/api/engine/check") return json(200, { ...(await checkEngineUpdate(common)), brainRunning: await brainRunning() });
          engineBusy = true;
          return json(200, await applyEngineUpdate({ ...common, isTaskActive: () => !!active || benchBusy, isBrainRunning: brainRunning, stopBrain: stopBrainAndLibrarian,
            saveServerPath: (p) => saveConfig({ backend: { llamaServer: p } }) }));
        } catch (e) { return json(e instanceof EngineUpdateError ? e.status : 500, { error: e.message, ...(e.rolledBack !== undefined ? { rolledBack: e.rolledBack } : {}), ...(e.archivedTo ? { archivedTo: e.archivedTo } : {}) }); }
        finally { if (u.pathname === "/api/engine/update") engineBusy = false; }
      }
      // no task, benchmark or brain start while the engine's files are being swapped
      if (engineBusy && req.method === "POST" && ["/api/run", "/api/run-bench", "/api/start-brain"].includes(u.pathname)) return json(409, { error: "llama.cpp is being updated; wait for it to finish." });
      if (req.method === "POST" && u.pathname === "/api/stop") { active?.ac.abort(); return json(200, { ok: true }); }
      if (req.method === "POST" && u.pathname === "/api/stop-brain") return json(200, await stopBrainAndLibrarian());
      if (req.method === "POST" && u.pathname === "/api/start-brain") {
        let preset = "";
        try {
          const raw = await readBody(req, 2048);
          if (raw && raw.trim()) {
            const b = JSON.parse(raw);
            if (b && b.preset !== undefined && b.preset !== null && String(b.preset).trim() !== "") {
              const p = String(b.preset).trim();
              if (!/^[\w-]{1,32}$/.test(p)) return json(400, { error: "bad preset key" });
              preset = p;
            }
          }
        } catch { return json(400, { error: "bad request" }); }
        try { return json(200, await startBrain(preset || undefined)); } catch (e) { return json(500, { error: e.message }); }
      }
      if (req.method === "POST" && u.pathname === "/api/run-bench") {
        if (active || benchBusy) return json(409, { error: "A task or benchmark is already running. Wait for it to finish." });
        let b = {}; try { const raw = await readBody(req, 4096); if (raw) b = JSON.parse(raw); } catch { return json(400, { error: "bad request" }); }
        const preset = typeof b.preset === "string" ? b.preset.trim() : "";
        if (preset && !/^[\w-]{1,32}$/.test(preset)) return json(400, { error: "bad preset key" });
        const script = path.join(WORKSHOP, "skills", "inference-optimisation", "scripts", "bench.mjs");
        if (!existsSync(script)) return json(404, { error: "bench.mjs not found" });
        const be = live().backend;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        let wasRunning = false;
        benchBusy = true;
        try {
          if (be && be.type === "llamacpp") {
            const st = await stopBrainAndLibrarian();
            wasRunning = !!(st && Array.isArray(st.stopped) && st.stopped.length > 0);
            if (wasRunning) await sleep(2500);
          }
          const args = (preset ? [script, "--preset", preset] : [script]).concat(["--ledger", path.join(WORKSHOP, "bench_ledger.jsonl")]);
          const run = await new Promise((resolve) => {
            execFile(process.execPath, args, { cwd: WORKSHOP, timeout: 600000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
              let winner = null;
              const rawOut = String(stdout || "") + (stderr ? "\n" + String(stderr) : "");
              const cleanLines = [];
              for (const line of rawOut.split(/\r?\n/)) {
                if (line.startsWith("VITREUM_WINNER_JSON:")) { try { winner = JSON.parse(line.slice("VITREUM_WINNER_JSON:".length)); } catch {} }
                else cleanLines.push(line);
              }
              resolve({ ok: !err, code: err ? (err.code || 1) : 0, output: cleanLines.join("\n").trim(), winner });
            });
          });
          if (wasRunning) {
            try {
              await startBrain(preset);
              const healthUrl = String((be && be.baseUrl) || "").replace(/\/+$/, "") + "/health";
              const deadline = Date.now() + 60000;
              let healthy = false;
              while (Date.now() < deadline) {
                await sleep(1500);
                try { const hr = await fetch(healthUrl, { signal: AbortSignal.timeout(1500) }); if (hr.ok) { healthy = true; break; } } catch {}
              }
              run.restarted = healthy;
              if (!healthy) run.restartError = "Brain started but did not answer /health within 60s.";
            } catch (e) {
              run.restarted = false;
              run.restartError = e.message || String(e);
            }
            wasRunning = false;
          }
          return json(200, run);
        } finally {
          if (wasRunning) { try { await startBrain(preset); } catch {} }
          benchBusy = false;
        }
      }
      if (req.method === "POST" && u.pathname === "/api/run") {
        if (active) return json(409, { error: "A task is already running. Stop it first." });
        let job;
        try { job = JSON.parse(await readBody(req)); } catch { return json(400, { error: "bad request" }); }
        if (typeof job.task !== "string" || !job.task.trim() || job.task.length > 200000) return json(400, { error: "The task is empty or too long." });
        if (job.threadId !== undefined && job.threadId !== null && !/^[\w-]+$/.test(String(job.threadId))) return json(400, { error: "bad thread id" });
        if (job.threadId) { try { readThread(job.threadId); } catch (e) { return json(404, { error: e.message }); } }
        keeper?.beginLiveTurn();
        const ac = new AbortController(); active = { ac, threadId: job.threadId || null };
        const harness = getHarness(live());                                    // Built-In, OpenCode or Pi (workshop_harness.mjs)
        job = { task: job.task, mode: job.mode === "build" ? "build" : "inspect", allowDesk: job.allowDesk === true && FENCE.companions.size > 0 && !harness.isExternal, pins: Array.isArray(job.pins) ? job.pins.filter((p) => typeof p === "string").slice(0, 12) : [],
          threadId: job.threadId || null, onThread: (id) => { if (active) active.threadId = id; } };
        let finished = false;
        res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
        res.on("close", () => { if (!finished) ac.abort(); });
        const emit = (o) => { try { res.write(JSON.stringify(o) + "\n"); } catch {} };
        try { await harness.runTask({ job, signal: ac.signal, abort: () => ac.abort() }, { emit }); }
        catch (e) { emit({ type: "step", icon: "⚠️", label: e.message }); }
        finally { finished = true; active = null; keeper?.endLiveTurn(); res.end(); }
        return;
      }
      const busy = () => !!active || benchBusy || swapBusy || engineBusy;
      if (await handlePreviewApi(req, res, u)) return;                         // /api/preview/info
      if (await tryHandleGpuProcs(req, res, u, { busy, onStopped: () => { lastStartAt = 0; keeper?.yieldNow("brain stopped"); } })) return;   // /api/gpu/procs, /api/gpu/stop-pid (one PID)
      if (await projectsRoute(req, u, json, { busy, restartKeeper, readBody })) return;   // /api/projects…
      if (await settingsRoute(req, u, json, gpus)) return;                     // /api/config, /api/hardware, /api/backend/probe
      if (await wizardRoute(req, u, json, gpus)) return;                       // /api/wizard/... (catalog, download, pull, llama-server)
      return json(404, { error: "not found" });
    } catch (e) {
      try { json(500, { error: e.message }); } catch {}
    }
  });
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      console.log(`Something is already answering on port ${PORT} (probably a Workshop Lead that is still open). Opening it in your browser.`);
      if (IS_WIN && process.argv.includes("--open")) execFile("cmd", ["/c", "start", "", `http://127.0.0.1:${PORT}`], { windowsHide: true }, () => process.exit(0));
      else process.exit(0);
    } else { console.error(e); process.exit(1); }
  });
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`\nWorkshop Lead is open on http://127.0.0.1:${PORT}  (only this PC can reach it)`);
    console.log(`Coder: ${label(live().backend).line} (${live().backend.baseUrl})   Sessions: ${SESSIONS}`);
    if (BRAIN_OWNED) console.log("Press any key in this window (or close it) to stop the Lead and the Workshop brain and free your GPUs.");
    if (IS_WIN && process.argv.includes("--open")) execFile("cmd", ["/c", "start", "", `http://127.0.0.1:${PORT}`], { windowsHide: true }, () => {});
    probeSandbox().then(() => console.log(`Test sandbox: ${sandboxNote}`));
  });

  let shuttingDown = false;
  const shutdown = (why) => {
    if (shuttingDown) return; shuttingDown = true;
    console.log(`\nStopping the Workshop Lead (${why})…`);
    try { keeper?.stop(); } catch {}
    try { active?.ac.abort(); } catch {}
    try { LIB?.stopLibrarian(); } catch {}
    if (brainOwned) { const p = stopPortSync(ownedBrainPort()); console.log(p.length ? `Workshop brain stopped (PID ${p.join(", ")}). VRAM is free.` : "The Workshop brain was not running."); }
    try { server.close(); } catch {}
    setTimeout(() => process.exit(0), 300);
  };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) { try { process.on(sig, () => shutdown(sig === "SIGHUP" ? "window closed" : sig)); } catch {} }
  // Synchronous last-resort: even an abrupt Windows console exit (no signal delivered) still stops the owned port by PID.
  process.on("exit", () => { if (!shuttingDown && brainOwned) { shuttingDown = true; stopPortSync(ownedBrainPort()); } });
  if (BRAIN_OWNED && process.stdin.isTTY) {
    try { process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.on("data", () => shutdown("key pressed")); } catch {}
  }
}

export { SMI_FIELDS, assetFor, fontFaces, listenersOn, ownedBrainPort, shouldStopOnExit, smiRows, startServer };
