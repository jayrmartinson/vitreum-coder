// workshop_selftest_final.mjs — 11. the self-test, part 10 (Day 3B, Nov 20, 2026): the Lab header, the card wheel behind
// the lip and the two painted switches; the wizard's walkthrough (the model for this PC first, no raw connection errors,
// the engine install from official llama.cpp releases only, the two services it may start); the rules file; the Demo's
// prompt kept byte for byte and a clean one elsewhere; every module small enough to read in one pass; and a real boot of
// a fresh copy in a throwaway folder with no settings file. Made-up servers on this PC only; no internet.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { PAGE } from "./workshop_page.mjs";
import { CSS_PLATE } from "./workshop_page_css_plate.mjs";
import { CSS_SHELF } from "./workshop_page_css_shelf.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";
import { backendStatus, checkEngineUrl, installEngine, pickAssets, startService } from "./workshop_wizard_engine.mjs";
import { makeJobs, wizardRoute } from "./workshop_wizard_api.mjs";
import { rulesSave } from "./workshop_settings_api.mjs";
import { FenceError, fence } from "./workshop_fence.mjs";
import { systemPrompt } from "./workshop_window.mjs";
import { buildConfig } from "./workshop_config.mjs";
import { READ_TOOLS, BUILD_TOOLS } from "./workshop_tools.mjs";
import { publicTools } from "./workshop_prompt_generic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 30)); return f(); };
const LEAKS = /\bRiley\b|\bAlice\b|\bNico\b|\bNova\b|\bRemy\b|Advisor|D:\\Demo|D:\\\\Demo|\bDemo\b/;   // the self-test profile's names and root
const sha = (s) => createHash("sha256").update(s).digest("hex");
// one GET with exactly these headers (a browser's Origin included), answered with its status code
const statusOf = (port, p, headers) => new Promise((res) => { const q = http.get({ host: "127.0.0.1", port, path: p, headers }, (r) => { r.resume(); res(r.statusCode); }); q.on("error", () => res(0)); });
const readSafe = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const Readable_from = (s) => Readable.from([Buffer.from(s)]);                    // a small readable body for the route checks

// every spelling of one folder's path that the page or a JSON answer can carry (slashes or backslashes, backslashes doubled for JSON,
// and its real path if the temp folder is reached through a link), taken out of the text, letter case ignored
function scrubPaths(text, dir) {
  const forms = new Set();
  for (const d of [dir, (() => { try { return realpathSync.native(dir); } catch { return dir; } })()]) {
    const fwd = d.replaceAll("\\", "/"), back = fwd.replaceAll("/", "\\");
    for (const f of [fwd, back, back.replaceAll("\\", "\\\\")]) forms.add(f);
  }
  let out = String(text);
  for (const f of [...forms].sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "<tmp>");
  return out;
}

async function finalTests(check) {
  const markup = PAGE.slice(PAGE.indexOf("</style>"), PAGE.indexOf("<script>"));
  const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  const rules = cssRules(PAGE.slice(PAGE.indexOf("<style>") + 7, PAGE.indexOf("</style>"))), body = (sel) => rules.filter((r) => r.sel === sel).map((r) => r.body).join(";");

  // ---- Part 1: the Lab ----
  check("Lab header: the gear sits ABOVE the thread-list button (one narrow column), SANDBOX sits BELOW the workspace title", /flex-direction:column/.test(body(".lstack")) && /flex-direction:column/.test(body(".tblock"))
    && markup.indexOf('id="setBtn"') < markup.indexOf('id="sideBtn"') && markup.indexOf('class="brand"') < markup.indexOf('id="sbBadge"') && /<span class="lstack">/.test(markup), "the header stacks are not as asked");
  const lip = cssRules(CSS_SHELF);
  const z = (sel) => Number((lip.filter((r) => r.sel === sel).map((r) => r.body).join(";").match(/z-index:(\d+)/g) || []).pop()?.slice(8));
  // Pass 5A (Nov 21, 2026) moved the card wheel off the shelf into the bench's lower-right corner (workshop_selftest_pass5a.mjs)
  check("card wheel: no longer behind the shelf's front lip (Pass 5A moved it to the bench); the lip still lets every click through (pointer-events:none)", isNaN(z(".rolo")) && z(".shlegs") === 2 && z(".mag,.rolo") === 3
    && !/id="roloBtn"/.test(markup.slice(markup.indexOf('<div class="shelf"'), markup.indexOf("</aside>"))) && /pointer-events:none/.test(lip.find((r) => r.sel === ".shback,.shlegs").body), `${z(".rolo")} ${z(".shlegs")}`);
  const comp = cssRules(CSS_COMPOSER), labPic = (f) => comp.filter((r) => r.body.includes(`/assets/${f}`));
  const SPRITES = ["inspect_build_lever.webp", "inspect_build_lever_right.webp", "pin_lever.webp", "pin_lever_up.webp"];
  check("switches: the painted Inspect/Build lever and the round Pin lever (both frames of each) load only under [data-theme=lab]", SPRITES.every((f) => labPic(f).length >= 1 && labPic(f).every((r) => r.sel.startsWith(":where([data-theme=lab])")))
    && !/inspect_build_lever|pin_lever/.test(PAGE.replace(/:where\(\[data-theme=lab\]\)[^{]*\{[^}]*\}/g, "")), "a sprite outside the Lab");
  const ruleOf = (sel) => comp.filter((r) => r.sel === sel).map((r) => r.body).join(";");
  check("switches (Pass 3D): two drawn frames, swapped, never mirrored or animated: Build shows inspect_build_lever_right, a pinned or open Pin shows pin_lever_up; the other frame rides along as a 0-size layer so both are loaded before the first click",
    /background-image:url\(\/assets\/inspect_build_lever\.webp\),url\(\/assets\/inspect_build_lever_right\.webp\);background-size:contain,0 0/.test(ruleOf(":where([data-theme=lab]) .throw"))
    && /^background-image:url\(\/assets\/inspect_build_lever_right\.webp\),url\(\/assets\/inspect_build_lever\.webp\)$/.test(ruleOf(":where([data-theme=lab]) .dock.build .throw"))
    && /background-image:url\(\/assets\/pin_lever\.webp\),url\(\/assets\/pin_lever_up\.webp\);background-size:contain,0 0/.test(ruleOf(":where([data-theme=lab]) .clip::before"))
    && /^background-image:url\(\/assets\/pin_lever_up\.webp\),url\(\/assets\/pin_lever\.webp\)$/.test(ruleOf(":where([data-theme=lab]) .tool:is(.pinned,[aria-expanded=true]) .clip::before"))
    && /transition:none/.test(ruleOf(".throw")) && /transition:none/.test(ruleOf(".clip::before")) && !/scale[XY]\(-1\)/.test(comp.filter((r) => /throw|clip/.test(r.sel)).map((r) => r.body).join())
    && /\$\("pinBtn"\)\.classList\.toggle\("pinned", pins\.length > 0\)/.test(scripts) && /\.bat\{display:none\}/.test(CSS_COMPOSER), "frame rules missing");
  const webp = (f) => { try { const b = readFileSync(path.join(HERE, "assets", f)); return b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP" ? b.length : 0; } catch { return -1; } };
  check("assets: the two cut-out switches and the straightened bench wood are WebP pictures in assets\\ (when the pictures are installed)", !existsSync(path.join(HERE, "assets")) || [...SPRITES, "bench_wood.webp"].every((f) => webp(f) > 1000),
    ["inspect_build_lever.webp", "pin_lever.webp", "bench_wood.webp"].map((f) => `${f}:${webp(f)}`).join(" "));
  check("Lab: the plate's new layout uses no Lab picture outside [data-theme=lab]", !cssRules(CSS_PLATE).some((r) => /url\(\/assets\//.test(r.body) && !r.sel.startsWith(":where([data-theme=lab])")), "");

  // ---- Part 2: the walkthrough ----
  check("wizard: 'Recommended for your PC' comes first with why (its settings now show in the 'Selected: …' line, Pass 4B.1); every other model waits under 'Other compatible models'",
    /<div class='recbox'><div class='rechead'>/.test(scripts) && scripts.indexOf("'recbox'") < scripts.indexOf("<details class='others'") && /cat\.whyGpu/.test(scripts) && !/cat\.recSets/.test(scripts) && /cat\.others/.test(scripts), "order not as asked");
  check("wizard: llama.cpp is marked 'Recommended — all-in-one, no extra app needed'; Finish has 'Start the brain right now' (on when the managed brain is ready)",
    /be\.llamacppRec/.test(scripts) && /id="wStartNow"/.test(PAGE) && /\$\("wStartNow"\)\.checked && /.test(scripts) && /id="wSave" class="primary" data-i18n="wiz\.finish"[^>]*>Finish</.test(PAGE), "missing");
  const refused = async () => { const e = new Error("fetch failed"); e.cause = { code: "ECONNREFUSED" }; throw e; };
  const sOllama = await backendStatus("ollama", "", { detect: () => ({ installed: false, cli: "" }), fetchImpl: refused });
  const sStopped = await backendStatus("lmstudio", "", { detect: () => ({ installed: true, cli: "/x/lms" }), fetchImpl: refused });
  const sRunning = await backendStatus("ollama", "", { detect: () => ({ installed: true, cli: "/x/ollama" }), fetchImpl: async () => new Response(JSON.stringify({ models: [{ name: "qwen3.5:4b" }] })) });
  const en = readFileSync(path.join(HERE, "locales", "en.json"), "utf8");
  check("wizard: a refused connection is a state (missing / stopped / running), never a raw ECONNREFUSED on the page", sOllama.state === "missing" && sStopped.state === "stopped" && sStopped.canStart === true && sRunning.state === "running" && sRunning.models[0] === "qwen3.5:4b"
    && !/ECONNREFUSED/.test(JSON.stringify([sOllama, sStopped, sRunning]) + en + scripts) && /https:\/\/ollama\.com\/download/.test(sOllama.link), JSON.stringify([sOllama.state, sStopped.state, sRunning.state]));
  check("wizard: the guides are plain steps (download, install, 'Check again'; LM Studio's Developer icon -> Status: Running)", /"guide\.lmStep3": "Turn on its server: click the Developer icon/.test(en) && /"guide\.checkAgain": "Check again"/.test(en) && /data-g='check'/.test(scripts), "");
  // the engine install: official GitHub release files only
  const ok = "https://github.com/ggml-org/llama.cpp/releases/download/b11292/llama-b11292-bin-win-cuda-12.4-x64.zip";
  const badUrls = ["https://github.com/evil/llama.cpp/releases/download/b11292/llama-b11292-bin-win-cuda-12.4-x64.zip", "http://github.com/ggml-org/llama.cpp/releases/download/b11292/llama-b11292-bin-win-cpu-x64.zip",
    "https://github.com/ggml-org/llama.cpp/releases/download/b11292/llama-b11292-bin-win-cpu-x64.exe", "https://github.com/ggml-org/llama.cpp/releases/download/b11292/../../evil.zip", "https://example.com/llama-b1-bin-win-cpu-x64.zip"];
  check("engine: only official ggml-org/llama.cpp release files (another repo, http, an .exe, '..', another host: refused)", checkEngineUrl(ok) && checkEngineUrl("https://github.com/ggml-org/llama.cpp/releases/download/b11292/cudart-llama-bin-win-cuda-12.4-x64.zip") && badUrls.every((u) => !checkEngineUrl(u)), badUrls.filter(checkEngineUrl).join(" "));
  const A = (name) => ({ name, browser_download_url: `https://github.com/ggml-org/llama.cpp/releases/download/b11292/${name}`, size: 100, digest: "sha256:" + "a".repeat(64) });
  const rel = { tag_name: "b11292", assets: ["llama-b11292-bin-win-cuda-12.4-x64.zip", "llama-b11292-bin-win-cuda-13.4-x64.zip", "cudart-llama-bin-win-cuda-12.4-x64.zip", "cudart-llama-bin-win-cuda-13.4-x64.zip", "llama-b11292-bin-win-vulkan-x64.zip", "llama-b11292-bin-win-cpu-x64.zip", "llama-b11292-bin-macos-arm64.tar.gz", "llama-b11292-bin-ubuntu-x64.tar.gz", "llama-b11292-bin-ubuntu-vulkan-x64.tar.gz"].map(A)
    .concat([{ name: "llama-b11292-bin-win-cpu-x64.zip", browser_download_url: "https://evil.example/llama-b11292-bin-win-cpu-x64.zip" }]) };
  const names = (o) => pickAssets(rel, o).assets.map((a) => a.name).join("+");
  check("engine: the right build for each PC (Windows+NVIDIA: CUDA 12 + its runtime; Windows: Vulkan; Mac: Apple Silicon; Linux: CPU, or Vulkan with a card)",
    names({ platform: "win32", arch: "x64", nvidia: true }) === "llama-b11292-bin-win-cuda-12.4-x64.zip+cudart-llama-bin-win-cuda-12.4-x64.zip" && names({ platform: "win32", arch: "x64" }) === "llama-b11292-bin-win-vulkan-x64.zip"
    && names({ platform: "darwin", arch: "arm64" }) === "llama-b11292-bin-macos-arm64.tar.gz" && names({ platform: "linux", arch: "x64" }) === "llama-b11292-bin-ubuntu-x64.tar.gz" && names({ platform: "linux", arch: "x64", nvidia: true }) === "llama-b11292-bin-ubuntu-vulkan-x64.tar.gz"
    && pickAssets({ assets: [{ name: "llama-b1-bin-win-cpu-x64.zip", browser_download_url: "https://evil.example/llama-b1-bin-win-cpu-x64.zip" }] }, { platform: "win32" }).assets.length === 0, names({ platform: "win32", arch: "x64", nvidia: true }));
  // a full install from a made-up release on this PC: the list, a .tar.gz with llama-server inside, unpacked into bin\llama-cpp
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-final-")), pack = path.join(tmp, "pack"), app = path.join(tmp, "app");
  mkdirSync(path.join(pack, "build", "bin"), { recursive: true }); mkdirSync(app);
  writeFileSync(path.join(pack, "build", "bin", process.platform === "win32" ? "llama-server.exe" : "llama-server"), "#!/bin/sh\necho fake\n");
  const tgz = path.join(tmp, "engine.tar.gz"), tr = spawnSync("tar", ["-czf", tgz, "-C", pack, "build"], { windowsHide: true });
  const zbytes = existsSync(tgz) ? readFileSync(tgz) : Buffer.alloc(0), zsha = sha(zbytes);
  let digest = zsha;
  const gh = await serve((req, res) => {
    const base = `http://127.0.0.1:${gh.address().port}`;
    if (req.url === "/repos/latest") return res.end(JSON.stringify({ tag_name: "b9", assets: [{ name: "llama-b9-bin-ubuntu-x64.tar.gz", browser_download_url: `${base}/dl/llama-b9-bin-ubuntu-x64.tar.gz`, size: zbytes.length, digest: "sha256:" + digest }] }));
    if (req.url === "/dl/llama-b9-bin-ubuntu-x64.tar.gz") { res.writeHead(302, { Location: "/cdn/engine" }); return res.end(); }
    if (req.url === "/cdn/engine") { res.writeHead(200, { "Content-Length": String(zbytes.length) }); return res.end(zbytes); }
    res.writeHead(404); res.end();
  });
  const base = `http://127.0.0.1:${gh.address().port}`, local = (u) => u.hostname === "127.0.0.1", jobs = makeJobs();
  const opts = { appDir: app, platform: "linux", arch: "x64", api: base + "/repos/latest", urlOk: (u) => u.startsWith(base + "/dl/"), hostOk: local };
  await installEngine(jobs, opts); await until(() => jobs.view().state !== "running");
  const v1 = jobs.view();
  check("engine: downloads the build (redirect followed), checks GitHub's sha256, unpacks it with tar into bin\\llama-cpp and finds llama-server", tr.status === 0 && v1.state === "done" && existsSync(v1.path) && /bin[\\/]llama-cpp[\\/]build[\\/]bin[\\/]llama-server/.test(v1.path)
    && existsSync(path.join(app, "bin")) && !readdirSync(path.join(app, "bin")).some((f) => /\.part$|\.tar\.gz$|^\.llama-cpp-new/.test(f)), JSON.stringify([tr.status, v1.state, v1.error, v1.path]));
  await installEngine(jobs, opts); await until(() => jobs.view().state !== "running");
  const binList = existsSync(path.join(app, "bin")) ? readdirSync(path.join(app, "bin")) : [];
  check("engine: installing again keeps the older engine (renamed llama-cpp.old-…), never deletes it", jobs.view().state === "done" && binList.some((f) => /^llama-cpp\.old-\d+$/.test(f)), binList.join(" "));
  digest = "0".repeat(64); const app2 = path.join(tmp, "app2"); mkdirSync(app2);
  await installEngine(jobs, { ...opts, appDir: app2 }); await until(() => jobs.view().state !== "running");
  check("engine: a checksum that does not match GitHub's stops the install and removes the download", jobs.view().state === "error" && /checksum/.test(jobs.view().error) && !existsSync(path.join(app2, "bin", "llama-cpp")), JSON.stringify(jobs.view()));
  await installEngine(jobs, { ...opts, appDir: app2, urlOk: checkEngineUrl }); await until(() => jobs.view().state !== "running");
  check("engine: with the real rules, a release file that is not on github.com/ggml-org/llama.cpp is refused", jobs.view().state === "error" && /official/.test(jobs.view().error), JSON.stringify(jobs.view()));
  const strictJobs = makeJobs(); await installEngine(strictJobs, { appDir: app2, platform: "linux", api: base + "/repos/latest" }); await until(() => strictJobs.view().state !== "running");
  check("engine: with the real rules the release list must come from GitHub itself (https, github.com hosts only)", strictJobs.view().state === "error" && /not GitHub's/.test(strictJobs.view().error), JSON.stringify(strictJobs.view()));
  gh.closeAllConnections?.(); gh.close();
  // the services the wizard may start
  const spawned = []; const fakeSpawn = (cmd, args) => { spawned.push([cmd, args]); return { on() {}, unref() {} }; };
  const det = (name) => ({ installed: true, cli: name === "ollama" ? "/opt/ollama" : "/home/u/.lmstudio/bin/lms" });
  startService("ollama", { detect: det, spawnImpl: fakeSpawn }); startService("lmstudio", { detect: det, spawnImpl: fakeSpawn });
  const refusedSvc = ["calc", "cmd", "__proto__", "ollama serve; rm", "", "constructor"].map((n) => { try { startService(n, { detect: det, spawnImpl: fakeSpawn }); return false; } catch (e) { return /Only Ollama's or LM Studio's own server/.test(e.message); } });
  check("services: only 'ollama serve' and 'lms server start', with the program found on this PC; any other name is refused", JSON.stringify(spawned) === JSON.stringify([["/opt/ollama", ["serve"]], ["/home/u/.lmstudio/bin/lms", ["server", "start"]]]) && refusedSvc.every(Boolean), JSON.stringify(spawned));
  let out = null; const json = (status, o) => { out = { status, body: o }; };
  const fakeReq = (b) => Object.assign(Readable_from(JSON.stringify(b)), { method: "POST", headers: {} });
  await wizardRoute(fakeReq({ service: "powershell" }), new URL("http://127.0.0.1/api/wizard/start-service"), json, async () => []);
  const r1 = out; await wizardRoute(fakeReq({ type: "evil" }), new URL("http://127.0.0.1/api/wizard/backend-status"), json, async () => []);
  check("services: the routes refuse other programs and other backends with 400", r1.status === 400 && out.status === 400, JSON.stringify([r1, out]));

  // ---- the rules file ----
  const rd = mkdtempSync(path.join(tmp, "rules-")); writeFileSync(path.join(rd, "AGENTS.md"), "old rules\n");
  const s1 = rulesSave("new rules\r\nline two", rd), refusedRules = [null, 7, "x".repeat(70000), "bad \u0001 char"].map((v) => { try { rulesSave(v, rd); return false; } catch { return true; } });
  check("rules: PUT /api/rules saves AGENTS.md (old copy in AGENTS.bak.md first, line ends made plain); not text, over 64 KB or control characters: refused",
    s1.ok && readSafe(path.join(rd, "AGENTS.md")) === "new rules\nline two" && readSafe(path.join(rd, "AGENTS.bak.md")) === "old rules\n" && refusedRules.every(Boolean), JSON.stringify(refusedRules));
  const blockedW = (p) => { try { fence(p, { write: true }); return false; } catch (e) { return e instanceof FenceError; } };
  check("rules: the Coder can't write AGENTS.md, its backup, or the engine folder (bin\\)", blockedW("D:\\Demo\\Workshop\\AGENTS.md") && blockedW("D:\\Demo\\Workshop\\AGENTS.bak.md") && blockedW("D:\\Demo\\Workshop\\bin\\llama-cpp\\x.json"), "");

  // ---- Part 4: every install, the demo profile with its companions included, gets the generic words ----
  const demoText = systemPrompt("build", "RULES-X") + systemPrompt("inspect", "RULES-X");
  check("prompt: the demo profile (owner and companions set) gets the generic system prompt, naming no owner or companion, byte for byte as pinned here (prompt cache kept); the tool texts are pinned too",
    sha(systemPrompt("build", "RULES-X")) === "bccabc902a51474ab1dce204484873dc85d1960d29d183e6072dc80e353e6d8e" && sha(systemPrompt("inspect", "RULES-X")) === "82a939b2cd4972e2433873799a777a45984a7b6ef894ffbfb9ca28d69108c5bd"
    && !/(Riley|Alice|Nico|Nova|Remy)/.test(demoText) && /^You are the Workshop Lead: a local engineering helper for the project in /.test(demoText)
    && sha(JSON.stringify([...READ_TOOLS, ...BUILD_TOOLS])) === "d2114a81b697f7f798925f1b5dfdda5804e857f670e2a305ca76daf1bee2fe8b", sha(systemPrompt("build", "RULES-X")));
  const fresh = buildConfig({}, "/home/me/vitreum/Workshop"), gp = systemPrompt("build", "", fresh) + systemPrompt("inspect", "", fresh);
  const gt = JSON.stringify(publicTools([...READ_TOOLS, ...BUILD_TOOLS], { root: fresh.root, code: "Program", app: "Workshop" }));
  check("prompt: a fresh install's system prompt and tool texts name no person, companion, Advisor or Demo path", !LEAKS.test(gp) && !LEAKS.test(gt) && /project in \\home\\me\\vitreum|project in \/home\/me\/vitreum/.test(gp) && /## 4\. Decisions or Next Steps\n/.test(gp), (gp.match(LEAKS) || gt.match(LEAKS) || [""])[0]);
  check("Open Desk: hidden on an install without companions; unchanged for the Demo", /if \(I18N\.vars\.desk === false\) \{ \$\("deskL"\)\.style\.display = "none"/.test(scripts) && /desk: FENCE\.companions\.size > 0/.test(readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8")), "");
  // every module small enough for a local model to read in one call
  const mods = readdirSync(HERE).filter((f) => /^workshop_.*\.mjs$|\.cjs$/.test(f)).map((f) => ({ f, kb: statSync(path.join(HERE, f)).size / 1024, lines: readFileSync(path.join(HERE, f), "utf8").split("\n").length }));
  const big = mods.filter((m) => m.kb > 34 || m.lines > 600);
  check(`modules: all ${mods.length} are at most 34 KB and 600 lines (largest ${Math.max(...mods.map((m) => m.kb)).toFixed(1)} KB)`, !big.length, big.map((m) => `${m.f} ${m.kb.toFixed(1)} KB`).join(" "));

  // ---- a fresh copy, booted for real in a throwaway folder, no settings file ----
  const root = path.join(tmp, "fresh"), wdir = path.join(root, "Workshop");
  mkdirSync(path.join(wdir, "locales"), { recursive: true });
  for (const f of readdirSync(HERE)) if (/^workshop_.*\.mjs$|^launch_workshop_brain\.cjs$/.test(f)) copyFileSync(path.join(HERE, f), path.join(wdir, f));
  copyFileSync(path.join(HERE, "locales", "en.json"), path.join(wdir, "locales", "en.json"));
  const port = await new Promise((res) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  const child = spawn(process.execPath, [path.join(wdir, "workshop_lead.mjs"), `--port=${port}`], { cwd: root, windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const up = await until(() => /is open on http:\/\/127\.0\.0\.1:\d+/.test(log) || child.exitCode !== null, 15000);
  let html = "", cfg = null; const origins = [];
  try {
    if (up && child.exitCode === null) {
      html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
      const token = (html.match(/const TOKEN = "([0-9a-f]{48})"/) || [])[1];
      cfg = await (await fetch(`http://127.0.0.1:${port}/api/config`, { headers: { "x-lead-token": token } })).json();
      for (const o of [`http://127.0.0.1:${port}`, `http://localhost:${port}`, "https://evil.example", "null", `http://127.0.0.1:${port + 1}`, `http://127.0.0.1:${port}.evil.example`])
        origins.push(await statusOf(port, "/api/config", { "x-lead-token": token, Origin: o }));
    }
  } catch (e) { log += `\n(fetch: ${e.message})`; }
  finally { try { child.kill(); } catch {} }
  check("fresh boot: a copy with no workshop_config.json starts cleanly on its own port and serves the page", !!html && /<html lang="en"/.test(html) && !/did not start/.test(log), log.slice(-300));
  check("fresh boot: setupComplete is false, so the setup wizard opens first (firstRun: true in the page and in /api/config)", cfg?.firstRun === true && cfg?.config?.setupComplete === false && /"firstRun":true/.test(html), JSON.stringify(cfg && { firstRun: cfg.firstRun, sc: cfg.config?.setupComplete }));
  // the throwaway folder sits in this PC's own temp folder (on Windows C:\Users\<name>\AppData\Local\Temp), so its path
  // can hold the PC owner's name: take out exactly that path, in every spelling the page and JSON use, then look for leaks
  const scrubbed = scrubPaths(html, tmp) + "\n" + scrubPaths(JSON.stringify(cfg), tmp), leak = (scrubbed.match(LEAKS) || [""])[0];
  check("fresh boot: no Riley, Alice, Nico, Nova, Remy, Advisor or D:\\Demo anywhere in the page or the settings it serves (the throwaway temp folder's own path aside)", !!html && !!cfg && !leak && /"desk":false/.test(html), leak + (leak ? ` …${scrubbed.slice(Math.max(0, scrubbed.search(LEAKS) - 60), scrubbed.search(LEAKS) + 20)}` : ""));
  check("Origin: an /api/ call that names another page is refused with 403, even with the right token (only http://127.0.0.1:<port> or http://localhost:<port>)", origins.join(",") === "200,200,403,403,403,403", origins.join(","));
  check("fresh boot: nothing was written into the throwaway app folder but what was copied (no settings file made by starting)", !existsSync(path.join(wdir, "workshop_config.json")), readdirSync(wdir).filter((f) => !/^workshop_|^launch_|^locales$/.test(f)).join(" "));
  await until(() => child.exitCode !== null || child.signalCode !== null, 3000);
  rmSync(tmp, { recursive: true, force: true });
}

export { finalTests, scrubPaths };
