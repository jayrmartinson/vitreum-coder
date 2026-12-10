// workshop_selftest_wizard.mjs — 11. the self-test, part 8 (Day 3A, Nov 20, 2026): the Lab fixes (no palette button, the
// gear under the tape, the two-click Stop wording), the clean looks' thread list and plain readout, the first run
// (setupComplete), the model catalog matched to five made-up PCs, and the wizard's routes: only catalog URLs and tags,
// no path tricks, behind the page token, not a Coder tool. Downloads and pulls run against made-up servers on this PC
// in a throwaway folder; nothing is fetched from the internet.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { CSS_THEMES } from "./workshop_themes.mjs";
import { CSS_SHELF } from "./workshop_page_css_shelf.mjs";
import { API_STARTERS, MODELS, TIERS, catalogFor } from "./workshop_catalog.mjs";
import { FENCE, buildConfig, needsSetup, publicDefaults } from "./workshop_config.mjs";
import { HOUSE_PROFILE } from "./workshop_selftest_profile.mjs";
import { checkDest, findLlamaServer, makeJobs, wizardRoute } from "./workshop_wizard_api.mjs";
import { SMI_FIELDS, smiRows, startServer } from "./workshop_server.mjs";
import { BUILD_TOOLS, READ_TOOLS } from "./workshop_tools.mjs";
import { FenceError, fence } from "./workshop_fence.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const P = ":root:not([data-theme=lab])";
const GiB = 1024;
// a fake request (a readable body) and a json() that keeps the answer
const fakeReq = (method, body = "") => Object.assign(Readable.from(body ? [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))] : []), { method, headers: {} });
// a selector list split at its own commas only (not those inside :is(…) or :where(…))
const topLevel = (sel) => { const out = []; let depth = 0, cur = ""; for (const ch of sel) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; };

async function call(method, p, body, jobs) {
  let out = null; const json = (status, o) => { out = { status, body: o }; };
  await wizardRoute(fakeReq(method, body), new URL("http://127.0.0.1" + p), json, async () => [], jobs);
  return out;
}
const until = async (f, ms = 4000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return f(); };
const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });

async function wizardTests(check) {
  const markup = PAGE.slice(PAGE.indexOf("</style>"), PAGE.indexOf("<script>"));
  const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));

  // ---- Part 1: the Lab ----
  check("Day 3A: the palette ('Change the look') button and its menu are gone; the look is picked in Settings", !/id="themeBtn"|id="themePop"|class="themepop"/.test(PAGE) && !("theme.switch" in en) && /id="sThemes"/.test(PAGE), "still there");
  check("Day 3A/3B: one gear button (Day 3B: above the thread-list button, with the SANDBOX tape under the title)", (PAGE.match(/class="iconbtn"/g) || []).length === 2
    && /<span class="lstack"><button id="setBtn"[^\n]*\n\s*<button id="sideBtn"/.test(markup) && /<span class="tblock"><span class="brand"[^\n]*\n\s*<span id="sbBadge"/.test(markup), "the header is not as asked");
  check("Day 3A: the Stop model switch says it takes two clicks (idle: 'Stop model click twice' since Pass 3D; armed: 'CLICK AGAIN TO CUT' / 'Click again to cut')",
    en["brain.stop"] === "Stop model click twice" && en["brain.armed"] === "CLICK AGAIN TO CUT" && en["brain.armedPlain"] === "Click again to cut" && /id="brkText">Stop model click twice</.test(markup)
    && /t\("brain\.stop"\)/.test(scripts) && /t\("brain\.armed"\)/.test(scripts), JSON.stringify([en["brain.stop"], en["brain.armed"]]));
  check("Day 3A → Pass 5A: the card wheel no longer stands on the top plank (no plank height on it; it stands in the bench's corner now)", !/\.rolo\{[^}]*bottom:[\d.]+%/.test(CSS_SHELF) && /\.rolo\{[^}]*bottom:18px/.test(CSS_SHELF), "still on the plank");

  // ---- Part 2: the clean looks ----
  const rules = cssRules(CSS_THEMES), body = (sel) => rules.filter((r) => r.sel === sel).map((r) => r.body).join(";");
  check("clean looks: the thread list is one full-width column (flex column, 4px gap, 8px top), the shelf bays dissolve",
    /display:flex/.test(body(P + " #slots")) && /flex-direction:column/.test(body(P + " #slots")) && /gap:4px/.test(body(P + " #slots")) && /display:contents!important/.test(body(P + " .bay")), body(P + " #slots"));
  check("clean looks: each thread row spans the list, with no shelf offsets (width 100%, left/top auto, no transform)",
    ["width:100%!important", "left:auto!important", "top:auto!important", "transform:none!important", "aspect-ratio:auto!important", "position:relative!important"].every((d) => body(P + " .slot").includes(d)), body(P + " .slot"));
  check("clean looks: long titles end in an ellipsis instead of running off the edge", ["overflow:hidden", "text-overflow:ellipsis", "white-space:nowrap", "min-width:0"].every((d) => body(P + " .plaque").includes(d)), body(P + " .plaque"));
  check("clean looks: the open thread has a crisp border and fill", /border-color/.test(body(P + " .slot.cur")) && /background:color-mix/.test(body(P + " .slot.cur")), body(P + " .slot.cur"));
  check("clean looks: the painted rack and seven-segment readout are hidden; a plain table shows GPU n, a bar, used / total GB, load %, °C and CTX",
    /\.rack,\.ro,/.test(CSS_THEMES) && /id="pro"/.test(markup) && /id="proCtx"/.test(markup) && /font-variant-numeric:tabular-nums/.test(body(P + " .pro"))
    && /\+ "°C"/.test(scripts) && /used\.toFixed\(1\) \+ " \/ " \+ total\.toFixed\(1\) \+ " GB"/.test(scripts) && /proSet\(\$\("proCtx"\), "CTX"/.test(scripts), "the plain readout is not complete");
  check("clean looks: one readout row per card that answers (no empty third bar for two cards), and one row of its own for CTX",
    /\$\("proGpus"\)\.innerHTML = \(list\.length \? list : \[0\]\)\.map/.test(scripts) && (markup.match(/class="prow"/g) || []).length === 1, "rows are not per card");
  const rows = smiRows("0, Card A, 19876, 4700, 24576, 61, 34\n1, Card B, 21530, 3046, 24576, 57, [N/A]\n", { 0: "Top" });
  check("GPU reading: nvidia-smi also gives temperature and load; '[N/A]' becomes null, nothing is made up",
    /temperature\.gpu,utilization\.gpu$/.test(SMI_FIELDS) && rows.length === 2 && rows[0].temp === 61 && rows[0].util === 34 && rows[1].util === null && rows[1].temp === 57 && rows[0].slot === "Top" && rows[1].total === 24576, JSON.stringify(rows));
  check("clean looks: '+ New task', 'Library' and the mode badge sit together in one toolbar strip (title left, the rest right)",
    /display:flex/.test(body(P + " .threadbar")) && /flex:1 1 auto/.test(body(P + " .ttl")) && /position:static!important/.test(body(P + " .threadbar>*")) && /visibility:visible!important/.test(body(P + " #tMode")), body(P + " .threadbar"));
  check("clean looks: the Inspect / Build pill is one aligned row; the timer is plain, readable text (00:00) with tabular figures",
    /align-items:stretch/.test(body(P + " .seg")) && /align-items:center/.test(body(P + " .seg button")) && /content:attr\(data-t\)/.test(body(P + " .tclock::after")) && /display:none!important/.test(body(P + " .tclock :is(.segs,.col)"))
    && /color:var\(--c-text\)/.test(body(P + " .tclock")) && /\$\("clock"\)\.dataset\.t = /.test(scripts), body(P + " .tclock"));
  check("clean looks: the Lab's pictures still load only under [data-theme=lab] (no /assets/ in the clean rules or the wizard's styles)", !/url\(\/assets\//.test(CSS_THEMES)
    && cssRules(PAGE.slice(PAGE.indexOf("<style>") + 7, PAGE.indexOf("</style>"))).filter((r) => /url\(\/assets\//.test(r.body)).every((r) => topLevel(r.sel).every((x) => x.trim().startsWith(":where([data-theme=lab])"))), "an /assets/ picture outside the Lab");
  // ---- open-source words ----
  const pub = JSON.stringify(en) + JSON.stringify(publicDefaults("/x/Workshop")) + markup + scripts;
  check("words: no 'Advisor' left in the page, its words (en.json) or the public defaults", !/advisor/i.test(pub), (pub.match(/.{0,40}advisor.{0,20}/i) || [""])[0]);
  check("words: the empty bench and the message box say 'Describe what you want checked or built…'", en["task.ph"] === "Describe what you want checked or built…" && /data-i18n-ph="task\.ph"/.test(markup) && /t\("task\.ph"\)/.test(scripts) && /^Describe what you want checked or built\./.test(en["hero.text"]), en["task.ph"]);
  check("words: 'Kind of brain' is now 'Backend'", en["set.backend"] === "Backend" && !/Kind of brain/.test(PAGE), en["set.backend"]);
  check("page: the script parses as one piece (no name declared twice across its parts)", (() => { try { new Function(scripts); return true; } catch (e) { return false; } })(), "the page script does not parse");

  // ---- Part 3: the first run ----
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-wizard-")), cfgFile = path.join(tmp, "workshop_config.json");
  check("first run: setupComplete is false in the public defaults and in a settings file without it; true in the Demo's", publicDefaults("/x/Workshop").setupComplete === false
    && buildConfig({}, "/x/Workshop").setupComplete === false && HOUSE_PROFILE.setupComplete === true, String(buildConfig({}, "/x/Workshop").setupComplete));
  let refused = ""; try { buildConfig({ setupComplete: "yes" }, "/x/Workshop"); } catch (e) { refused = e.message; }
  check("first run: setupComplete must be true or false", /setupComplete must be true or false/.test(refused), refused);
  writeFileSync(cfgFile, "{}");
  check("first run: the wizard opens with no settings file, or while setupComplete is not true; not after it is done",
    needsSetup(path.join(tmp, "none.json"), { setupComplete: true }) === true && needsSetup(cfgFile, { setupComplete: false }) === true && needsSetup(cfgFile, { setupComplete: true }) === false, "wrong");
  check("first run: the page opens the wizard by itself on a first run, and Save & Launch ends setup (setupComplete: true)", /if \(I18N\.vars\.firstRun === true\) openWizard\(\);/.test(scripts)
    && /setupComplete: true/.test(scripts) && /firstRun: needsSetup\(\)/.test(readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8")), "not wired");
  check("wizard: the four backends are a 2×2 grid; the band shows total VRAM (highlighted), free VRAM and the computer's memory",
    /class="becards be4"/.test(markup) && /\.be4\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(PAGE) && /wiz\.vramTotal/.test(scripts) && /chip hl/.test(scripts) && /wiz\.vramFree/.test(scripts) && /wiz\.ramChip/.test(scripts), "not as asked");

  // ---- the catalog, matched to five made-up PCs ----
  const card = (gb, free = gb * 0.9) => ({ idx: 0, totalMB: gb * GiB, freeMB: free * GiB });
  const rigs = {
    cpu: catalogFor({ gpus: [], ramGB: 16 }), g8: catalogFor({ gpus: [card(8)], ramGB: 16 }), g16: catalogFor({ gpus: [card(16)], ramGB: 32 }),
    g24: catalogFor({ gpus: [card(24)], ramGB: 64 }), dual: catalogFor({ gpus: [card(24, 4.6), { ...card(24, 3), idx: 1 }], ramGB: 128 }),
  };
  const m = (c, id) => c.models.find((x) => x.id === id);
  check("catalog: a CPU-only PC (16 GB) gets a small model, run on the processor (gpuLayers 0, 16k), and every GPU-only model says 'needs more'",
    rigs.cpu.recommended === "qwen2.5-coder-7b" && m(rigs.cpu, "qwen2.5-coder-7b").rec.gpuLayers === 0 && m(rigs.cpu, "qwen2.5-coder-7b").rec.ctx === 16384
    && rigs.cpu.models.filter((x) => !MODELS.find((y) => y.id === x.id).cpuOk).every((x) => x.badge === "more") && rigs.cpu.machine.cpu === true, rigs.cpu.recommended);
  check("catalog: 8 GB card -> Qwen2.5 Coder 7B recommended (32k); 14B and up need more VRAM", rigs.g8.recommended === "qwen2.5-coder-7b" && m(rigs.g8, "qwen2.5-coder-7b").rec.ctx === 32768
    && ["qwen2.5-coder-14b", "qwen3-coder-30b", "qwen3.8-27b"].every((id) => m(rigs.g8, id).badge === "more"), rigs.g8.recommended);
  check("catalog: 16 GB card -> Qwen2.5 Coder 14B recommended (32k); the 24 GB tier needs more", rigs.g16.recommended === "qwen2.5-coder-14b" && m(rigs.g16, "qwen2.5-coder-14b").rec.ctx === 32768
    && m(rigs.g16, "qwen3-coder-30b").badge === "more", rigs.g16.recommended);
  check("catalog: 24 GB card (64 GB of memory) -> Qwen4 35B-A3B IQ4_XS recommended; Qwen3.8 27B (Q4) still fits easily with 64k, q8_0 KV, one card, no split; the 8-bit tier needs more",
    rigs.g24.recommended === "qwen4-35b-a3b-iq4xs" && m(rigs.g24, "qwen3.8-27b").badge === "easy" && m(rigs.g24, "qwen3.8-27b").rec.ctx === 65536 && m(rigs.g24, "qwen3.8-27b").rec.kvQuant === "q8_0" && m(rigs.g24, "qwen3.8-27b").rec.tensorSplit === ""
    && m(rigs.g24, "qwen3.8-27b").rec.gpus === "0" && m(rigs.g24, "qwen3.8-27b-q8").badge === "more", JSON.stringify(m(rigs.g24, "qwen3.8-27b").rec));
  check("catalog: two 24 GB cards (128 GB of memory) -> Qwen4 35B-A3B Q6_K_XL recommended; the 8-bit Qwen3.8 still splits 24,24 across cards 0,1, 64k context, 'dual-GPU split' in the summary",
    rigs.dual.recommended === "qwen4-35b-a3b-q6k" && m(rigs.dual, "qwen3.8-27b-q8").badge === "easy" && m(rigs.dual, "qwen3.8-27b-q8").rec.tensorSplit === "24,24" && m(rigs.dual, "qwen3.8-27b-q8").rec.gpus === "0,1"
    && m(rigs.dual, "qwen3.8-27b-q8").rec.ctx === 65536 && m(rigs.dual, "qwen3.8-27b-q8").summary.join(", ") === "64k context, q8_0 KV cache, dual-GPU split, thinking off for speed"
    && rigs.dual.machine.vramGB === 48, JSON.stringify(m(rigs.dual, "qwen3.8-27b-q8").rec));
  check("catalog: a 'Tight fit' near the edge (12 GB card and the 14B model); exactly one 'Recommended' per PC", m(catalogFor({ gpus: [card(12)], ramGB: 32 }), "qwen2.5-coder-14b").badge === "tight"
    && Object.values(rigs).every((c) => c.models.filter((x) => x.badge === "recommended").length === 1 && m(c, c.recommended).badge === "recommended"), "badges wrong");
  check("catalog: an uneven pair of cards is split by their memory (24 GB + 12 GB -> 24,12)", m(catalogFor({ gpus: [card(24), { ...card(12), idx: 1 }], ramGB: 64 }), "qwen3.8-27b-q8").rec.tensorSplit === "24,12", "");
  check("catalog: every entry is a Hugging Face .gguf by exact URL (huggingface.co/<repo>/resolve/main/<file>, or <folder>/<shard 1> for a split quant), with an Ollama tag and an LM Studio id; ids unique",
    MODELS.every((x) => x.hf.url === `https://huggingface.co/${x.hf.repo}/resolve/main/${x.hf.path || x.hf.file}` && (!x.hf.path || x.hf.path.split("/").pop() === x.hf.file) &&/^[\w.-]+\/[\w.-]+$/.test(x.hf.repo) && /^[\w.+-]+\.gguf$/.test(x.hf.file) && x.hf.bytes > 1e9
      && /^[a-z0-9.-]+:[a-z0-9._-]+$/.test(x.ollama) && /^[\w.-]+\/[\w.-]+$/.test(x.lmstudio)) && new Set(MODELS.map((x) => x.id)).size === MODELS.length && TIERS.every((tr) => MODELS.some((x) => x.tier === tr.id)), "an entry is malformed");
  check("catalog: every model note and tier name has words in en.json", MODELS.every((x) => en[x.noteKey]) && TIERS.every((x) => en[x.nameKey]) && ["cat.fitRec", "cat.fitEasy", "cat.fitTight", "cat.fitMore"].every((k) => en[k]), "missing words");
  check("catalog: the custom-API quick fills come from the server (the page holds no outside address)", API_STARTERS.map((s) => s[0]).join("|") === "xAI|OpenRouter|DeepSeek|Local vLLM" && !/https?:\/\//.test(scripts + markup), "");

  // ---- the routes: only catalog files, no path tricks ----
  const jobs = makeJobs({ fetchImpl: async () => { throw new Error("no internet in the self-test"); } });
  const okUrl = MODELS[0].hf.url, dest = path.join(tmp, "models");
  const r1 = await call("POST", "/api/wizard/download", { url: "https://huggingface.co/evil/x/resolve/main/x.gguf", destDir: dest }, jobs);
  const r2 = await call("POST", "/api/wizard/download", { url: okUrl + "?x=1", destDir: dest }, jobs);
  const r3 = await call("POST", "/api/wizard/download", { url: "http://127.0.0.1:9/file.gguf", destDir: dest }, jobs);
  check("download: any URL that is not exactly a catalog entry is refused with 400 (another repo, an added ?query, a local address)", [r1, r2, r3].every((r) => r.status === 400 && /Only the models in the wizard's list/.test(r.body.error)), JSON.stringify([r1, r2, r3]));
  const trav = await Promise.all(["..\\..\\Windows\\evil.gguf", "../../etc/x.gguf", "x.gguf", MODELS[1].hf.file].map((f) => call("POST", "/api/wizard/download", { url: okUrl, destDir: dest, filename: f }, jobs)));
  check("download: a file name from the page must be exactly the catalog's (path tricks and other names: 400)", trav.every((r) => r.status === 400 && /not the catalog's/.test(r.body.error)), JSON.stringify(trav.map((r) => r.status)));
  const dests = await Promise.all(["models", "", "\\\\server\\share\\models", tmp + "/a/../b", "/tmp/x/../y"].map((d) => call("POST", "/api/wizard/download", { url: okUrl, destDir: d }, jobs)));
  check("download: the folder must be a full local path with no '..' and no network share", dests.every((r) => r.status === 400), JSON.stringify(dests.map((r) => r.body.error)));
  const winDest = (d) => { try { return checkDest(d, FENCE, true); } catch (e) { return "refused: " + e.message; } };
  check("download: on Windows, a companion's or private folder, the app's own folder and the backups are refused; C:\\Models is fine",
    /^refused/.test(winDest("D:\\Demo\\Alice\\models")) && /^refused/.test(winDest("D:\\Stuff\\journal\\models")) && /^refused/.test(winDest("D:\\Demo\\Workshop\\models")) && /^refused/.test(winDest("D:\\Demo\\Archive\\m"))
    && /^refused/.test(winDest("models")) && winDest("C:\\Models") === "C:\\Models" && winDest("D:\\Demo\\models") === "D:\\Demo\\models", JSON.stringify(["C:\\Models", "D:\\Demo\\Alice\\models"].map(winDest)));
  const p1 = await call("POST", "/api/wizard/ollama-pull", { tag: "llama3:latest" }, jobs), p2 = await call("POST", "/api/wizard/ollama-pull", { tag: MODELS[0].ollama, baseUrl: "http://10.0.0.5:11434" }, jobs);
  check("Ollama pull: only catalog tags (others: 400), and only into an Ollama on this PC", p1.status === 400 && p2.status === 400 && /on this PC/.test(p2.body.error), JSON.stringify([p1, p2]));
  const st = await call("GET", "/api/wizard/download/status", "", jobs);
  check("download: nothing was started by the refused requests", st.status === 200 && st.body.state === "idle", JSON.stringify(st));
  const srv = String(startServer), tokenAt = srv.indexOf('req.headers["x-lead-token"] !== TOKEN'), wizAt = srv.indexOf("wizardRoute(req, u, json, gpus)");
  check("routes: the /api/wizard/ routes answer only after the page-token check, like every /api/ route", tokenAt > 0 && wizAt > tokenAt, `${tokenAt} ${wizAt}`);
  const toolNames = [...READ_TOOLS, ...BUILD_TOOLS].map((x) => x.function.name).join(" ");
  const blockedW = (p) => { try { fence(p, { write: true }); return false; } catch (e) { return e instanceof FenceError; } };
  check("routes: downloading and pulling are not Coder tools, and the Coder can't write the catalog or the wizard's routes", !/download|pull|wizard|catalog/i.test(toolNames)
    && blockedW("D:\\Demo\\Workshop\\workshop_catalog.mjs") && blockedW("D:\\Demo\\Workshop\\workshop_wizard_api.mjs") && blockedW("D:\\Demo\\Workshop\\workshop_page_script_wizard_models.mjs"), toolNames);

  // ---- a download for real, from made-up servers on this PC ----
  const content = Buffer.alloc(300000, 7), sha = createHash("sha256").update(content).digest("hex");
  let mode = "ok";
  const files = await serve((req, res) => {
    if (req.url === "/resolve") { res.writeHead(302, { Location: "/cdn", "X-Linked-Etag": `"${mode === "badsha" ? "0".repeat(64) : sha}"`, "X-Linked-Size": String(content.length) }); return res.end(); }
    if (req.url === "/away") { res.writeHead(302, { Location: "https://example.com/x.gguf" }); return res.end(); }
    if (mode === "slow") { res.writeHead(200, { "Content-Length": String(content.length) }); res.write(content.subarray(0, 1000)); return; }
    res.writeHead(200, { "Content-Length": String(content.length) }); res.end(content);
  });
  const base = `http://127.0.0.1:${files.address().port}`;
  const local = makeJobs({ hostOk: (u) => u.hostname === "127.0.0.1" });
  const entry = (url, file) => ({ id: "test", label: "Test model", hf: { url, file, bytes: content.length, sizeGB: 0.0003 } });
  const d1 = mkdtempSync(path.join(tmp, "dl-"));
  await local.start("file", entry(base + "/resolve", "model-ok.gguf"), d1); await until(() => local.view().state !== "running");
  const v1 = local.view();
  check("download: follows Hugging Face's redirect, streams to <file>.part, checks the size and sha256, then renames it (no .part left)",
    v1.state === "done" && v1.verified === true && v1.sha256 === sha && existsSync(path.join(d1, "model-ok.gguf")) && !existsSync(path.join(d1, "model-ok.gguf.part")) && v1.pct === 100, JSON.stringify(v1));
  mode = "badsha"; const d2 = mkdtempSync(path.join(tmp, "dl-"));
  await local.start("file", entry(base + "/resolve", "model-bad.gguf"), d2); await until(() => local.view().state !== "running");
  check("download: a checksum that does not match removes the file (neither the name nor the .part stays)", local.view().state === "error" && /checksum/.test(local.view().error) && !readdirSync(d2).length, JSON.stringify(local.view()));
  mode = "ok"; const d3 = mkdtempSync(path.join(tmp, "dl-"));
  await local.start("file", entry(base + "/away", "model-away.gguf"), d3); await until(() => local.view().state !== "running");
  check("download: a redirect to a host outside Hugging Face is refused and nothing is written", local.view().state === "error" && /outside Hugging Face/.test(local.view().error) && !readdirSync(d3).length, JSON.stringify(local.view()));
  mode = "slow"; const d4 = mkdtempSync(path.join(tmp, "dl-"));
  local.start("file", entry(base + "/resolve", "model-slow.gguf"), d4); await until(() => local.view().bytes > 0);
  let busy = ""; try { local.start("file", entry(base + "/resolve", "x.gguf"), d4); } catch (e) { busy = e.message; }
  local.cancel(); await until(() => local.view().state !== "running");
  check("download: one at a time; Cancel stops it and removes the .part file", /already running/.test(busy) && local.view().state === "cancelled" && !readdirSync(d4).length, JSON.stringify([busy, local.view(), readdirSync(d4)]));
  files.closeAllConnections?.(); files.close();
  const strict = makeJobs();
  const fake = await serve((req, res) => res.end("x")); const d5 = mkdtempSync(path.join(tmp, "dl-"));
  await strict.start("file", entry(`http://127.0.0.1:${fake.address().port}/x`, "x.gguf"), d5); await until(() => strict.view().state !== "running");
  check("download: the real rules allow only https to Hugging Face's hosts (a plain http address on this PC is refused)", strict.view().state === "error" && /outside Hugging Face/.test(strict.view().error), JSON.stringify(strict.view()));
  fake.close();

  // ---- an Ollama pull, from a made-up Ollama ----
  let pulled = null, failPull = false;
  const ollama = await serve((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      pulled = JSON.parse(b); res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      if (failPull) return res.end('{"status":"pulling manifest"}\n{"error":"pull model manifest: file does not exist"}\n');
      res.end('{"status":"pulling manifest"}\n{"status":"pulling abc","digest":"sha256:abc","total":1000,"completed":400}\n{"status":"pulling abc","digest":"sha256:abc","total":1000,"completed":1000}\n{"status":"success"}\n');
    });
  });
  const oj = makeJobs(), origin = `http://127.0.0.1:${ollama.address().port}`;
  await oj.start("ollama", "qwen3.5:4b", origin); await until(() => oj.view().state !== "running");
  check("Ollama pull: streams Ollama's progress (bytes / total) and ends with success", oj.view().state === "done" && oj.view().bytes === 1000 && oj.view().total === 1000 && pulled.model === "qwen3.5:4b" && pulled.stream === true, JSON.stringify([oj.view(), pulled]));
  failPull = true; await oj.start("ollama", "qwen3.5:4b", origin); await until(() => oj.view().state !== "running");
  check("Ollama pull: Ollama's own error is shown", oj.view().state === "error" && /does not exist/.test(oj.view().error), JSON.stringify(oj.view()));
  ollama.close();

  // ---- llama-server ----
  const exe = path.join(tmp, "bin", process.platform === "win32" ? "llama-server.exe" : "llama-server");
  writeFileSync(path.join(tmp, "notllama"), "");
  const env = { PATH: path.join(tmp, "bin") }, opts = { root: path.join(tmp, "none"), app: path.join(tmp, "none"), env, isWin: process.platform === "win32" };
  const before = findLlamaServer("", opts);
  (await import("node:fs")).mkdirSync(path.dirname(exe), { recursive: true }); writeFileSync(exe, "");
  const after = findLlamaServer("", opts), given = findLlamaServer(path.join(tmp, "notllama"), opts);
  check("llama-server: found on PATH (and the usual places); when missing, the official releases page is offered; a path to another program is not taken",
    !before.found && /github\.com\/ggml-org\/llama\.cpp\/releases/.test(before.releasesUrl) && after.found && after.path === exe && !given.found, JSON.stringify([before.found, after, given.found]));
  rmSync(tmp, { recursive: true, force: true });
}

export { wizardTests };
