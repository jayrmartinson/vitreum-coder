// workshop_selftest_pass4a.mjs — 13. the self-test, part 12 (Pass 4A, Nov 20, 2026): the setup wizard for beginners.
// Installing Ollama or LM Studio from the wizard (winget / Homebrew, fixed words, shell: false, nothing from the page),
// "can it be installed here" in the backend's state, the engine install's progress right inside the guide, and the calm
// Step 2 (the low-level fields folded into "Advanced connection settings"). Stand-in programs only: nothing is installed.
import path from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_WIZARD_GUIDE } from "./workshop_page_script_wizard_guide.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { INSTALLS, backendStatus, findManager, installService } from "./workshop_wizard_engine.mjs";
import { makeJobs, wizardRoute } from "./workshop_wizard_api.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { CSS_THEMES } from "./workshop_themes.mjs";
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const until = async (f, ms = 3000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 15)); return f(); };
// a stand-in for winget / brew: prints what it is given to print, then ends with the given code
function standIn(calls, script = [], code = 0) {
  return (prog, args, opts) => {
    const c = new EventEmitter(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.killed = false;
    c.kill = () => { c.killed = true; setTimeout(() => c.emit("close", null), 5); };
    calls.push({ prog, args: [...args], opts: { ...opts }, child: c });
    if (code !== "hang") setTimeout(() => { for (const s of script) c.stdout.write(s); setTimeout(() => c.emit("close", code), 20); }, 10);
    return c;
  };
}

async function pass4aTests(check) {
  // ---- 1. install-service: only these two programs, these words, no shell ----
  const refused = ["calc", "powershell", "__proto__", "constructor", "", "ollama; rm -rf /", "OLLAMA", "lm studio", null, ["ollama"], { service: "ollama" }].map((n) => {
    try { installService(makeJobs(), n, { platform: "win32", manager: "C:\\W\\winget.exe", spawnImpl: standIn([]) }); return `taken:${JSON.stringify(n)}`; }
    catch (e) { return e.status === 400 && /Only Ollama or LM Studio/.test(e.message) ? "ok" : `${e.status}:${e.message}`; }
  });
  let out = null; const json = (status, o) => { out = { status, body: o }; };
  const req = (b) => Object.assign(Readable.from([Buffer.from(JSON.stringify(b))]), { method: "POST", headers: {} });
  const routeSays = [];
  for (const b of [{ service: "powershell" }, { service: ["ollama"] }, { service: "ollama && calc" }, {}]) { await wizardRoute(req(b), new URL("http://127.0.0.1/api/wizard/install-service"), json, async () => []); routeSays.push(out.status); }
  check("install-service: anything but \"ollama\" or \"lmstudio\" is refused with 400 (as a function and as the route)", refused.every((r) => r === "ok") && routeSays.every((s) => s === 400), JSON.stringify([refused.filter((r) => r !== "ok"), routeSays]));
  const calls = [], runs = [];
  for (const [platform, mgr] of [["win32", "C:\\Users\\U\\AppData\\Local\\Microsoft\\WindowsApps\\winget.exe"], ["darwin", "/opt/homebrew/bin/brew"]]) for (const svc of ["ollama", "lmstudio"]) {
    const jobs = makeJobs(); installService(jobs, svc, { platform, manager: mgr, spawnImpl: standIn(calls, ["done\n"]) }); await until(() => jobs.view().state !== "running"); runs.push(jobs.view().state);
  }
  const words = calls.map((c) => `${path.basename(c.prog)} ${c.args.join(" ")}`);
  check("install-service: exactly winget install -e --id Ollama.Ollama / ElementLabs.LMStudio --accept-…-agreements on Windows, brew install --cask ollama / lm-studio on macOS",
    JSON.stringify(words.map((w) => w.replace(/^.*[\\/]/, ""))) === JSON.stringify([
      "winget.exe install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements",
      "winget.exe install -e --id ElementLabs.LMStudio --accept-source-agreements --accept-package-agreements",
      "brew install --cask ollama", "brew install --cask lm-studio"]) && runs.every((s) => s === "done"), JSON.stringify([words, runs]));
  const engineSrc = readFileSync(path.join(HERE, "workshop_wizard_engine.mjs"), "utf8");
  check("install-service: never through a shell (shell: false on every call; no 'shell: true' anywhere in the module); the words are frozen",
    calls.length === 4 && calls.every((c) => c.opts.shell === false) && !/shell:\s*true/.test(engineSrc) && Object.isFrozen(INSTALLS) && Object.isFrozen(INSTALLS.win32.ollama) && Object.isFrozen(INSTALLS.darwin.lmstudio), JSON.stringify(calls.map((c) => c.opts.shell)));
  // progress, already-installed, failure, Cancel, no package manager
  const j1 = makeJobs(), c1 = [];
  installService(j1, "ollama", { platform: "win32", manager: "W", spawnImpl: standIn(c1, ["Found Ollama [Ollama.Ollama]\r\n", "  \u2588\u2588\u2588\u2588\u2592\u2592  12.0 MB / 48.0 MB\r", "Starting package install...\r\n"], "hang") });
  c1[0].child.stdout.write("  \u2588\u2588\u2588\u2588\u2592\u2592  12.0 MB / 48.0 MB\r"); await until(() => j1.view().total > 0, 500);
  const mid = j1.view(); j1.cancel(); await until(() => j1.view().state !== "running");
  const j2 = makeJobs(); installService(j2, "lmstudio", { platform: "win32", manager: "W", spawnImpl: standIn([], ["Found an existing package already installed.\r\n"], -1978335135) }); await until(() => j2.view().state !== "running");
  const j3 = makeJobs(); installService(j3, "lmstudio", { platform: "darwin", manager: "B", spawnImpl: standIn([], ["Error: Download failed\n"], 1) }); await until(() => j3.view().state !== "running");
  const none = ["win32", "darwin", "linux"].map((platform) => { try { installService(makeJobs(), "ollama", { platform, manager: "", spawnImpl: standIn([]) }); return "ran"; } catch (e) { return `${e.status}`; } });
  check("install-service: live MB from winget's output, Cancel stops the program, 'already installed' counts as done, a failure says why, no winget/brew -> 409 (use the download page)",
    mid.bytes === 12582912 && mid.total === 50331648 && mid.pct === 25 && c1[0].child.killed && j1.view().state === "cancelled"
    && j2.view().state === "done" && j3.view().state === "error" && /brew stopped \(code 1\).*Download failed/.test(j3.view().error) && none.every((s) => s === "409"),
    JSON.stringify([mid.bytes, mid.total, mid.pct, j1.view().state, j2.view().state, j3.view().error, none]));

  // ---- 2. canInstall in backendStatus ----
  const down = async () => { throw new Error("ECONNREFUSED"); };
  const missing = () => ({ installed: false, cli: "" }), there = () => ({ installed: true, cli: "/x/ollama" });
  let asked = 0;
  const a = await backendStatus("ollama", "", { detect: missing, fetchImpl: down, manager: () => { asked++; return "C:\\L\\Microsoft\\WindowsApps\\winget.exe"; } });
  const b = await backendStatus("lmstudio", "", { detect: missing, fetchImpl: down, manager: () => "" });
  const c = await backendStatus("ollama", "", { detect: there, fetchImpl: down, manager: () => { asked += 10; return "/opt/homebrew/bin/brew"; } });
  check("backend status: canInstall is true (with the installer's name) only when the program is missing AND winget/brew is here; not asked for when it is installed",
    a.state === "missing" && a.canInstall === true && a.installer === "winget" && b.canInstall === false && c.state === "stopped" && c.canInstall === false && asked === 1, JSON.stringify([a.canInstall, a.installer, b.canInstall, c.canInstall, asked]));
  const env = { LOCALAPPDATA: "C:\\Users\\U\\AppData\\Local", PATH: "C:\\Tools;relative\\dir" };
  const seen = [];
  const winFound = findManager({ platform: "win32", env, present: (f) => f === "C:\\Users\\U\\AppData\\Local\\Microsoft\\WindowsApps\\winget.exe" });
  const winNone = findManager({ platform: "win32", env, present: (f) => { seen.push(f); return false; } });
  const winPath = findManager({ platform: "win32", env, present: (f) => f === "C:\\Tools\\winget.exe" });
  const mac = findManager({ platform: "darwin", env: { PATH: "/usr/bin" }, present: (f) => f === "/usr/local/bin/brew" });
  const lin = findManager({ platform: "linux", env: { PATH: "/usr/bin" }, present: () => true });
  check("finding winget / brew: WindowsApps first, then PATH (only absolute folders); Homebrew's usual places on macOS; nothing on Linux",
    winFound.endsWith("WindowsApps\\winget.exe") && winPath === "C:\\Tools\\winget.exe" && mac === "/usr/local/bin/brew" && lin === "" && winNone === "" && seen.length === 2 && !seen.some((f) => f.startsWith("relative")), JSON.stringify([winFound, winPath, mac, lin, seen]));

  // ---- 3. Step 2 for beginners ----
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  const at = (id) => PAGE.indexOf(`id="${id}"`), conn = PAGE.slice(at("wConn"), PAGE.indexOf("</details>", at("wConn")));
  check("Step 2 copy: 'llama.cpp (Start Here)', a one-line engine note, an 'Advanced connection settings' fold",
    en["be.llamacpp"] === "llama.cpp (Start Here)" && en["guide.engineText"] === "Click below to install the local AI engine automatically\u2014nothing else required." && en["wiz.conn"] === "Advanced connection settings"
    && ["guide.installing", "guide.instProgress", "guide.instPhase", "guide.instDone", "guide.ollamaInstall", "guide.lmInstall", "guide.svcInstallText", "guide.orWebsite"].every((k) => typeof en[k] === "string"), en["be.llamacpp"]);
  const pane = (n) => PAGE.slice(at("w" + n), at("w" + (n + 1)) > 0 ? at("w" + (n + 1)) : PAGE.indexOf("</section>", at("w" + n)));
  check("Step 2 layout (Pass 4B: the AI engine step; Pass 4B.1: the hardware sits above steps 2 and 3): backend, the install card, then 'Advanced connection settings' holding Address, llama-server + Find it and Test connection (opened by itself only for a Custom API; the context window moved to step 3 on Nov 28); the download folder and the models are on the model step",
    at("wHw") < at("w1") && at("wBackends") < at("wGuide") && at("wGuide") < at("wConn") && ["wBackends", "wGuide", "wConn"].every((id) => pane(2).includes(`id="${id}"`))
    && ["wDest", "wCatWrap"].every((id) => pane(3).includes(`id="${id}"`)) && at("wDest") < at("wCatWrap")
    && /<details class="own conn" id="wConn"><summary data-i18n="wiz.conn">/.test(PAGE) && ["wUrl", "wServer", "wFind", "wTest", "wProbeOut"].every((id) => conn.includes(`id="${id}"`)) && !conn.includes('id="wDest"') && !conn.includes('id="wCtx"') && pane(3).includes('id="wCtx"')
    && /\$\("wConn"\)\.open = ty === "openai-compat" \|\| wiz\.connOpen === true;/.test(SCRIPT_WIZARD) && /\$\("wLlamaSrv"\)\.hidden = ty !== "llamacpp";/.test(SCRIPT_WIZARD), conn.slice(0, 80));
  const g = SCRIPT_WIZARD_GUIDE;
  check("engine install answers at once, inside the guide: the button turns 'Installing…' and is disabled, a bar with what/MB/speed and Cancel appears in #wGuide and scrolls into view, the low #wDl bar stays hidden, and when it is done the guide looks again (green 'Ready', wServer filled)",
    /dataset\.g === "install"\) wizGuideInstall\("\/api\/wizard\/install-engine", \{\}\)/.test(g) && /async function wizGuideInstall\(route, body\) \{\n  wizGuideJob\(\{ state: "running"/.test(g)
    && /b\.disabled = on; b\.textContent = on \? t\("guide\.installing"\)/.test(g) && /box\.appendChild\(bar\); bar\.scrollIntoView\(\{ behavior: "smooth", block: "nearest" \}\)/.test(g) && /data-g='cancel'/.test(g)
    && /t\("guide\.instProgress", \{ what: what, phase: j\.status \|\| "", done: mb\(j\.bytes\), total: mb\(j\.total\), speed: j\.mbps \|\| 0 \}\)/.test(g)
    && /if \(j\.state === "done"\) \{ if \(j\.kind === "engine" && j\.path\) \$\("wServer"\)\.value = j\.path; setTimeout\(wizGuide, 600\); \}/.test(g)
    && /const here = !!j && \(j\.kind === "engine" \|\| j\.kind === "service"\);[^\n]*\n  \$\("wDl"\)\.hidden = !j \|\| j\.state === "idle" \|\| here;/.test(SCRIPT_WIZARD_MODELS) && /if \(here\) return wizGuideJob\(j\);/.test(SCRIPT_WIZARD_MODELS), "");
  check("Ollama / LM Studio: when winget/brew is here the guide's main button is 'Install Ollama' / 'Install LM Studio' (same inline progress, looks again when done), with 'or download from the website' beside it; without it, the three steps as before",
    /s\.state === "missing" && s\.canInstall\)/.test(g) && /data-g='installSvc'/.test(g) && /wizLink\(s\.link, "guide\.orWebsite"\)/.test(g)
    && /dataset\.g === "installSvc"\) wizGuideInstall\("\/api\/wizard\/install-service", \{ service: wiz\.type \}\)/.test(g) && /guide\.ollamaStep1/.test(g), "");

  // ---- 5. the composer's row: Send never drops to the left ----
  const comp = cssRules(CSS_COMPOSER), rule = (sel) => comp.filter((r) => r.sel === sel).map((r) => r.body).join(";");
  const grp = PAGE.slice(PAGE.indexOf('<span class="gogrp">'), PAGE.indexOf("</span>", PAGE.indexOf('id="run"')) + 7);
  check("composer: the timer, Stop and Send are one group kept to the right edge (also when the row wraps), Send has margin-left:auto, Send is hidden during a run so Stop takes its place, and the long Inspect/Build labels only show with room for them (one row at 1366/1600/1920)",
    /^<span class="gogrp">\s*<span class="tclock" id="clock"[^]*<span class="guard"><button type="button" id="stop" disabled(?: data-i18n="[^"]+")?>Stop<\/button><\/span>\s*<button type="button" id="run" class="send"(?: data-i18n="[^"]+")?>Send<\/button>\s*<\/span>$/.test(grp)
    && /flex:none/.test(rule(".gogrp")) && /margin-left:auto/.test(rule(".gogrp")) && /margin-left:auto/.test(rule(".gogrp .send")) && /display:none/.test(rule("#run:disabled"))
    && /@container case \(max-width:1060px\)\{\.seg \.lx\{display:none\}\}/.test(CSS_COMPOSER) && !/max-width:985px/.test(CSS_COMPOSER)
    && /:root:not\(\[data-theme=lab\]\) \.send\{[^}]*margin:0 2px 0 auto\}/.test(CSS_THEMES) && /\$\("run"\)\.disabled = on; \$\("stop"\)\.disabled = !on;/.test(SCRIPT_DECK), grp.slice(0, 60));
}

export { pass4aTests };
