// workshop_selftest_engine_update.mjs — the self-test: Settings → Advanced → Update llama.cpp (Dec 5, 2026).
// Part of the Workshop Lead; the program starts from workshop_lead.mjs.
// Every engine, archive and settings file here lives in a throwaway root on the temp drive; GitHub is a made-up fetch,
// unpacking and llama-server --version are made-up too: no network, nothing in the Demo (Program, Archive,
// llama-cpp-next, workshop_config.json) is read or written.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_ADVANCED } from "./workshop_page_script_advanced.mjs";
import { RELEASES_API } from "./workshop_wizard_engine.mjs";
import { EngineUpdateError, applyEngineUpdate, checkEngineUpdate, checkTargetDir, detectInstalledVersion, engineTarget, parseVersion } from "./workshop_engine_update.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cut = (src, start, end) => { const i = src.indexOf(start); if (i < 0) return ""; const j = src.indexOf(end, i); return j < 0 ? "" : src.slice(i, j + end.length); };
const TAG = "b6200", ASSET = `llama-${TAG}-bin-win-vulkan-x64.zip`, URL_OK = `https://github.com/ggml-org/llama.cpp/releases/download/${TAG}/${ASSET}`;
const BYTES = Buffer.from("pretend zip bytes for the llama.cpp update self-test");
const SHA = createHash("sha256").update(BYTES).digest("hex");
const release = (assets, tag = TAG, extra = {}) => ({ tag_name: tag, draft: false, prerelease: true, assets, ...extra });
const asset = (name, url, over = {}) => ({ name, browser_download_url: url, size: BYTES.length, digest: `sha256:${SHA}`, state: "uploaded", ...over });
// a made-up GitHub: the release list, then the one file; every address asked for is noted
function github(list, { sha = SHA } = {}) {
  const asked = [];
  const fetchImpl = async (u) => {
    asked.push(String(u));
    if (String(u) === RELEASES_API) return new Response(JSON.stringify(list), { status: 200, headers: { "content-type": "application/json" } });
    if (String(u) === URL_OK) return new Response(sha === SHA ? BYTES : Buffer.alloc(BYTES.length, 120), { status: 200 });
    return new Response("not here", { status: 404 });
  };
  return { fetchImpl, asked };
}
// llama-server --version, made up: the file's first word says what it is
const fakeRun = (log = []) => async (file, args) => {
  log.push([path.basename(file), args.join(" ")]);
  let s = ""; try { s = readFileSync(file, "utf8"); } catch { return { code: -1, error: "ENOENT", stdout: "", stderr: "" }; }
  if (s.startsWith("OLD")) return { code: 0, error: "", stdout: "", stderr: "version: 6100 (aaaaaaa1)\nbuilt with MSVC 19.44 for x64" };
  if (s.startsWith("NEW")) return { code: 0, error: "", stdout: "", stderr: "version: 6200 (bbbbbbb2)\nbuilt with MSVC 19.44 for x64" };
  if (s.startsWith("BENCH")) return { code: 0, error: "", stdout: "usage: llama-bench [options]", stderr: "" };
  return { code: -1073741515, error: "exit code -1073741515", stdout: "", stderr: "" };     // a missing DLL
};
// unpacking, made up: the new engine's files (llama-server says NEW, or BAD when it should fail to run)
const fakeExtract = (serverWord = "NEW", { bench = true, seen = [] } = {}) => async (file, dir) => {
  seen.push({ name: path.basename(file), same: readFileSync(file).equals(BYTES) });
  writeFileSync(path.join(dir, "llama-server.exe"), `${serverWord} 6200`);
  writeFileSync(path.join(dir, "ggml-base.dll"), "new dll");
  if (bench) writeFileSync(path.join(dir, "llama-bench.exe"), "BENCH 6200");
};

async function engineUpdateTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "vitreum-engine-"));
  const root = path.join(tmp, "Demo"), app = path.join(root, "Workshop"), archive = path.join(root, "Archive"), program = path.join(root, "Program");
  const engine = path.join(app, "llama-cpp-next"), server = path.join(engine, "llama-server.exe");
  const freshEngine = (dir = engine, extra = {}) => {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "llama-server.exe"), "OLD 6100"); writeFileSync(path.join(dir, "ggml-base.dll"), "old dll");
    for (const [n, v] of Object.entries(extra)) writeFileSync(path.join(dir, n), v);
  };
  const base = () => ({ serverPath: server, appDir: app, root, archiveDir: archive, platform: "win32", arch: "x64", nvidia: false, settleMs: 0, retryMs: 10 });
  const stamps = () => (existsSync(archive) ? readdirSync(archive) : []);
  const leftovers = (dir) => readdirSync(dir).filter((n) => n.startsWith(".llama-cpp-update-")).length;
  try {
    mkdirSync(archive, { recursive: true }); mkdirSync(path.join(program, "llama-cpp"), { recursive: true });
    freshEngine();

    // ---- 1) the version llama-server prints ----
    const p1 = parseVersion("version: 6123 (abc1234f)\nbuilt with MSVC 19.44.35211.0 for x64"), p2 = parseVersion("version: b12977"), p3 = parseVersion("my-llama v1.1.1 (custom)");
    check("engine update: the version parser reads llama.cpp's 'version: 6123 (abc1234f)' as build b6123 (not MSVC's 19.44), 'b12977' as a build, 'v1.1.1' as a version",
      p1.build === "b6123" && p1.version === "6123" && p1.commit === "abc1234f" && p2.build === "b12977" && p3.version === "1.1.1" && p3.build === "", JSON.stringify([p1, p2, p3]));
    const runs = [];
    const dv = await detectInstalledVersion(server, { run: fakeRun(runs) }), dMiss = await detectInstalledVersion(path.join(tmp, "nope", "llama-server.exe"), { run: fakeRun() });
    writeFileSync(path.join(tmp, "broken-llama-server.exe"), "BAD");
    const dBad = await detectInstalledVersion(path.join(tmp, "broken-llama-server.exe"), { run: fakeRun() }), dNone = await detectInstalledVersion("", { run: fakeRun() });
    const dReal = await detectInstalledVersion(process.execPath);                     // a real program, no shell: node --version
    check("engine update: detectInstalledVersion runs '<program> --version' only (no shell) and returns { ok, raw, version, build }; missing, unset or failing programs answer ok: false cleanly",
      dv.ok && dv.build === "b6100" && /version: 6100/.test(dv.raw) && runs.length === 1 && runs[0][1] === "--version" && !dMiss.ok && /not found/.test(dMiss.error) && !dBad.ok && /exit code/.test(dBad.error)
        && !dNone.ok && dReal.ok && dReal.version === process.versions.node, JSON.stringify({ dv, dMiss, dBad, dNone, dReal }));

    // ---- 2) checking: official files only, up to date or not ----
    const good = [release([asset(ASSET, URL_OK)])];
    const ck = (list, ver, more = {}) => { writeFileSync(server, ver); return checkEngineUpdate({ ...base(), fetchImpl: github(list).fetchImpl, run: fakeRun(), ...more }); };
    const same = await ck(good, "NEW"), older = await ck(good, "OLD");
    check("engine update: Check reads the installed build against the newest official release: b6200 = b6200 is upToDate: true; b6100 < b6200 is upToDate: false, with the asset's name, size and URL",
      same.ok && same.upToDate === true && same.latestTag === TAG && older.upToDate === false && older.installed.build === "b6100" && older.assetName === ASSET && older.assetSize === BYTES.length
        && older.assetUrl === URL_OK && older.targetDir === engine && !older.targetError, JSON.stringify(older));
    const errOf = async (p) => { try { await p; return null; } catch (e) { return e; } };
    const evil = [release([asset(ASSET, `https://evil.example.com/ggml-org/llama.cpp/releases/download/${TAG}/${ASSET}`), asset(ASSET, `https://github.com/someone-else/llama.cpp/releases/download/${TAG}/${ASSET}`),
      asset(ASSET, `http://github.com/ggml-org/llama.cpp/releases/download/${TAG}/${ASSET}`)])];
    const eEvil = await errOf(ck(evil, "OLD"));
    const mixed = await ck([release([asset(`llama-b6300-bin-win-vulkan-x64.zip`, "https://evil.example.com/llama-b6300-bin-win-vulkan-x64.zip")], "b6300"), ...good], "OLD");
    const eApi = await errOf(checkEngineUpdate({ ...base(), api: "https://evil.example.com/repos/ggml-org/llama.cpp/releases", fetchImpl: github(good).fetchImpl, run: fakeRun() }));
    const eApi2 = await errOf(checkEngineUpdate({ ...base(), api: "https://api.github.com/repos/someone-else/llama.cpp/releases", fetchImpl: github(good).fetchImpl, run: fakeRun() }));
    check("engine update: Check refuses files that are not official ggml-org/llama.cpp release assets (another host, another repo, http), skips a newer release that only has such files, and refuses any other release list",
      eEvil instanceof EngineUpdateError && eEvil.status === 502 && /official/.test(eEvil.message) && mixed.latestTag === TAG && mixed.assetUrl === URL_OK
        && eApi instanceof EngineUpdateError && eApi.status === 400 && eApi2 instanceof EngineUpdateError && eApi2.status === 400, `${eEvil && eEvil.message} | ${mixed.latestTag} | ${eApi && eApi.message} | ${eApi2 && eApi2.message}`);
    const progCheck = await ck(good, "OLD", { serverPath: path.join(program, "llama-cpp", "llama-server.exe") });
    check("engine update: Check still shows the versions for a llama-server in Program\\, but says the folder can't be updated from here (targetError)",
      progCheck.ok && /Program/.test(progCheck.targetError || ""), JSON.stringify(progCheck.targetError));
    writeFileSync(server, "OLD 6100");

    // ---- 3) refused while a Coder task runs ----
    const g3 = github(good); let stopped3 = 0;
    const e3 = await errOf(applyEngineUpdate({ ...base(), fetchImpl: g3.fetchImpl, run: fakeRun(), extract: fakeExtract(), isTaskActive: () => true, isBrainRunning: async () => true, stopBrain: async () => { stopped3++; } }));
    check("engine update: Update refuses with 409 while a Coder task runs, before asking GitHub, stopping the brain or touching a file",
      e3 instanceof EngineUpdateError && e3.status === 409 && g3.asked.length === 0 && stopped3 === 0 && readFileSync(server, "utf8") === "OLD 6100" && !stamps().length, e3 && e3.message);

    // ---- 4) the update itself ----
    const g4 = github(good), seen4 = [], ev = []; let saved4 = [];
    const r4 = await applyEngineUpdate({ ...base(), fetchImpl: g4.fetchImpl, run: fakeRun(), extract: fakeExtract("NEW", { seen: seen4 }),
      isBrainRunning: async () => { ev.push("asked"); return true; },
      stopBrain: async () => { ev.push(`stop:${readFileSync(server, "utf8")}:${g4.asked.includes(URL_OK)}`); return { stopped: [4242] }; },
      saveServerPath: (p) => saved4.push(p) });
    const arch4 = r4.archivedTo || "";
    check("engine update: Update downloads the official file (sha256 checked) while the brain still runs, then stops it through the injected stopBrain only",
      r4.ok && r4.stoppedBrain === true && ev.join() === "asked,stop:OLD 6100:true" && g4.asked[0] === RELEASES_API && g4.asked[1] === URL_OK && seen4.length === 1 && seen4[0].same, JSON.stringify({ ev, asked: g4.asked, seen4 }));
    check("engine update: the old engine folder is moved whole to <Archive>\\YYYY-MM-DD-llama-update-hhmmss\\llama-cpp-next before the new one goes in (the archive holds the OLD files)",
      /[\\/]\d{4}-\d{2}-\d{2}-llama-update-\d{6}[\\/]llama-cpp-next$/.test(arch4) && path.dirname(path.dirname(arch4)) === archive
        && readFileSync(path.join(arch4, "llama-server.exe"), "utf8") === "OLD 6100" && readFileSync(path.join(arch4, "ggml-base.dll"), "utf8") === "old dll", arch4);
    check("engine update: the new engine is in place and verified (--version b6200), llama-bench is there and answers, the staging folder is gone, and the settings are untouched when the path is the same",
      readFileSync(server, "utf8") === "NEW 6200" && readFileSync(path.join(engine, "ggml-base.dll"), "utf8") === "new dll" && r4.serverPath === server && r4.installedVersion === TAG && r4.previousVersion === "b6100"
        && r4.hasBench === true && r4.benchOk === true && r4.configUpdated === false && saved4.length === 0 && !leftovers(app), JSON.stringify(r4));
    // a first install (no llama-server set): <app>\bin\llama-cpp, nothing to archive, the new path is saved
    const saved4b = [], before4b = stamps().length;
    const r4b = await applyEngineUpdate({ ...base(), serverPath: "", fetchImpl: github(good).fetchImpl, run: fakeRun(), extract: fakeExtract("NEW", { bench: false }), saveServerPath: (p) => saved4b.push(p) });
    const fresh = path.join(app, "bin", "llama-cpp", "llama-server.exe");
    check("engine update: with no llama-server set, it installs into <app>\\bin\\llama-cpp, archives nothing, saves the new backend.llamaServer path, and says there is no llama-bench",
      r4b.ok && r4b.serverPath === fresh && readFileSync(fresh, "utf8") === "NEW 6200" && r4b.archivedTo === "" && r4b.stoppedBrain === false && saved4b.join() === fresh && r4b.configUpdated
        && r4b.hasBench === false && stamps().length === before4b && engineTarget("", app) === path.dirname(fresh), JSON.stringify({ r4b, saved4b }));
    // the same new path with no saveServerPath given: nothing was saved, so it must not say the settings changed (Dec 6, 2026)
    const r4n = await applyEngineUpdate({ ...base(), serverPath: "", fetchImpl: github(good).fetchImpl, run: fakeRun(), extract: fakeExtract("NEW", { bench: false }), saveServerPath: null });
    check("engine update: with no saveServerPath (nothing saved), configUpdated stays false even though the path changed", r4n.ok === true && r4n.serverPath === fresh && r4n.configUpdated === false, JSON.stringify(r4n));
    // a checksum that does not match: nothing changes and the brain keeps running
    freshEngine(); let stopped4c = 0;
    const e4c = await errOf(applyEngineUpdate({ ...base(), fetchImpl: github(good, { sha: "x" }).fetchImpl, run: fakeRun(), extract: fakeExtract(), isBrainRunning: async () => true, stopBrain: async () => { stopped4c++; } }));
    check("engine update: a download whose sha256 does not match GitHub's stops the update (502) before the brain is stopped; the old engine stays as it was",
      e4c instanceof EngineUpdateError && e4c.status === 502 && /checksum/.test(e4c.message) && stopped4c === 0 && readFileSync(server, "utf8") === "OLD 6100" && !leftovers(app), e4c && e4c.message);

    // ---- 5) the new llama-server does not run: the old engine comes back ----
    freshEngine(); const before5 = stamps().length, saved5 = [];
    const e5 = await errOf(applyEngineUpdate({ ...base(), fetchImpl: github(good).fetchImpl, run: fakeRun(), extract: fakeExtract("BAD"), saveServerPath: (p) => saved5.push(p) }));
    check("engine update: when the new llama-server fails --version, the old engine is put back from the archive intact (files and contents), the error says so, and the settings are not touched",
      e5 instanceof EngineUpdateError && e5.status === 502 && e5.rolledBack === true && /put back/.test(e5.message) && readFileSync(server, "utf8") === "OLD 6100"
        && readFileSync(path.join(engine, "ggml-base.dll"), "utf8") === "old dll" && readdirSync(engine).sort().join() === "ggml-base.dll,llama-server.exe" && saved5.length === 0
        && stamps().length === before5 && !leftovers(app), e5 && `${e5.message} ${readdirSync(engine).join()}`);

    // ---- 6) folders it never replaces ----
    const refused = (d) => { try { checkTargetDir(d, { appDir: app, root, archiveDir: archive }); return ""; } catch (e) { return e instanceof EngineUpdateError ? e.message : `other: ${e.message}`; } };
    const bad = [path.join(program, "llama-cpp"), path.parse(tmp).root, path.join(archive, "2026-12-05-llama-update-101010", "llama-cpp-next"), app, root, tmp, "llama-cpp", path.join(app, "Sessions", "x"), app + "\\..\\x"];
    const why = bad.map((d) => [d, refused(d)]);
    check("engine update: the target folder is refused when it is Program\\…, a drive root, inside the Archive, the app or workspace folder (or above them), Sessions, relative, or has '..'",
      why.every(([, w]) => w && !w.startsWith("other")) && !refused(engine) && !refused(path.join(app, "bin", "llama-cpp")), JSON.stringify(why.filter(([, w]) => !w || w.startsWith("other"))));
    let junction = "skipped";
    try {
      symlinkSync(path.join(program, "llama-cpp"), path.join(app, "sneaky"), "junction");
      junction = refused(path.join(app, "sneaky"));
    } catch (e) { junction = `skipped (${e.code})`; }
    check("engine update: a folder that really leads into Program\\ (a junction) is refused too", junction.startsWith("skipped") || /really leads to/.test(junction), junction);
    const g6 = github(good); let stopped6 = 0;
    writeFileSync(path.join(program, "llama-cpp", "llama-server.exe"), "OLD 6100");
    const e6 = await errOf(applyEngineUpdate({ ...base(), serverPath: path.join(program, "llama-cpp", "llama-server.exe"), fetchImpl: g6.fetchImpl, run: fakeRun(), extract: fakeExtract(), isBrainRunning: async () => true, stopBrain: async () => { stopped6++; } }));
    const odd = path.join(app, "odd"); mkdirSync(odd, { recursive: true }); writeFileSync(path.join(odd, "notes.txt"), "mine");
    const e6b = await errOf(applyEngineUpdate({ ...base(), serverPath: path.join(odd, "llama-server.exe"), fetchImpl: github(good).fetchImpl, run: fakeRun(), extract: fakeExtract() }));
    freshEngine(engine, { "coder.gguf": "model" });
    const e6c = await errOf(applyEngineUpdate({ ...base(), fetchImpl: github(good).fetchImpl, run: fakeRun(), extract: fakeExtract() }));
    check("engine update: Update refuses Program\\llama-cpp (400, no GitHub, no brain stop, nothing moved), a folder with no llama-server in it (409), and an engine folder that also holds .gguf models (409)",
      e6 instanceof EngineUpdateError && e6.status === 400 && g6.asked.length === 0 && stopped6 === 0 && readFileSync(path.join(program, "llama-cpp", "llama-server.exe"), "utf8") === "OLD 6100"
        && e6b instanceof EngineUpdateError && e6b.status === 409 && readFileSync(path.join(odd, "notes.txt"), "utf8") === "mine"
        && e6c instanceof EngineUpdateError && e6c.status === 409 && /\.gguf/.test(e6c.message) && existsSync(path.join(engine, "coder.gguf")), `${e6 && e6.message} | ${e6b && e6b.message} | ${e6c && e6c.message}`);

    // ---- 7) the routes, the page, and nothing automatic ----
    const srv = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8"), mod = readFileSync(path.join(HERE, "workshop_engine_update.mjs"), "utf8");
    check("engine update: POST /api/engine/check (with brainRunning) and POST /api/engine/update (409 while a task or benchmark runs; stopBrain is the Workshop's own stopBrainAndLibrarian) are wired in the server",
      /u\.pathname === "\/api\/engine\/check" \|\| u\.pathname === "\/api\/engine\/update"/.test(srv) && /\/api\/engine\/update" && \(active \|\| benchBusy\)\) return json\(409/.test(srv)
        && /brainRunning: await brainRunning\(\)/.test(srv) && /stopBrain: stopBrainAndLibrarian/.test(srv) && /saveConfig\(\{ backend: \{ llamaServer: p \} \}\)/.test(srv), "");
    const others = readdirSync(HERE).filter((f) => /^workshop_.*\.mjs$/.test(f) && !/^workshop_selftest/.test(f) && f !== "workshop_engine_update.mjs" && f !== "workshop_server.mjs")
      .filter((f) => /checkEngineUpdate|applyEngineUpdate|\/api\/engine\//.test(readFileSync(path.join(HERE, f), "utf8")) && f !== "workshop_page_script_advanced.mjs");
    check("engine update: nothing checks or updates on its own: the routes are called only from the two buttons' click handlers, and no other module (start-up, timers) calls the update code",
      (srv.match(/checkEngineUpdate\(/g) || []).length === 1 && (srv.match(/applyEngineUpdate\(/g) || []).length === 1 && !others.length
        && (SCRIPT_ADVANCED.match(/postJson\("\/api\/engine\//g) || []).length === 2 && /\$\("aEngineCheck"\)\.onclick = async \(\) => \{[\s\S]*?postJson\("\/api\/engine\/check"/.test(SCRIPT_ADVANCED)
        && /\$\("aEngineUpdate"\)\.onclick = async \(\) => \{[\s\S]*?postJson\("\/api\/engine\/update"/.test(SCRIPT_ADVANCED), others.join());
    const noImageKill = readdirSync(HERE).filter((f) => /\.(mjs|cjs)$/.test(f) && !/^workshop_selftest/.test(f)).filter((f) => /taskkill[^\n]*\/IM/i.test(readFileSync(path.join(HERE, f), "utf8")));
    check("engine update: no taskkill /IM anywhere in the Workshop's code (the brain is stopped by its own port's PID only)", !noImageKill.length && !/taskkill/i.test(mod), noImageKill.join());
    check("engine update: Settings → Advanced has a Check button, a status line and a hidden Update button right under the llama-server row",
      /id="aServerB"[^>]*>Browse…<\/button><\/span><\/div>\s*<div class="frow"><span class="flabel" data-i18n="adv\.engine">[^<]*<\/span><button type="button" class="sbtn" id="aEngineCheck" data-i18n="adv\.engineCheck">[^<]*<\/button><button type="button" class="sbtn primary" id="aEngineUpdate" data-i18n="adv\.engineUpdate" hidden disabled>/.test(PAGE)
        && /<div class="probeout" id="aEngineOut" role="status"><\/div>/.test(PAGE), "");
    // the buttons' own code against a pretend page
    const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8").replace(/^\uFEFF/, ""));
    const code = cut(SCRIPT_ADVANCED, "let engineCheck = null;", "\n// ---- Safety ----");
    const page = (answers, { yes = true } = {}) => {
      const el = {}; const $ = (id) => (el[id] ||= { id, value: "", textContent: "", className: "", hidden: false, disabled: false });
      $("aEngineUpdate").hidden = true; $("aEngineUpdate").disabled = true; $("aServer").value = "C:\\Old\\llama-server.exe";
      const asked = [], confirms = [], during = [], draft = { backend: { llamaServer: "C:\\Old\\llama-server.exe" } }, SET = { config: { backend: { llamaServer: "C:\\Old\\llama-server.exe" } } };
      const t = (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] !== undefined ? String(v[n]) : m));
      const msg = (id, text, kind) => { $(id).textContent = text || ""; $(id).className = kind || ""; };
      const postJson = async (p) => { asked.push(p); during.push({ text: $("aEngineOut").textContent, check: $("aEngineCheck").disabled, upd: $("aEngineUpdate").disabled }); const a = answers[p]; if (a instanceof Error) throw a; return a; };
      new Function("$", "t", "msg", "postJson", "vConfirm", "setDraft", "SET", code)($, t, msg, postJson, async (q) => { confirms.push(q.message); return yes; }, draft, SET);   // the page's own dialog (Dec 8, 2026)
      return { $, asked, confirms, during, draft, SET };
    };
    const chk = { ok: true, installed: { ok: true, build: "b6100" }, latestTag: TAG, assetName: ASSET, assetSize: 52428800, upToDate: false, targetDir: "C:\\Eng", brainRunning: true };
    const done = { ok: true, stoppedBrain: true, archivedTo: "D:\\Demo\\Archive\\2026-12-05-llama-update-101010\\Eng", serverPath: "C:\\Eng\\llama-server.exe", hasBench: true, installedVersion: TAG };
    const u1 = page({ "/api/engine/check": chk, "/api/engine/update": done });
    await u1.$("aEngineCheck").onclick();
    const shown = { text: u1.$("aEngineOut").textContent, hidden: u1.$("aEngineUpdate").hidden, dis: u1.$("aEngineUpdate").disabled };
    await u1.$("aEngineUpdate").onclick();
    check("engine update (page): Check shows installed vs newest release, the file and its size, and reveals Update; Update asks first, naming the running brain, shows 'Stopping brain & updating llama.cpp…' with both buttons off",
      u1.asked.join() === "/api/engine/check,/api/engine/update" && /b6100/.test(shown.text) && shown.text.includes(TAG) && shown.text.includes(ASSET) && /50 MB/.test(shown.text) && shown.hidden === false && shown.dis === false
        && u1.confirms.length === 1 && u1.confirms[0] === en["adv.engineConfirmBrain"] && /currently running and will be stopped/.test(en["adv.engineConfirmBrain"])
        && u1.during[1].text === en["adv.engineUpdatingBrain"] && u1.during[1].check === true && u1.during[1].upd === true, JSON.stringify({ shown, c: u1.confirms, d: u1.during }));
    check("engine update (page): after the update the verified version and the archive path are shown, the brain-stopped note too, the new llama-server path fills the box and the draft, and Update hides again",
      u1.$("aEngineOut").textContent.includes(TAG) && u1.$("aEngineOut").textContent.includes(done.archivedTo) && u1.$("aEngineOut").textContent.includes(en["adv.engineBrainStopped"]) && u1.$("aEngineOut").className === "probeout ok"
        && u1.$("aServer").value === done.serverPath && u1.draft.backend.llamaServer === done.serverPath && u1.SET.config.backend.llamaServer === done.serverPath && u1.$("aEngineUpdate").hidden === true && u1.$("aEngineCheck").disabled === false, u1.$("aEngineOut").textContent);
    const u2 = page({ "/api/engine/check": { ...chk, upToDate: true, installed: { build: TAG } } });
    await u2.$("aEngineCheck").onclick();
    const u3 = page({ "/api/engine/check": { ...chk, brainRunning: false } }, { yes: false });
    await u3.$("aEngineCheck").onclick(); await u3.$("aEngineUpdate").onclick();
    const u4 = page({ "/api/engine/check": chk, "/api/engine/update": new Error("A task or benchmark is running; wait for it to finish (or stop it) before updating llama.cpp.") });
    await u4.$("aEngineCheck").onclick(); await u4.$("aEngineUpdate").onclick();
    check("engine update (page): up to date keeps Update hidden; with the brain stopped it asks the plain archive-and-replace question, and No sends nothing; a refusal (409) is shown as an error and both buttons come back",
      u2.$("aEngineUpdate").hidden === true && u2.$("aEngineOut").className === "probeout ok" && u3.confirms[0] === en["adv.engineConfirm"].replace("{latest}", TAG) && u3.asked.join() === "/api/engine/check"
        && u4.$("aEngineOut").className === "probeout err" && /A task or benchmark is running/.test(u4.$("aEngineOut").textContent) && u4.$("aEngineUpdate").disabled === false && u4.$("aEngineCheck").disabled === false,
      JSON.stringify({ u3: u3.confirms, u4: u4.$("aEngineOut").textContent }));
    // the words, in every language
    const loc = path.join(HERE, "locales"), keys = Object.keys(en).filter((k) => k.startsWith("adv.engine"));
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
    const missing = readdirSync(loc).filter((f) => f.endsWith(".json")).flatMap((f) => { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8").replace(/^\uFEFF/, "")); return keys.filter((k) => typeof d[k] !== "string" || !d[k] || ph(d[k]) !== ph(en[k])).map((k) => `${f}:${k}`); });
    check(`engine update: all ${keys.length} adv.engine* words are in all 13 language files with the same {placeholders}`, keys.length === 20 && readdirSync(loc).filter((f) => f.endsWith(".json")).length === 13 && !missing.length, missing.join(", "));
  } finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
}

export { engineUpdateTests };
