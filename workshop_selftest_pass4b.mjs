// workshop_selftest_pass4b.mjs — 14. the self-test, part 13 (Pass 4B, Nov 20, 2026): the four-step setup wizard.
// The engine the wizard installs is found where it was put (<app>\bin\llama-cpp\), where each model runs on this PC,
// the four steps and what each Next waits for, the Browse… pickers (only folder / gguf / file; the starting folder never
// reaches a command line), and the download folder offered on a fresh install. Made-up servers, stand-in programs and a
// throwaway folder only: no picker window opens and nothing is installed.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { SCRIPT_WIZARD_STEPS } from "./workshop_page_script_wizard_steps.mjs";
import { SCRIPT_WIZARD_GUIDE } from "./workshop_page_script_wizard_guide.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { catalogFor } from "./workshop_catalog.mjs";
import { backendStatus, installEngine } from "./workshop_wizard_engine.mjs";
import { checkDest, defaultModelsDir, findLlamaServer, makeJobs, modelFile, wizardRoute } from "./workshop_wizard_api.mjs";
import { AS, KINDS, PS, browse, canBrowse, cleanDir } from "./workshop_wizard_browse.mjs";

const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return f(); };
const fence = (app, root) => ({ companions: new Set(["alice"]), privateFolder: new Set(), appLow: app.toLowerCase(), rootLow: root.toLowerCase(), archiveLow: "archive" });

async function pass4bTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-4b-"));
  try {
    // ---- 1. the installed engine is found where installEngine put it ----
    const app = path.join(tmp, "Workshop"), pack = path.join(tmp, "pack"), exe = process.platform === "win32" ? "llama-server.exe" : "llama-server";
    mkdirSync(app, { recursive: true }); mkdirSync(path.join(pack, "llama-b9001"), { recursive: true });
    writeFileSync(path.join(pack, "llama-b9001", exe), "stand-in engine");                    // one folder down, as some releases are
    const tgz = path.join(tmp, "e.tar.gz"); spawnSync("tar", ["-czf", tgz, "-C", pack, "llama-b9001"], { windowsHide: true });
    const bytes = existsSync(tgz) ? readFileSync(tgz) : Buffer.alloc(0), sha = createHash("sha256").update(bytes).digest("hex");
    const gh = await serve((req, res) => {
      const base = `http://127.0.0.1:${gh.address().port}`, plat = process.platform === "win32" ? "win-cpu-x64.zip" : process.platform === "darwin" ? "macos-arm64.tar.gz" : "ubuntu-x64.tar.gz";
      if (req.url === "/rel") return res.end(JSON.stringify([{ tag_name: "b9001", prerelease: true, assets: [{ name: `llama-b9001-bin-${plat}`, browser_download_url: `${base}/dl.tar.gz`, size: bytes.length, digest: "sha256:" + sha, state: "uploaded" }] }]));
      if (req.url === "/dl.tar.gz") { res.writeHead(200, { "Content-Length": String(bytes.length) }); return res.end(bytes); }
      res.writeHead(404); res.end();
    });
    const base = `http://127.0.0.1:${gh.address().port}`, jobs = makeJobs();
    await installEngine(jobs, { appDir: app, platform: process.platform, arch: process.platform === "darwin" ? "arm64" : "x64", api: base + "/rel", urlOk: (u) => String(u).startsWith(base), hostOk: (u) => u.hostname === "127.0.0.1" });
    await until(() => jobs.view().state !== "running");
    gh.closeAllConnections?.(); gh.close();
    const put = jobs.view().path || "";
    const found = findLlamaServer("", { root: tmp, app, configured: "", env: { PATH: "" } });
    const st = await backendStatus("llamacpp", "", { findServer: () => findLlamaServer("", { root: tmp, app, configured: "", env: { PATH: "" } }), fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
    check("engine: right after the wizard installs it into <app>\\bin\\llama-cpp\\ (here one folder down), findLlamaServer() finds that exact file and the backend reads 'ready' with it",
      jobs.view().state === "done" && put.startsWith(path.join(app, "bin", "llama-cpp")) && found.found && found.path === put && st.state === "ready" && st.engine === put, JSON.stringify([jobs.view().state, jobs.view().error, put, found.path, st.state]));
    const seen = [];
    findLlamaServer("", { root: "C:\\P", app: "C:\\P\\Workshop", configured: "C:\\Old\\llama-server.exe", isWin: true, env: { PATH: "" }, exists: (p) => { seen.push(p); return false; } });
    check("engine: <app>\\bin\\llama-cpp\\llama-server.exe is the first place looked (before the setting and the older spots)", seen.filter((p) => /llama-server/.test(p))[0] === "C:\\P\\Workshop\\bin\\llama-cpp\\llama-server.exe", seen.slice(0, 3).join(" | "));

    // ---- 2. where each model runs ----
    const card = (gb, idx = 0) => ({ idx, totalMB: gb * 1024, freeMB: gb * 1024 });
    const pl = (hw, id) => catalogFor(hw).models.find((m) => m.id === id);
    const dual = { gpus: [card(24), card(24, 1)], ramGB: 64 }, one = { gpus: [card(24)], ramGB: 64 }, cpu = { gpus: [], ramGB: 32 }, tri = { gpus: [card(24), card(24, 1), card(24, 2)], ramGB: 128 };
    const c2 = catalogFor(dual).machine;
    check("placement: two cards -> a model that needs more than one card 'splits across both GPUs' (both cards, split by memory); one that a card holds at the same context stays on one card (no split)",
      pl(dual, "qwen3.8-27b-q8").placement === "split" && pl(dual, "qwen3.8-27b-q8").rec.gpus === "0,1" && pl(dual, "qwen3.8-27b-q8").rec.tensorSplit === "24,24"
      && pl(dual, "qwen2.5-coder-7b").placement === "one" && pl(dual, "qwen2.5-coder-7b").rec.gpus === "0" && pl(dual, "qwen2.5-coder-7b").rec.tensorSplit === "" && pl(dual, "qwen2.5-coder-7b").summary.includes("one GPU")
      && c2.gpuCount === 2 && c2.maxGpuGB === 24 && c2.vramGB === 48, JSON.stringify([pl(dual, "qwen3.8-27b-q8").placement, pl(dual, "qwen2.5-coder-7b").rec]));
    check("placement: one card -> 'fits cleanly on your GPU' (or too big); no NVIDIA card -> 'runs on CPU + system memory'; three cards -> split across all three",
      pl(one, "qwen3.8-27b").placement === "single" && pl(one, "qwen3.8-27b-q8").placement === "none" && pl(cpu, "qwen2.5-coder-7b").placement === "cpu" && pl(cpu, "qwen3.8-27b").placement === "none"
      && pl(tri, "qwen3.8-27b-q8").placement === "split" && pl(tri, "qwen3.8-27b-q8").rec.gpus === "0,1,2", JSON.stringify([pl(one, "qwen3.8-27b").placement, pl(cpu, "qwen2.5-coder-7b").placement]));
    const en = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));
    check("placement words: every card shows where it runs ('Splits across both GPUs' / 'Splits across your {cards} GPUs' / 'Fits cleanly on one GPU' / 'Fits cleanly on your GPU' / 'Runs on CPU + system memory')",
      en["cat.placeSplit2"] === "Splits across both GPUs" && en["cat.placeSplitN"] === "Splits across your {cards} GPUs" && en["cat.placeOne"] === "Fits cleanly on one GPU" && en["cat.placeSingle"] === "Fits cleanly on your GPU" && en["cat.placeCpu"] === "Runs on CPU + system memory"
      && /<div class='mplace place-" \+ esc\(m\.placement \|\| "none"\) \+ "'>" \+ esc\(wizPlace\(m\)\)/.test(SCRIPT_WIZARD_MODELS), "");

    // ---- 3. four steps, and what each Next waits for ----
    const at = (id) => PAGE.indexOf(`id="${id}"`);
    check("wizard: four steps (Workspace & project, AI engine, Your model, Review & finish), each its own pane in that order; the project folder on step 1, recall, start and summary on step 4",
      (PAGE.match(/<ol class="wsteps" id="wSteps">(.*?)<\/ol>/) || [""])[0].split("<li").length === 5 && ["Workspace & project", "AI engine", "Your model", "Review & finish"].every((x, i) => en["wiz.s" + (i + 1)] === x)
      && at("w1") < at("wRoot") && at("wRoot") < at("w2") && at("w2") < at("w3") && at("w3") < at("w4") && at("w4") < at("wStartNow") && at("wStartNow") < at("wSummary")
      && at("w2") < at("wGuide") && at("wGuide") < at("w3") && at("w3") < at("wDest") && at("wDest") < at("wCatWrap") && at("wCatWrap") < at("w4")
      && /\["w1", "w2", "w3", "w4"\]/.test(SCRIPT_WIZARD) && /\$\("wNext"\)\.hidden = n === 4; \$\("wSave"\)\.hidden = n !== 4;/.test(SCRIPT_WIZARD) && /if \(!\$\("wNext"\)\.disabled && wizStepReady\(wiz\.step\)\) wizStep/.test(SCRIPT_WIZARD), "");
    // the gate itself, run with stand-ins for the page
    const vals = {}, el = (id) => (vals[id] = vals[id] || { value: "", disabled: false, textContent: "", hidden: false, addEventListener() {}, dataset: {} });
    const gate = new Function("$", "t", "wiz", "wizHas", "msg", "postJson", "document", SCRIPT_WIZARD_STEPS.replace(/^\/\/.*$/m, "") + "\nreturn { wizStepReady, wizGate };");
    const W = { step: 2, type: "llamacpp", engineOk: false, modelOk: false }, has = [];
    const g = gate(el, (k) => k, W, has, () => {}, async () => ({}), { querySelectorAll: () => [] });
    const r = [];
    const set = (o, f) => { Object.assign(W, o); r.push(f()); };
    set({ step: 2, type: "llamacpp", engineOk: false }, () => g.wizStepReady(2)); set({ engineOk: true }, () => g.wizStepReady(2));
    set({ type: "ollama", engineOk: false }, () => g.wizStepReady(2)); set({ engineOk: true }, () => g.wizStepReady(2));
    el("wUrl").value = "not a url"; set({ type: "openai-compat" }, () => g.wizStepReady(2)); el("wUrl").value = "https://api.x.ai/v1"; r.push(g.wizStepReady(2)); el("wUrl").value = "ftp://x"; r.push(g.wizStepReady(2));
    set({ step: 3, type: "llamacpp", modelOk: false }, () => g.wizStepReady(3)); set({ modelOk: true }, () => g.wizStepReady(3));
    el("wModel").value = "qwen3:8b"; set({ type: "ollama" }, () => g.wizStepReady(3)); has.push("qwen3:8b"); r.push(g.wizStepReady(3)); el("wModel").value = "QWEN3:8B:latest"; r.push(g.wizStepReady(3));
    el("wModel").value = ""; set({ type: "lmstudio" }, () => g.wizStepReady(3)); el("wModel").value = "qwen/qwen3-8b"; r.push(g.wizStepReady(3));
    W.step = 3; W.type = "llamacpp"; W.modelOk = false; g.wizGate();
    const off = [el("wNext").disabled, el("wHint").textContent]; W.modelOk = true; g.wizGate();
    check("Next waits: step 2 for the engine (llama.cpp found/running, Ollama / LM Studio answering, a Custom API's http(s) address); step 3 for a usable model (a .gguf that is there; a model Ollama has; a model name); a short hint by Next says what is missing",
      JSON.stringify(r) === JSON.stringify([false, true, false, true, false, true, false, false, true, false, true, true, false, true]) && off[0] === true && off[1] === "wiz.hint3" && el("wNext").disabled === false && el("wHint").textContent === "",
      JSON.stringify([r, off]));
    const gd = SCRIPT_WIZARD_GUIDE;
    check("step 2 says so plainly: 'Success! llama.cpp is installed — click Next to pick your model.' (and the same once Ollama / LM Studio answers); only those ready states open Next",
      en["guide.okLlama"] === "Success! llama.cpp is installed \u2014 click Next to pick your model." && /Success! Ollama is running/.test(en["guide.okOllama"]) && /Success! LM Studio/.test(en["guide.okLm"])
      && /wizHas = \[\]; wiz\.engineOk = false; wizGate\(\);/.test(gd) && (gd.match(/wiz\.engineOk = true/g) || []).length >= 2 && /kind = "ok"; wiz\.engineOk = true;/.test(gd), "");
    const md = SCRIPT_WIZARD_MODELS;
    check("step 3: a click anywhere on a card picks it (no 'Use this model' button; 'Selected ✓' on it); the Download / Pull button turns off while it runs; the bar and a green 'Success! … downloaded and verified — click Next' sit above the models",
      !/data-a='use'/.test(md) && en["cat.use"] === undefined && /const b = e\.target\.closest\("button\[data-a\]"\), card = e\.target\.closest\("\.mcard"\);/.test(md) && /<span class='msel'>/.test(md)
      && /\(big \|\| busy \? " disabled" : ""\)/.test(md) && /\$\("wDl"\)\.scrollIntoView/.test(md) && /msg\("wAuto", t\(j\.verified \? "cat\.successChecked" : "cat\.success"/.test(md)
      && en["cat.successChecked"] === "Success! {what} is downloaded and verified \u2014 click Next to continue." && at("wDl") < at("wCatWrap") && at("wAuto") < at("wCatWrap"), "");

    // ---- 4. Browse… ----
    let out = null; const json = (status, o) => { out = { status, body: o }; };
    const req = (b) => Object.assign(Readable.from([Buffer.from(JSON.stringify(b))]), { method: "POST", headers: {} });
    const kinds = [];
    for (const k of ["exe", "powershell", "", "Folder", "folder;calc", null, ["folder"]]) { await wizardRoute(req({ kind: k }), new URL("http://127.0.0.1/api/wizard/browse"), json, async () => []); kinds.push(out.status); }
    check("browse: only kind 'folder' | 'gguf' | 'lora' | 'file' (lora: Pass 4B.1); anything else -> 400", JSON.stringify(KINDS) === JSON.stringify(["folder", "gguf", "lora", "file"]) && kinds.every((s) => s === 400), JSON.stringify(kinds));
    const evil = "C:\\Users\\x'; Remove-Item -Recurse C:\\ ; '\" & calc", calls = [];
    const stand = (so) => (prog, args, opts) => { calls.push({ prog, args, opts }); const c = new EventEmitter(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.kill = () => {}; setTimeout(() => { c.stdout.end(so); setTimeout(() => c.emit("close", 0), 5); }, 5); return c; };
    const w1 = await browse("folder", "C:\\Models\\new", { platform: "win32", env: { SystemRoot: "C:\\Windows" }, spawnImpl: stand("C:\\Picked\\Folder\r\n") });
    const w2 = await browse("gguf", evil, { platform: "win32", env: { SystemRoot: "C:\\Windows" }, spawnImpl: stand("") });
    const w3 = await browse("gguf", "/Users/me", { platform: "darwin", env: {}, spawnImpl: stand("/Users/me/notes.txt\n") });
    const w4 = await browse("folder", "/home/me/models", { platform: "linux", env: {}, findZenity: () => "/usr/bin/zenity", spawnImpl: stand("/home/me/models\n") });
    const w5 = await browse("folder", "", { platform: "linux", env: {}, findZenity: () => "" });
    const decoded = calls.slice(0, 2).map((c) => Buffer.from(c.args[c.args.length - 1], "base64").toString("utf16le"));
    check("browse on Windows: a hidden powershell.exe -NoProfile -STA with a fixed, encoded script per kind; the starting folder only in VITREUM_BROWSE_DIR, never in the command line or the script; shell: false",
      calls[0].prog === "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" && JSON.stringify(calls[0].args.slice(0, 6)) === JSON.stringify(["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", calls[0].args[5]])
      && decoded[0] === PS.folder && decoded[1] === PS.gguf && calls.slice(0, 2).every((c) => c.opts.shell === false && c.opts.windowsHide === true) && calls[0].opts.env.VITREUM_BROWSE_DIR === "C:\\Models\\new"
      && !JSON.stringify(calls[1].args).includes("Remove-Item") && !decoded[1].includes("Remove-Item") && calls[1].opts.env.VITREUM_BROWSE_DIR === "" && w1.path === "C:\\Picked\\Folder" && w2.cancelled === true,
      JSON.stringify([calls[0].prog, calls[0].args.slice(0, 5), calls[1].opts.env.VITREUM_BROWSE_DIR, w1, w2]));
    check("browse on macOS / Linux: osascript with a fixed script (folder from the environment), zenity with one --filename= argument, nothing when there is no zenity; a picked 'gguf' must end in .gguf",
      calls[2].prog === "/usr/bin/osascript" && calls[2].args[0] === "-e" && calls[2].args[1] === AS.gguf && calls[2].opts.env.VITREUM_BROWSE_DIR === "/Users/me" && w3.path === "" && /not a \.gguf/.test(w3.error)
      && calls[3].prog === "/usr/bin/zenity" && calls[3].args.includes("--directory") && calls[3].args.includes("--filename=/home/me/models/") && w4.path === "/home/me/models" && w5.supported === false
      && canBrowse({ platform: "win32", env: {} }) && canBrowse({ platform: "darwin" }) && !canBrowse({ platform: "linux", findZenity: () => "" }), JSON.stringify([calls[2].args[0], calls[3].args, w3, w5]));
    check("browse: a starting folder is used only when it is a plain absolute path (relative, quoted, network share, control characters, non-text -> dropped)",
      cleanDir("C:\\Models", "win32") === "C:\\Models" && cleanDir("models", "win32") === "" && cleanDir("\\\\server\\share", "win32") === "" && cleanDir("C:\\a\"b", "win32") === "" && cleanDir("/x\n/y", "linux") === "" && cleanDir(42, "linux") === "" && cleanDir("/home/me", "linux") === "/home/me", "");
    const page = PAGE;
    check("browse buttons: by the download folder, 'Browse for .gguf…' (a pick becomes the model and opens Next), the LoRA and the project folder; shown only where the PC has a picker (canBrowse from the catalog)",
      ["wDestB:folder:wDest", "wGgufB:gguf:wGguf", "wGgufPathB:gguf:wGguf", "wLoraB:lora:wLora", "wRootB:folder:wRoot"].every((x) => { const [id, k, f] = x.split(":"); return new RegExp(`id="${id}" data-browse="${k}" data-for="${f}"[^>]*hidden>`).test(page); })
      && /b\.hidden = !\(wiz\.cat && wiz\.cat\.canBrowse\)/.test(SCRIPT_WIZARD_STEPS) && /if \(b\.dataset\.for === "wGguf"\) wizPickGguf\(j\.path\)/.test(SCRIPT_WIZARD_STEPS) && /wiz\.modelOk = true; msg\("wAuto", t\("wiz\.picked"/.test(SCRIPT_WIZARD_STEPS), "");

    // ---- 5. the download folder offered on a fresh install, and the model-file check ----
    const winD = defaultModelsDir({ root: "C:\\VitreumSmoke", home: "C:\\Users\\Riley", fence: fence("c:\\vitreumsmoke\\workshop", "c:\\vitreumsmoke"), isWin: true });
    const appRoot = defaultModelsDir({ root: "C:\\VitreumSmoke\\Workshop", home: "C:\\Users\\U", fence: fence("c:\\vitreumsmoke\\workshop", "c:\\vitreumsmoke\\workshop"), isWin: true });
    const fd = fence("c:\\vitreumsmoke\\workshop", "c:\\vitreumsmoke"); let passes = false; try { passes = checkDest(winD, fd, true) === winD; } catch {}
    check("download folder: a fresh install is offered <project>\\Models, which the download rules accept (outside Workshop\\ and Archive\\); if that would be inside the app, <home>\\Models",
      winD === "C:\\VitreumSmoke\\Models" && passes && appRoot === "C:\\Users\\U\\Models" && /wiz\.cat\.defaultDest/.test(SCRIPT_WIZARD_MODELS), JSON.stringify([winD, appRoot]));
    const real = path.join(tmp, "m.gguf"); writeFileSync(real, "GGUF"); mkdirSync(path.join(tmp, "d.gguf"));
    check("model-file: yes only for a .gguf file that is there (not a folder, not another type, not a relative path, not empty)",
      modelFile(real).ok === true && modelFile(path.join(tmp, "none.gguf")).ok === false && modelFile(tgz).ok === false && modelFile("m.gguf").ok === false && modelFile(path.join(tmp, "d.gguf")).ok === false && modelFile(42).ok === false, "");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export { pass4bTests };
