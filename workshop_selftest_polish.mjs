// workshop_selftest_polish.mjs — 12. the self-test, part 11 (Pass 3C, Nov 20, 2026): the engine install picks from GitHub's
// real release list (every bNNNN build is a prerelease; the newest may still be uploading); the download folder is
// checked where it really leads (junctions, symlinks); the fresh-boot leak check ignores only the temp folder's own path;
// and the Lab's four picture fixes (the Inspect/Build housing centred so only the lever flips, the Pin lever flipping
// while its drawer is open, the Stop tape kept inside the switch's column, the card wheel behind the top shelf's lip).
// Made-up releases and servers on this PC only; links only inside a throwaway folder; no internet.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { CSS_PLATE } from "./workshop_page_css_plate.mjs";
import { CSS_SHELF } from "./workshop_page_css_shelf.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";
import { RELEASES_API, installEngine, pickAssets, pickRelease } from "./workshop_wizard_engine.mjs";
import { checkDest, makeJobs } from "./workshop_wizard_api.mjs";
import { scrubPaths } from "./workshop_selftest_final.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 30)); return f(); };

// the alpha of a WebP whose transparency is stored uncompressed (VP8X + ALPH method 0), as the two switches are
function webpAlpha(file) {
  const b = readFileSync(file);
  if (b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") return null;
  let w = 0, h = 0, alpha = null;
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString("latin1", i, i + 4), n = b.readUInt32LE(i + 4), d = b.subarray(i + 8, i + 8 + n);
    if (id === "VP8X") { w = d.readUIntLE(4, 3) + 1; h = d.readUIntLE(7, 3) + 1; }
    if (id === "ALPH" && d[0] === 0 && d.length === 1 + w * h) alpha = d.subarray(1);
    i += 8 + n + (n & 1);
  }
  return alpha ? { w, h, a: (x, y) => alpha[y * w + x] } : null;
}
// the alpha of an 8-bit RGBA PNG (the shelf pictures), filters undone
function pngAlpha(file) {
  const b = readFileSync(file); let w = 0, h = 0, depth = 0, type = 0; const idat = [];
  for (let i = 8; i < b.length;) {
    const n = b.readUInt32BE(i), id = b.toString("latin1", i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n);
    if (id === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; }
    if (id === "IDAT") idat.push(d);
    i += 12 + n;
  }
  if (depth !== 8 || type !== 6) return null;
  const raw = inflateSync(Buffer.concat(idat)), bpp = 4, stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const A = x >= bpp ? out[y * stride + x - bpp] : 0, B = y ? out[(y - 1) * stride + x] : 0, C = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      const p = A + B - C, pa = Math.abs(p - A), pb = Math.abs(p - B), pc = Math.abs(p - C);
      const pr = f === 0 ? 0 : f === 1 ? A : f === 2 ? B : f === 3 ? (A + B) >> 1 : pa <= pb && pa <= pc ? A : pb <= pc ? B : C;
      out[y * stride + x] = (src[x] + pr) & 255;
    }
  }
  return { w, h, a: (x, y) => out[(y * w + x) * 4 + 3] };
}

async function polishTests(check) {
  // ---- 1. the engine: GitHub's list, not /releases/latest ----
  const A = (tag, name, extra = {}) => ({ name, browser_download_url: `https://github.com/ggml-org/llama.cpp/releases/download/${tag}/${name}`, size: 100, digest: "sha256:" + "b".repeat(64), state: "uploaded", ...extra });
  const full = (tag, cuda = ["12.4", "13.1"]) => ({ tag_name: tag, prerelease: true, draft: false, assets: [
    ...cuda.flatMap((v) => [A(tag, `llama-${tag}-bin-win-cuda-${v}-x64.zip`), A(tag, `cudart-llama-bin-win-cuda-${v}-x64.zip`)]),
    A(tag, `llama-${tag}-bin-win-vulkan-x64.zip`), A(tag, `llama-${tag}-bin-win-cpu-x64.zip`), A(tag, `llama-${tag}-bin-macos-arm64.tar.gz`), A(tag, `llama-${tag}-bin-ubuntu-x64.tar.gz`), A(tag, `llama-${tag}-bin-ubuntu-vulkan-x64.tar.gz`)] });
  const v100 = { tag_name: "v1.0.0", prerelease: false, draft: false, assets: [{ name: "llama.cpp-v1.0.0.zip", browser_download_url: "https://github.com/ggml-org/llama.cpp/archive/v1.0.0.zip", size: 9 }] };
  const draft = { ...full("b12591"), draft: true };
  // the newest build, caught mid-upload: its CUDA 12 zip is there but not its cudart, CUDA 13 not yet, Vulkan still uploading
  const partial = { tag_name: "b12590", prerelease: true, draft: false, assets: [A("b12590", "llama-b12590-bin-win-cuda-12.4-x64.zip"), A("b12590", "llama-b12590-bin-win-vulkan-x64.zip", { state: "starter" }), A("b12590", "llama-b12590-bin-macos-arm64.tar.gz")] };
  const list = [v100, draft, partial, full("b12589"), full("b12588")];
  const pick = (l, o) => { const p = pickRelease(l, o); return `${p.tag}:${p.assets.map((a) => a.name).join("+")}`; };
  const win = { platform: "win32", arch: "x64", nvidia: true };
  check("engine: the release list is GitHub's /releases?per_page=10 (every llama.cpp build is a prerelease, so /releases/latest only finds v1.0.0)", RELEASES_API === "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10", RELEASES_API);
  check("engine: v1.0.0, a draft and a build still uploading are passed over; Windows + NVIDIA gets the first complete build, CUDA 12.4 with its cudart",
    pick(list, win) === "b12589:llama-b12589-bin-win-cuda-12.4-x64.zip+cudart-llama-bin-win-cuda-12.4-x64.zip", pick(list, win));
  check("engine: CUDA 12.x is preferred to 13.x even from an older build; 13.x when no listed build has 12.x; then Vulkan; never a CUDA zip without its cudart",
    pick([full("b1020", ["13.1"]), full("b1019", ["12.4", "13.1"])], win) === "b1019:llama-b1019-bin-win-cuda-12.4-x64.zip+cudart-llama-bin-win-cuda-12.4-x64.zip"
    && pick([full("b1020", ["13.1"]), full("b1019", ["13.1"])], win) === "b1020:llama-b1020-bin-win-cuda-13.1-x64.zip+cudart-llama-bin-win-cuda-13.1-x64.zip"
    && pick([full("b1020", [])], win) === "b1020:llama-b1020-bin-win-vulkan-x64.zip" && pick([partial], win) === ":", pick([full("b1020", ["13.1"]), full("b1019", ["12.4", "13.1"])], win));
  check("engine: other PCs from the same list (Windows without NVIDIA: Vulkan, skipping one still uploading; Mac: the newest that has it; Linux: CPU); one release on its own still works",
    pick(list, { platform: "win32", arch: "x64" }) === "b12589:llama-b12589-bin-win-vulkan-x64.zip" && pick(list, { platform: "darwin", arch: "arm64" }) === "b12590:llama-b12590-bin-macos-arm64.tar.gz"
    && pick(list, { platform: "linux", arch: "x64" }) === "b12589:llama-b12589-bin-ubuntu-x64.tar.gz" && pickAssets(full("b1007"), win).assets.length === 2 && pickRelease([v100], win).assets.length === 0, pick(list, { platform: "win32", arch: "x64" }));
  // a whole install from a made-up list on this PC
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-polish-")), pack = path.join(tmp, "pack"), app = path.join(tmp, "app");
  mkdirSync(path.join(pack, "bin"), { recursive: true }); mkdirSync(app);
  writeFileSync(path.join(pack, "bin", process.platform === "win32" ? "llama-server.exe" : "llama-server"), "fake");
  const tgz = path.join(tmp, "e.tar.gz"); spawnSync("tar", ["-czf", tgz, "-C", pack, "bin"], { windowsHide: true });
  const bytes = existsSync(tgz) ? readFileSync(tgz) : Buffer.alloc(0), digest = createHash("sha256").update(bytes).digest("hex");
  const gh = await serve((req, res) => {
    const base = `http://127.0.0.1:${gh.address().port}`, f = (tag) => ({ name: `llama-${tag}-bin-ubuntu-x64.tar.gz`, browser_download_url: `${base}/dl/${tag}.tar.gz`, size: bytes.length, digest: "sha256:" + digest, state: "uploaded" });
    if (req.url === "/repos/releases") return res.end(JSON.stringify([v100, { tag_name: "b31", draft: true, assets: [f("b31")] }, { tag_name: "b30", prerelease: true, assets: [{ ...f("b30"), state: "open" }] }, { tag_name: "b29", prerelease: true, assets: [f("b29")] }]));
    if (req.url === "/dl/b29.tar.gz") { res.writeHead(200, { "Content-Length": String(bytes.length) }); return res.end(bytes); }
    res.writeHead(404); res.end();
  });
  const base = `http://127.0.0.1:${gh.address().port}`, jobs = makeJobs();
  await installEngine(jobs, { appDir: app, platform: "linux", arch: "x64", api: base + "/repos/releases", urlOk: (u) => u.startsWith(base + "/dl/"), hostOk: (u) => u.hostname === "127.0.0.1" });
  await until(() => jobs.view().state !== "running");
  check("engine: a full install from the list form (v1.0.0 first, a draft, one still uploading) takes the first complete build", jobs.view().state === "done" && jobs.view().tag === "b29" && existsSync(jobs.view().path || ""), JSON.stringify([jobs.view().state, jobs.view().tag, jobs.view().error]));
  gh.closeAllConnections?.(); gh.close();

  // ---- 2. the fresh-boot leak check ----
  const t = "C:\\Users\\Riley\\AppData\\Local\\Temp\\wl-final-x1";
  const text = `${JSON.stringify({ s: t + "\\fresh\\Workshop\\Sessions\\" })} ${t.replaceAll("\\", "/")}/fresh ${t.toLowerCase()} and Riley`;
  check("fresh boot: the temp folder's own path (C:\\Users\\<name>\\…\\Temp\\…, as typed, JSON-escaped, with /) is taken out before the leak check, and a name anywhere else is still caught",
    !scrubPaths(text, t).replace(/ and Riley$/, "").includes("Riley") && / and Riley$/.test(scrubPaths(text, t)), scrubPaths(text, t));

  // ---- 3. the download folder, where it really leads ----
  const linkTo = { "d:\\models\\link": "D:\\Demo\\Workshop\\bin", "d:\\models\\pics": "D:\\Demo\\Alice", "d:\\models\\fine": "E:\\Models", "d:\\models\\bad": null };
  const fake = { exists: (p) => /^d:\\(models(\\(link|pics|fine|bad))?)?$/i.test(p.replace(/\\$/, "")) || /^d:\\?$/i.test(p), realpath: (p) => { const k = p.toLowerCase(); if (k in linkTo) { if (!linkTo[k]) throw new Error("EACCES"); return linkTo[k]; } return p; } };
  const demo = { companions: new Set(["alice"]), privateFolder: new Set(), appLow: "d:\\demo\\workshop", rootLow: "d:\\demo", archiveLow: "archive" };   // a made-up fence, the same on every install
  const dest = (d) => { try { return checkDest(d, demo, true, fake); } catch (e) { return "refused: " + e.message; } };
  check("download folder: a junction or symlink inside the chosen folder can't lead into the app's folder or a private folder; a link to an ordinary folder is fine",
    /^refused: .*app's own folder.*really leads to D:\\Demo\\Workshop\\bin/.test(dest("D:\\Models\\link\\gguf")) && /^refused: .*really leads to D:\\Demo\\Alice.*private/.test(dest("D:\\Models\\pics")) && dest("D:\\Models\\fine\\q") === "D:\\Models\\fine\\q"
    && /^refused: .*checked safely/.test(dest("D:\\Models\\bad\\x")) && dest("D:\\Models\\new\\deeper") === "D:\\Models\\new\\deeper", [dest("D:\\Models\\link\\gguf"), dest("D:\\Models\\fine\\q")].join(" | "));
  // a real link on this PC (a junction on Windows), inside the throwaway folder only
  const root = realpathSync.native(tmp), wsd = path.join(root, "Workshop"), models = path.join(root, "models"), link = path.join(models, "into-app");
  mkdirSync(wsd); mkdirSync(models);
  let made = false; try { symlinkSync(wsd, link, process.platform === "win32" ? "junction" : "dir"); made = true; } catch {}
  const k = (s) => s.replaceAll("/", "\\").toLowerCase();
  const fz = { companions: new Set(), privateFolder: new Set(), appLow: k(wsd), rootLow: k(root), archiveLow: "archive" };
  const real = (d) => { try { return checkDest(d, fz, process.platform === "win32"); } catch (e) { return "refused: " + e.message; } };
  check(`download folder: a real ${process.platform === "win32" ? "junction" : "symlink"} pointing at the app's folder is refused; the plain folder beside it is not`,
    made && /^refused: .*really leads/.test(real(path.join(link, "gguf"))) && real(path.join(models, "plain")) === path.join(models, "plain"), made ? real(path.join(link, "gguf")) : "could not make a link here");
  try { if (made) unlinkSync(link); } catch {}
  rmSync(tmp, { recursive: true, force: true });

  // ---- 4. the Lab's pictures ----
  const assets = path.join(HERE, "assets"), comp = cssRules(CSS_COMPOSER), plate = cssRules(CSS_PLATE), shelf = cssRules(CSS_SHELF);
  const ib = existsSync(assets) ? webpAlpha(path.join(assets, "inspect_build_lever.webp")) : "none";
  let geo = "no pictures here";
  if (ib && ib !== "none") {
    const span = (y) => { let l = -1, r = -1; for (let x = 0; x < ib.w; x++) if (ib.a(x, y) > 128) { if (l < 0) l = x; r = x; } return [l, r]; };
    const rows = [0.86, 0.9, 0.94].map((f) => span(Math.floor(ib.h * f)));                  // below the lever: the housing alone
    const mid = span(Math.floor(ib.h * 0.5)), hl = rows[0][0];
    const bottoms = []; for (let x = Math.round(mid[0] + (hl - mid[0]) * 0.35); x < hl - 1; x++) { let y = ib.h - 1; while (y > 0 && ib.a(x, y) <= 128) y--; bottoms.push(y); }
    const jump = Math.max(0, ...bottoms.slice(1).map((y, i) => Math.abs(y - bottoms[i])));
    geo = { w: ib.w, h: ib.h, housing: rows[0], centre: (rows[0][0] + rows[0][1] + 1) / 2, lever: mid[0], jump };
    geo.ok = rows.every((r) => Math.abs((r[0] + r[1] + 1) / 2 - ib.w / 2) <= 0.5) && mid[0] < hl - ib.w * 0.1 && jump <= 2;
  }
  check("Inspect/Build: the housing's middle is the picture's middle (so the two frames line up and only the brass lever moves); the handle's underside runs straight (no notch)",
    !existsSync(assets) || geo.ok === true, JSON.stringify(geo));
  check("Pin: the round lever shows its other frame while files are pinned OR while its drawer is open ([aria-expanded=true])", /pin_lever_up\.webp/.test(comp.filter((r) => r.sel === ":where([data-theme=lab]) .tool:is(.pinned,[aria-expanded=true]) .clip::before").map((r) => r.body).join()), "");
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8")), bv = plate.filter((r) => r.sel === ":where([data-theme=lab]) .breaker .bv").map((r) => r.body).join(";");
  check("Stop tape: in the Lab at most the knife switch's width, right-aligned under it and wrapped onto two short lines (never out over the bulb)",
    /max-width:var\(--kw\)/.test(bv) && /right:0/.test(bv) && /white-space:normal/.test(bv) && /text-wrap:balance/.test(bv) && /min-width:0/.test(bv)
    && en["brain.stop"] === "Stop brain click twice" && en["brain.armed"] === "CLICK AGAIN TO CUT" && /id="brkText">Stop brain click twice</.test(PAGE), bv);
  // Pass 5A (Nov 21, 2026): the card wheel left the top plank for the bench's lower-right corner (workshop_selftest_pass5a.mjs)
  check("card wheel: off the top plank since Pass 5A; the shelf picture still lets clicks through, and the wheel's picture is never clipped",
    !/bottom:[\d.]+%/.test(shelf.filter((r) => r.sel === ".rolo").map((r) => r.body).join()) && !/clip-path/.test(shelf.filter((r) => r.sel === ".roloimg").map((r) => r.body).join()) && /pointer-events:none/.test(shelf.find((r) => r.sel === ".shback,.shlegs").body), "");

  // ---- Pass 3D: two drawn frames per switch, and following the live turn ----
  const frames = (a, b) => existsSync(assets) ? [webpAlpha(path.join(assets, a)), webpAlpha(path.join(assets, b))] : null;
  const ibf = frames("inspect_build_lever.webp", "inspect_build_lever_right.webp");
  let still = "no pictures here";
  if (ibf) {
    const [l, r] = ibf, rows = [0.86, 0.9, 0.94].map((f) => Math.floor(l.h * f));
    let hl = l.w, hr = -1; for (const y of rows) for (let x = 0; x < l.w; x++) if (l.a(x, y) > 128) { hl = Math.min(hl, x); hr = Math.max(hr, x); }
    let rimSame = true; for (let y = 0; y < l.h; y++) for (const x of [hl + 12, hr - 12]) if (y < 14 || y > l.h - 14) rimSame &&= l.a(x, y) === r.a(x, y);
    for (const y of rows) for (let x = hl; x <= hr; x++) rimSame &&= l.a(x, y) === r.a(x, y);
    const mid = Math.floor(l.h * 0.5), leftOut = (f, x0, x1) => { let n = 0; for (let x = x0; x < x1; x++) n += f.a(x, mid) > 128; return n; };
    still = { size: [l.w, l.h, r.w, r.h], housing: [hl, hr], rimSame, leverLeft: [leftOut(l, 0, hl - 2), leftOut(r, 0, hl - 2)], leverRight: [leftOut(l, hr + 3, l.w), leftOut(r, hr + 3, l.w)] };
    still.ok = l.w === r.w && l.h === r.h && rimSame && still.leverLeft[0] > 40 && still.leverLeft[1] === 0 && still.leverRight[0] === 0 && still.leverRight[1] > 40;
  }
  check("Inspect/Build frames (Pass 3D): the same size, the housing's outline identical in both, the lever out to the left in one and to the right in the other",
    !existsSync(assets) || still.ok === true, JSON.stringify(still));
  const pinf = frames("pin_lever.webp", "pin_lever_up.webp");
  let pin = "no pictures here";
  if (pinf) { const [d, u] = pinf; let same = d.w === u.w && d.h === u.h; for (let y = 0; same && y < d.h; y++) for (let x = 0; x < d.w; x++) if (d.a(x, y) !== u.a(x, y)) { same = false; break; }
    pin = { size: [d.w, d.h, u.w, u.h], outlineSame: same, filesDiffer: !readFileSync(path.join(assets, "pin_lever.webp")).equals(readFileSync(path.join(assets, "pin_lever_up.webp"))) }; pin.ok = same && pin.filesDiffer; }
  check("Pin frames (Pass 3D): the collar's outline is the same, pixel for pixel, in both frames (only the lever differs)", !existsSync(assets) || pin.ok === true, JSON.stringify(pin));
  const deck = SCRIPT_DECK, sendBody = deck.slice(deck.indexOf("async function send()"), deck.indexOf('$("run").onclick = send;'));
  check("following the live turn: on Send and when the working card appears the thread goes to the bottom; during the run it sticks only while the reader is within 80 px (scrolling up stops it; growth of the turn is followed)",
    /const STICK_PX = 80;/.test(deck) && /s\.scrollHeight - s\.scrollTop - s\.clientHeight <= STICK_PX/.test(deck)
    && /running = ac; scene\(\); clockStart\(\); follow = true; toBottom\(\);/.test(sendBody) && /\$\("turns"\)\.appendChild\(el\);[\s\S]*?follow = true; toBottom\(\);\s*return;/.test(sendBody)
    && /if \(follow\) toBottom\(\);\n  \};/.test(sendBody) && !/scrollIntoView|const stick/.test(sendBody)
    && /addEventListener\("scroll", \(\) => \{ if \(running\) follow = nearBottom\(\); \}/.test(deck) && /new ResizeObserver\(\(\) => \{ if \(running && follow\) toBottom\(\); \}\)\.observe\(\$\("turns"\)\)/.test(deck), "");

  // ---- the shelf's two book pools (Nov 20, 2026, evening) ----
  const grab = (re) => (PAGE.match(re) || [""])[0];
  const src = [grab(/function hashOf\(x\) \{[^\n]*\n/), grab(/const BOOKS_LOW = [^\n]*\n/), grab(/function booksFor\(list\) \{[^\n]*\n/)].join("");
  let pools = "the shelf's book code was not found";
  try {
    const booksFor = new Function(src + "return booksFor;")(), HIGH = [2, 3, 4, 5, 7, 8], LOW = [1, 6, 9], bottoms = new Set(), bad = [];
    for (let n = 0; n < 300; n++) {
      const size = 1 + (n % 9), list = Array.from({ length: size }, (_, i) => ({ id: `2026-11-${String(1 + ((n * 7 + i * 3) % 28)).padStart(2, "0")}_10-${String(i).padStart(2, "0")}-${n % 60}_t${n}-${i}` }));
      const b = booksFor(list), got = list.map((t) => b[t.id]);
      if (got.some((k, i) => !(i < 6 ? HIGH : LOW).includes(k))) bad.push(`pool:${got}`);
      if (new Set(got).size !== got.length) bad.push(`repeat:${got}`);
      if (size === 9) bottoms.add(got.slice(6).join(","));
    }
    pools = { bad: bad.slice(0, 3), bottomArrangements: bottoms.size, ok: bad.length === 0 && bottoms.size >= 3 };
  } catch (e) { pools = String(e.message); }
  check("shelf books: the top two planks only get bs2/bs3/bs4/bs5/bs7/bs8, the bottom plank only bs1/bs6/bs9, no picture twice on the shelf, and different threads give different bottom rows",
    pools.ok === true && /book\[t\.id\]/.test(PAGE) && /list\.slice\(r \* 3, r \* 3 \+ 3\)/.test(PAGE), JSON.stringify(pools));
}

export { polishTests, pngAlpha, webpAlpha };
