// workshop_selftest_ui.mjs — 11. the self-test, part 2: thread files, the page, assets
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { composeReport, runTask } from "./workshop_run.mjs";
import { assetFor, fontFaces, startServer } from "./workshop_server.mjs";
import { deleteThread, listThreads, pinThread, renameThread } from "./workshop_threads.mjs";
import { PAGE } from "./workshop_page.mjs";
import { lastThread, mockWorld } from "./workshop_selftest_mock.mjs";

async function uiTests(check) {
  // 1. thread management: list, pin, rename, delete, all inside one folder (a throwaway one here)
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-threads-"));
  const file = (id) => path.join(dir, `${id}.json`);
  const read = (id) => JSON.parse(readFileSync(file(id), "utf8"));
  const mk = (id, extra = {}) => writeFileSync(file(id), JSON.stringify({ v: 3, id, title: `Made-up ${id}`, created: "2026-11-19T10:00:00Z", updated: "2026-11-19T10:00:00Z", messages: null, changed: [],
    turns: [{ n: 1, task: "TASK INSTRUCTION BLOCK\nCheck the made-up gauge", mode: "inspect", status: "done", report: "## 1. Summary (in Plain Words)\nThe made-up gauge reads 20%.\n## 2. Read\nx" }], ...extra }));
  try {
    mk("t-old", { updated: "2026-11-18T09:00:00Z" }); mk("t-new", { updated: "2026-11-19T09:00:00Z" });
    writeFileSync(file("t-v1"), JSON.stringify({ id: "t-v1", started: "2026-11-18T08:00:00Z", finished: "2026-11-18T08:01:00Z", mode: "inspect", task: "Inspect the made-up switch", status: "done", steps: [], report: "## 1. Summary\nOld layout.", copy: "x" }));
    writeFileSync(path.join(dir, "t-new.record.jsonl"), "{}\n");
    let list = listThreads(dir);
    check("threads: new and old (Nov 18 one-run) files both listed, newest first", list.length === 3 && list[0].id === "t-new" && list.some((t) => t.id === "t-v1" && t.turns === 1), JSON.stringify(list.map((t) => [t.id, t.turns])));
    const tn = list.find((t) => t.id === "t-new");
    check("threads: preview is the Summary's first line, and search text holds title, preview and tasks", tn.preview === "The made-up gauge reads 20%." && /made-up gauge reads 20%/.test(tn.find) && /made-up t-new/.test(tn.find) && /check the made-up gauge/.test(tn.find), JSON.stringify(tn));
    check("threads: .record.jsonl files are never listed as threads", list.every((t) => !/record/.test(t.id)), JSON.stringify(list.map((t) => t.id)));
    check("pin: kept in the thread's own file and shown in the list", pinThread("t-old", true, dir) === true && read("t-old").pinned === true && listThreads(dir).find((t) => t.id === "t-old").pinned === true, JSON.stringify(read("t-old")).slice(0, 200));
    check("pin: the rest of the thread file is unchanged", read("t-old").turns[0].report.startsWith("## 1. Summary") && read("t-old").title === "Made-up t-old", JSON.stringify(read("t-old")).slice(0, 200));
    pinThread("t-old", false, dir);
    check("unpin: the flag is taken out of the file", !("pinned" in read("t-old")) && !("pinnedAt" in read("t-old")) && !listThreads(dir).find((t) => t.id === "t-old").pinned, JSON.stringify(read("t-old")).slice(0, 200));
    pinThread("t-v1", true, dir);
    check("pin on an old one-run file: saved, and it still opens as a one-turn thread", read("t-v1").pinned === true && read("t-v1").turns.length === 1 && read("t-v1").turns[0].task === "Inspect the made-up switch", JSON.stringify(read("t-v1")).slice(0, 200));
    check("rename: spaces tidied and saved", renameThread("t-new", "  New   name  ", dir) === "New name" && read("t-new").title === "New name", read("t-new").title);
    let threw = false; try { renameThread("t-new", "   ", dir); } catch { threw = true; }
    check("rename: an empty name is refused", threw && read("t-new").title === "New name", "accepted");
    for (const bad of ["../t-new", "..\\t-new", "t-new/../../x", "C:\\x", "t new", "", "t-new.json", "Deleted/t-new"]) {
      let err = null; try { pinThread(bad, true, dir); } catch (x) { err = x; }
      let err2 = null; try { deleteThread(bad, dir); } catch (x) { err2 = x; }
      check(`thread id refused before any file is touched: ${JSON.stringify(bad)}`, !!err && /not a thread id/.test(err.message) && !!err2 && /not a thread id/.test(err2.message), `${err?.message} / ${err2?.message}`);
    }
    const moved = deleteThread("t-new", dir);
    check("delete: the thread and its record move into Sessions\\Deleted\\, nothing erased", !existsSync(file("t-new")) && existsSync(moved) && path.dirname(moved) === path.join(dir, "Deleted") && existsSync(path.join(dir, "Deleted", "t-new.record.jsonl")) && JSON.parse(readFileSync(moved, "utf8")).title === "New name", moved);
    mk("t-new");
    const moved2 = deleteThread("t-new", dir);
    check("delete the same id again: the second copy gets its own name, the first is kept", moved2 !== moved && existsSync(moved) && existsSync(moved2), moved2);
    check("delete: threads in Deleted\\ are not listed", !listThreads(dir).some((t) => t.id === "t-new") && listThreads(dir).length === 2, JSON.stringify(listThreads(dir).map((t) => t.id)));
    threw = false; try { deleteThread("t-missing", dir); } catch { threw = true; }
    check("delete: a missing thread is a plain error", threw, "no error");
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }

  // 2. the live page events: a context meter each round, and the reply alongside the unchanged Advisor report
  const w = mockWorld({ script: (k) => (k === 1 ? { calls: [["read_file", { path: "Program/home.mjs" }]] } : {}) });
  const evs = [];
  await runTask({ mode: "inspect", allowDesk: false, pins: [], task: "meter test" }, (e) => evs.push(e), new AbortController().signal, w.io);
  const turn = lastThread(w).turns[0], meters = evs.filter((e) => e.type === "meter"), rep = evs.find((e) => e.type === "report");
  check("page events: a context meter each round (est and budget)", meters.length >= 2 && meters.every((m) => m.budget > 0 && Number.isFinite(m.est) && m.peak >= 0), JSON.stringify(meters));
  check("page events: the report event carries the Coder's reply and the same Advisor copy that is saved", !!rep && rep.reply === turn.report && rep.copy === turn.copy && rep.copy.includes("## Coder's Lead Report"), JSON.stringify(rep).slice(0, 200));

  // 3. the Advisor report keeps its full format
  const ctx = { id: "selftest-x", turn: 2, mode: "build", allowDesk: false, brain: { model: "pretend.gguf" }, rounds: 3, maxRounds: 24, budget: 57300, peak: 11400, status: "done",
    report: "## 1. Summary (in Plain Words)\nMade-up.", steps: [{ icon: "📚", label: "Recalled 1 card", cards: ["09_LOGBOOK.md line 1"] }, { icon: "📦", label: "Archived x.mjs" }, { icon: "✏️", label: "Edited x.mjs", diff: "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b" }],
    archives: [{ file: "D:\\Demo\\Program\\x.mjs", archive: "D:\\Demo\\Archive\\2026-11-19-workshop\\100700-x.mjs" }], tests: [{ name: "x-tests.mjs", ok: true, summary: "1/1 passed", out: "PASS one" }] };
  const copy = composeReport(ctx, { task: "made-up follow-up" }, new Date("2026-11-19T10:07:00"), new Date("2026-11-19T10:07:50"), { title: "Made-up thread", turns: [{ n: 1, mode: "inspect", status: "done", task: "made-up first task" }] });
  const parts = ["# Workshop Lead Report", "**Thread:** Made-up thread · follow-up 2", "## Earlier in this thread", "## Riley's follow-up", "## Coder's Lead Report", "## Tool & Archive Log (recorded by the Workshop)", "1. 📚 Recalled 1 card", "   - 09_LOGBOOK.md line 1", "## Archived originals", "## Diffs", "```diff", "## Tests & checks (raw)", "_Thread saved as Workshop\\Sessions\\selftest-x.json_"];
  const missing = parts.filter((x) => !copy.includes(x));
  check("Advisor report: every section still there, in order", !missing.length && parts.every((x, i) => i === 0 || copy.indexOf(x) > copy.indexOf(parts[i - 1]) || x.startsWith("1.") || x.startsWith("   ")), missing.join(" | ") || copy.slice(0, 300));

  // 4. the page itself
  const page = PAGE;
  check("page: no outside addresses (no http(s)://, no //host links, no <link>, no @import)", !/https?:\/\//i.test(page) && !/\b(?:src|href|action)\s*=\s*["']?\/\//i.test(page) && !/<link\b/i.test(page) && !/@import/i.test(page), (page.match(/https?:\/\/[^\s"'<>]+/i) || ["(a // link, <link> or @import)"])[0]);
  const iframes = [...page.matchAll(/<iframe\b[^>]*>/gi)].map((m) => m[0]);
  check("page: no <script src>, <object>, <embed> or <img>; only sandboxed preview <iframe> (no allow-same-origin)", !/<script[^>]*\bsrc\s*=|<object|<embed|<img/i.test(page) && iframes.length === 1 && /id=['"]pvFrame['"]/.test(iframes[0]) && /sandbox=['"]allow-scripts allow-forms allow-pointer-lock['"]/.test(iframes[0]) && !/allow-same-origin/i.test(page), "found disallowed tag or unsafe iframe");
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let parseErr = scripts.length === 1 ? null : `${scripts.length} scripts`;
  try { for (const sc of scripts) new Function(sc); } catch (e) { parseErr = e.message; }
  check("page: its one inline script parses", !parseErr, parseErr);
  const ids = new Set([...page.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  const looked = [...new Set([...scripts.join("\n").matchAll(/\$\("([\w-]+)"\)/g)].map((m) => m[1]))];
  const gone = looked.filter((x) => !ids.has(x));
  check(`page: every element the script looks up exists (${looked.length})`, looked.length > 20 && !gone.length, gone.join(", "));
  check("page: the token placeholder and the font placeholder appear once each", page.split("__LEAD_TOKEN__").length === 2 && page.split("/*__FONTS__*/").length === 2, "count off");
  check("page: fonts come only from the Workshop's own /fonts/", fontFaces().split("\n").every((l) => !/url\(/.test(l) || /url\(\/fonts\/[\w.-]+\)/.test(l)), fontFaces());
  const frames = [...page.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)], heavy = frames.filter((m) => [...m[2].matchAll(/([\w-]+)\s*:/g)].some((d) => !["transform", "opacity"].includes(d[1]))).map((m) => m[1]);
  check(`page: every animation moves only transform and opacity (${frames.length})`, frames.length >= 8 && !heavy.length, heavy.join(", ") || "too few found");
  check("page: silent, and the power cut is class toggles on the page (no <audio>, Audio() or AudioContext)", !/<audio|new Audio|AudioContext|\.play\(/i.test(page) && /classList\.add\("powercut"\)/.test(page) && /body\.powercut \.blackout/.test(page) && /body\[data-lamp=off\] \.hum/.test(page), "sound, or a missing power-cut rule");
  check("page: bookmark colours live only in this browser (localStorage wl.mark.<thread id>); the page calls only the Lead's known routes (Nov 20: plus /api/cards; Day 2: /api/config, /api/hardware, /api/backend/probe; Day 3A: the six /api/wizard/ routes; Day 3B: backend-status, install-engine, start-service, /api/rules, /api/harness/probe; Pass 4A: install-service, and every quoted /api/ address in the page counts, however it is called; Pass 4B: browse, model-file; Nov 23: /api/pin/browse; Dec 5: /api/session/undo, /api/engine/check, /api/engine/update, /api/brain/swap; Pass A: /api/skins; setup bundles: /api/bundle/export, /api/bundle/import; Dec 6: /api/harness/install; Dec 7: /api/projects, /api/projects/switch, /api/projects/create, /api/projects/pick-folder, /api/projects/pick-python, /api/projects/update, /api/projects/remove; v1.2: /api/preview/info, /api/gpu/procs, /api/gpu/stop-pid)", /LS\.set\("wl\.mark\." \+ th\.id, c\)/.test(page) && [...page.matchAll(/["'](\/api\/[\w\/-]+)/g)].every((m) => ["/api/status", "/api/sessions", "/api/session", "/api/session/pin", "/api/session/rename", "/api/session/delete", "/api/stop-brain", "/api/start-brain", "/api/run-bench", "/api/bench-ledger", "/api/run", "/api/stop", "/api/cards", "/api/config", "/api/hardware", "/api/backend/probe", "/api/wizard/catalog", "/api/wizard/download", "/api/wizard/download/status", "/api/wizard/download/cancel", "/api/wizard/ollama-pull", "/api/wizard/llama-server", "/api/wizard/backend-status", "/api/wizard/install-engine", "/api/wizard/start-service", "/api/wizard/install-service", "/api/wizard/browse", "/api/wizard/model-file", "/api/rules", "/api/harness/probe", "/api/pin/browse", "/api/locale", "/api/session/undo", "/api/engine/check", "/api/engine/update", "/api/brain/swap", "/api/skins", "/api/bundle/export", "/api/bundle/import", "/api/harness/install", "/api/projects", "/api/projects/switch", "/api/projects/create", "/api/projects/pick-folder", "/api/projects/pick-python", "/api/projects/update", "/api/projects/remove", "/api/preview/info", "/api/gpu/procs", "/api/gpu/stop-pid"].includes(m[1])), [...new Set([...page.matchAll(/["'](\/api\/[\w\/-]+)/g)].map((m) => m[1]))].join(" "));
  check("page: one hero bulb (the plate has tubes instead), no second lamp, no coffee ring, no pawprint; the wheel mark still there", (page.match(/id="bulbLit"/g) || []).length === 1 && (page.match(/class="pb /g) || []).length === 2 && !/bulbSvg/.test(page) && /id="tubes"/.test(page) && !/aralamp|gOpal|fStain|class="stain"|lampBulb/.test(page) && !/class="paw"|pawprint/i.test(page) && /class="anchor"/.test(page), "a leftover (the pawprint is meant to be gone), or the wheel mark is missing");
  check("page: the bench has its lamp states (out, ember, surging, work light) and the three feature cards are gone", ["idle", "run", "lit"].every((x) => page.includes(`body[data-lamp=${x}]`)) && /document\.body\.dataset\.lamp = lamp/.test(page) && !/class="tips?"/.test(page) && !/Copy for your Advisor/.test(page), "a lamp state is missing, or a feature card is back");
  check("page: no data: images and no xmlns address", !/url\(\s*["']?data:/i.test(page) && !/xmlns/i.test(page), (page.match(/url\(\s*["']?data:[^)]{0,40}|xmlns[^ >]{0,40}/i) || [""])[0]);
  // Dec 8, 2026: Phosphor's flat rule (box-shadow:none!important on everything) had wiped the staged swap's glow, which is all box-shadow
  const flatAt = page.indexOf(":root[data-theme=terminal] *::after{border-radius:0!important;box-shadow:none!important}");
  const keepAt = page.search(/:root\[data-theme=terminal\] \.breaker\.swap-armed::after\{box-shadow:0 0 0 2px var\(--c-accent\),[^}]*!important\}/);
  check("page: Phosphor keeps the staged swap's pulsing glow (an !important box-shadow on .breaker.swap-armed::after after its flat no-shadow rule; the swapGlow pulse untouched)",
    flatAt > 0 && keepAt > flatAt && /:root:not\(\[data-theme=lab\]\) \.breaker\.swap-armed::after\{[^}]*animation:swapGlow 1\.6s ease-in-out infinite!important\}/.test(page)
    && /@keyframes swapGlow\{0%,100%\{opacity:\.35\}50%\{opacity:1\}\}/.test(page) && !/\[data-theme=terminal\][^{]*\.breaker[^{]*\{[^}]*(animation:none|display:none|opacity:0)/.test(page), `${flatAt} ${keepAt}`);
  const drawn = [...new Set([...page.matchAll(/url\(#([\w-]+)\)|href=["']#([\w-]+)["']/g)].map((m) => m[1] || m[2]))], undrawn = drawn.filter((x) => !ids.has(x));
  check(`page: every gradient, filter, pattern and symbol it uses is defined in the page (${drawn.length})`, drawn.length >= 8 && !undrawn.length, undrawn.join(", ") || "too few");
  // /assets/: the one read-only door for the page's pictures (made-up files in a throwaway folder)
  const adir = mkdtempSync(path.join(os.tmpdir(), "workshop-assets-")), outside = path.join(path.dirname(adir), path.basename(adir) + "-outside.png");
  try {
    writeFileSync(path.join(adir, "ok.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47])); writeFileSync(path.join(adir, "pic.webp"), "RIFF"); writeFileSync(path.join(adir, "photo.JPG"), "x"); writeFileSync(path.join(adir, "notes.txt"), "x"); writeFileSync(path.join(adir, "run.mjs"), "x");
    mkdirSync(path.join(adir, "sub")); writeFileSync(path.join(adir, "sub", "in.png"), "x"); mkdirSync(path.join(adir, "dir.png")); writeFileSync(outside, "x");
    const A = (p) => assetFor(p, adir, path.join), out = path.basename(outside), got = A("/assets/ok.png");
    check("assets: a picture in the folder is served, with its type", !!got && got.type === "image/png" && got.body.length === 4 && A("/assets/pic.webp").type === "image/webp" && A("/assets/photo.JPG").type === "image/jpeg", String(got && got.type));
    const climbs = ["/assets/../" + out, "/assets/..%2F" + out, "/assets/%2e%2e%2f" + out, "/assets/..%5C" + out, "/assets/%2e%2e/" + out, "/assets/sub/in.png", "/assets/sub%2Fin.png", "/assets/sub%5Cin.png", "/assets/%2Fetc%2Fpasswd", "/assets/C:%5Cx.png", "/assets/ok.png%00.txt", "/assets/a..png", "/assets/" + encodeURIComponent(outside)];
    check(`assets: climbing out of the folder is refused (${climbs.length} spellings: ../, encoded, backslash, sub-folders, a full path)`, climbs.every((p) => A(p) === null), climbs.filter((p) => A(p) !== null).join(" "));
    const others = ["/assets/notes.txt", "/assets/run.mjs", "/assets/ok.png.mjs", "/assets/dir.png", "/assets/missing.png", "/assets/", "/assets/.png", "/assets/%E0%A4%A", "/assets/ok.png/"];
    check("assets: only .png .webp .jpg .jpeg files; other kinds, folders, missing and broken names get nothing", others.every((p) => A(p) === null), others.filter((p) => A(p) !== null).join(" "));
  } finally { try { rmSync(adir, { recursive: true, force: true }); rmSync(outside, { force: true }); } catch {} }
  const srv = String(startServer);
  check("assets: the server has one /assets/ route (GET, through that door), and the page may load pictures only from this PC", (srv.match(/"\/assets\/"/g) || []).length === 1 && /req\.method === "GET" && u\.pathname\.startsWith\("\/assets\/"\)/.test(srv) && /assetFor\(u\.pathname\)/.test(srv) && /img-src 'self' data:;/.test(srv) && /default-src 'none'/.test(srv), "the route or the page's picture rule is not as expected");
  const urls = [...page.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]).concat([...page.matchAll(/\bhref=["']([^"']*)["']/g)].map((m) => m[1]));
  const okRef = (x) => /^#[\w-]+$/.test(x) || /^\/assets\/[a-z0-9_]+\.(?:png|webp)$/.test(x), pics = [...new Set(urls.filter((x) => x.startsWith("/assets/")))];
  check(`page: every url() and href is a drawing inside the page or a picture in /assets/ (${pics.length} pictures), nothing from anywhere else`, pics.length >= 10 && urls.every(okRef), urls.filter((x) => !okRef(x)).join(" ") || "too few pictures");
  const realDir = path.join(path.dirname(path.resolve(process.argv[1])), "assets"), lost = pics.filter((p) => !assetFor(p, realDir, path.join));
  check(`page: all ${pics.length} pictures it asks for are in Workshop\\assets and come through the /assets/ door`, !lost.length, lost.join(" "));
  check("page: one shelf, not a tiled one (back and front-leg pictures once each, nothing repeated), with nine book pictures", !/repeat-y|stratton_shelf\.png/.test(page) && (page.match(/chevron_shelf_back\.png/g) || []).length === 1 && (page.match(/chevron_shelf_front\.png/g) || []).length === 1 && [1, 2, 3, 4, 5, 6, 7, 8, 9].every((n) => page.includes("/assets/book_0" + n + ".png")), "the shelf pictures or a book picture are not as expected");
  check("page: prompt cards are saved on this PC through /api/cards (GET, PUT, a one-time importOnly import); this browser's wl.cards is read, never written or removed; one card deck opens from the shelf",
    /api\("\/api\/cards"\)/.test(page) && /api\("\/api\/cards", \{ method: "PUT"/.test(page) && /putCards\(first, true\)/.test(page) && /LS\.get\("wl\.cards"/.test(page) && !/LS\.(set|del)\("wl\.cards"/.test(page)
    && (page.match(/id="roloBtn"/g) || []).length === 1 && (page.match(/id="deck"/g) || []).length === 1 && /t: "Record a Logbook entry"/.test(page) && (page.match(/^\s*\{ t: "/gm) || []).length === 6, "the deck or its storage is not as expected");
  check("page: New task and Library are the two drawers under the plate (once each); no drawer under the composer, no Library plate under the shelf", (page.match(/id="newTask"/g) || []).length === 1 && (page.match(/id="libBtn"/g) || []).length === 1 && /<div class="hutch">\s*<button id="newTask"[^>]*class="dwr"[\s\S]{0,260}<button id="libBtn"[^>]*class="dwr"/.test(page) && !/class="apron"|class="libbtn"/.test(page), "the drawers are not as expected");
  check("page: the console's readout is drawn here (seven-segment digits, an LCD with two lines) and goes dark with the lamp", /class='d7/.test(page) && /id="lcd1"/.test(page) && /id="model"/.test(page) && /body\[data-lamp=off\] \.ro \.d7>\*/.test(page) && /body\[data-lamp=off\] \.lcdglass::before/.test(page) && /id="clock"/.test(page), "a readout piece is missing");
  check("page: thread actions call only the four thread routes (Dec 5: plus undo, Rewind)", [...scripts.join("\n").matchAll(/"\/api\/session\/(\w+)"/g)].every((m) => ["rename", "delete", "pin", "undo"].includes(m[1])), "other route");
}

export { uiTests };
