// workshop_selftest_skins.mjs — the self-test's part for drop-in skin packs (Pass A, Dec 5, 2026): workshop_skins.mjs on a
// throwaway skins\ folder (good packs found, bad ones refused for the right reason, pictures served only from inside their
// own folder), the page's <html data-skin> and <style id=skinCss>, the settings' "skin", the Settings row and its words in
// every language, and, for real, a fresh copy booted in a throwaway folder: /api/skins, /skins/<id>/<file>, PUT /api/config
// and the page falling back to the built-in look when the named pack's folder is gone. No brain, nothing of the app changed.
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SkinError, isSkinId, listSkins, loadSkin, pageSkin, skinAssetFor, skinCssFor, skinRoute } from "./workshop_skins.mjs";
import { ConfigError, THEMES as CONFIG_THEMES, buildConfig } from "./workshop_config.mjs";
import { THEME_IDS } from "./workshop_themes.mjs";
import { sanitized, saveConfig } from "./workshop_config_store.mjs";
import { PAGE, renderPage } from "./workshop_page.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return f(); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const SKIN_KEYS = ["skin.label", "skin.none", "skin.refresh", "skin.refreshTip", "skin.note", "skin.by", "skin.missing", "skin.found"];
const GOOD_CSS = `/* a comment that goes */ .a{background:url("./tile.png")} .b{background:url(paper.webp)} .c{background:url( './photo.jpeg' )}
@keyframes fade{from{opacity:0;transform:scale(.9)}50%{opacity:.5}to{opacity:1}}`;
const pack = (root, id, json, css, files = {}) => {
  const d = path.join(root, "skins", id); mkdirSync(d, { recursive: true });
  if (json !== undefined) writeFileSync(path.join(d, "skin.json"), typeof json === "string" ? json : JSON.stringify(json));
  if (css !== undefined) writeFileSync(path.join(d, "skin.css"), css);
  for (const [f, b] of Object.entries(files)) writeFileSync(path.join(d, f), b);
};
// [folder, skin.json, skin.css, the words the refusal must hold]
const BAD = [
  ["bad-import", { name: "x" }, "@import 'x.css';", /@import/],
  ["bad-js", { name: "x" }, "a{b:javascript:alert(1)}", /javascript:/],
  ["bad-expr", { name: "x" }, "a{width:expression(alert(1))}", /expression\(/],
  ["bad-style", { name: "x" }, "a{}</style><script>alert(1)</script>", /<\/style/],
  ["bad-http", { name: "x" }, "a{background:url(http://example.com/a.png)}", /url\(http/],
  ["bad-https", { name: "x" }, "a{background:url('https://example.com/a.png')}", /url\(https/],
  ["bad-proto", { name: "x" }, "a{background:url(//example.com/a.png)}", /url\(\/\//],
  ["bad-data", { name: "x" }, "a{background:url(data:image/png;base64,AAAA)}", /url\(data:/],
  ["bad-svg", { name: "x" }, "a{background:url(./pic.svg)}", /pic\.svg/],
  ["bad-jsfile", { name: "x" }, "a{background:url(./run.js)}", /run\.js/],
  ["bad-dotdot", { name: "x" }, "a{background:url(../amber-crt/tile.png)}", /\.\.\/amber/],
  ["bad-subdir", { name: "x" }, "a{background:url(./img/tile.png)}", /img\/tile/],
  ["bad-kf", { name: "x" }, "@keyframes k{from{opacity:0}to{color:red}}", /only animate opacity and transform \(found "color"\)/],
  ["bad-kf-loose", { name: "x" }, "@keyframes k{width:9px;to{opacity:1}}", /from\/to\/% steps/],
  ["bad-kf-open", { name: "x" }, "@keyframes k{to{opacity:1}", /never closed/],
  ["bad-escape", { name: "x" }, "a{background:u\\72l(http://x)}", /backslash/],
  ["bad-imageset", { name: "x" }, "a{background:image-set('https://x/a.png' 1x)}", /image-set/],
  ["bad-binding", { name: "x" }, "a{-moz-binding:x}", /-moz-binding/],
  ["bad-behavior", { name: "x" }, "a{behavior: x}", /behavior:/],
  ["bad-ctrl", { name: "x" }, "a{}\u0001", /control/],
  ["bad-placeholder", { name: "x" }, "a{content:'__LEAD_TOKEN__'}", /placeholder/],
  ["bad-comment", { name: "x" }, "a{} /* never closed", /never closed/],
  ["bad-bareurl", { name: "x" }, "a{background:url(./a b.png)}", /url\(/],
  ["bad-big", { name: "x" }, "a{}" + " ".repeat(33 * 1024), /bigger than 32 KB/],
  ["bad-var-url", { name: "x", vars: { "--a": "url(x.png)" } }, undefined, /url\(/],
  ["bad-var-semi", { name: "x", vars: { "--a": "red;}body{display:none" } }, undefined, /\{ \} ; < > or/],
  ["bad-var-style", { name: "x", vars: { "--a": "</style><script>" } }, undefined, /<\/style/],
  ["bad-var-name", { name: "x", vars: { "color": "red" } }, undefined, /CSS custom property/],
  ["bad-var-long", { name: "x", vars: { "--a": "x".repeat(121) } }, undefined, /longer than 120/],
  ["bad-noname", { author: "x" }, undefined, /name is missing/],
  ["bad-longname", { name: "x".repeat(41) }, undefined, /longer than 40/],
  ["bad-theme", { name: "x", baseTheme: "neon" }, undefined, /baseTheme must be one of/],
  ["bad-swatch", { name: "x", swatches: ["red"] }, undefined, /#rrggbb/],
  ["bad-swatches", { name: "x", swatches: ["#000000", "#000000", "#000000", "#000000", "#000000"] }, undefined, /at most 4/],
  ["bad-json", "{ not json", undefined, /not valid JSON/],
  ["bad-jsonbig", JSON.stringify({ name: "x", description: "y".repeat(9000) }), undefined, /bigger than 8 KB/],
  ["bad-nojson", undefined, "a{}", /skin\.json is missing/],
];

async function skinsTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-skins-"));
  try {
    // ---- 1. the module, on a throwaway skins\ folder ----
    cpSync(path.join(HERE, "skins", "amber-crt"), path.join(tmp, "skins", "amber-crt"), { recursive: true });
    pack(tmp, "test-skin", { name: "Test Skin", author: "Tester", description: "for the self-test", baseTheme: "clean-light", vars: { "--c-bg": "#101010", "--x-pad": "4px 2px" }, swatches: ["#ABCDEF"], extra: "ignored" },
      GOOD_CSS, { "tile.png": PNG, "paper.webp": Buffer.from("RIFF0000WEBPVP8 "), "photo.jpeg": Buffer.from([0xff, 0xd8, 0xff]), "evil.svg": "<svg onload='alert(1)'/>", "evil.js": "alert(1)" });
    for (const [id, j, c] of BAD) pack(tmp, id, j, c);
    pack(tmp, "Bad_Upper", { name: "x" }); pack(tmp, "has.dot", { name: "x" });
    writeFileSync(path.join(tmp, "skins", "loose-file"), "not a folder");
    let junction = false;
    try { symlinkSync(path.join(tmp, "skins", "test-skin"), path.join(tmp, "skins", "linked"), "junction"); junction = true; } catch {}

    const ids = listSkins(tmp).map((s) => s.id), ts = listSkins(tmp).find((s) => s.id === "test-skin");
    check(`skins: listSkins finds exactly the two good packs among ${readdirSync(path.join(tmp, "skins")).length} entries (broken packs, bad names, a loose file${junction ? ", a junction" : ""} skipped without a crash)`,
      JSON.stringify(ids) === '["amber-crt","test-skin"]' && ts && ts.name === "Test Skin" && ts.author === "Tester" && ts.baseTheme === "clean-light" && JSON.stringify(ts.swatches) === '["#abcdef"]' && !("vars" in ts) && !("css" in ts) && !("extra" in ts), JSON.stringify(ids));
    check("skins: listSkins on a folder with no skins\\ gives [] (a fresh install)", JSON.stringify(listSkins(path.join(tmp, "nowhere"))) === "[]", "");
    const r = skinCssFor("test-skin", tmp) || {};
    check("skins: vars compile to one html[data-skin=\"<id>\"][data-theme]{…} rule ahead of the pack's css; comments go",
      r.id === "test-skin" && r.baseTheme === "clean-light" && r.css.startsWith('html[data-skin="test-skin"][data-theme]{--c-bg:#101010;--x-pad:4px 2px}\n.a{') && !r.css.includes("/*"), r.css && r.css.slice(0, 120));
    check("skins: relative raster url(…) (quoted, bare, ./ or not) are rewritten to /skins/<id>/<file>; @keyframes with opacity/transform only pass",
      r.css.includes('url("/skins/test-skin/tile.png")') && r.css.includes('url("/skins/test-skin/paper.webp")') && r.css.includes('url("/skins/test-skin/photo.jpeg")') && !/url\(["']?\.\//.test(r.css) && /@keyframes fade/.test(r.css), r.css);
    const amber = skinCssFor("amber-crt", tmp), amberSrc = readFileSync(path.join(HERE, "skins", "amber-crt", "skin.css"), "utf8") + readFileSync(path.join(HERE, "skins", "amber-crt", "skin.json"), "utf8");
    check("skins: the starter pack amber-crt passes: base look terminal, pure CSS (no url(, no http, no pictures in its folder)",
      !!amber && amber.baseTheme === "terminal" && /^html\[data-skin="amber-crt"\]\[data-theme\]\{--c-bg:#0a0703;/.test(amber.css) && !/url\(|https?:|@import/i.test(amberSrc)
      && readdirSync(path.join(HERE, "skins", "amber-crt")).sort().join(",") === "skin.css,skin.json", amber && amber.css.slice(0, 80));
    const wrong = [];
    for (const [id, , , why] of BAD) {
      let msg = ""; try { loadSkin(id, tmp); } catch (e) { msg = e instanceof SkinError ? e.message : `other: ${e.message}`; }
      if (!why.test(msg) || skinCssFor(id, tmp) !== null) wrong.push(`${id}: ${msg || "accepted"}`);
    }
    check(`skins: all ${BAD.length} bad packs are refused for the right reason (@import, javascript:, expression(, </style, http/https/data/// urls, .svg, .js, .., keyframes, escapes, bad vars and manifests…)`, !wrong.length, wrong.join(" | "));
    const goodIds = ["a", "0", "amber-crt", "x_1", "a".repeat(48)], badIds = ["", "A", "a.b", "..", "../x", "a/b", "a\\b", "-a", "_a", "a b", "a".repeat(49), 7, null, undefined, "Bad_Upper", "has.dot"];
    check("skins: isSkinId takes only lowercase letters, digits, _ and - (first a letter or digit, at most 48), no dots or slashes",
      goodIds.every(isSkinId) && !badIds.some(isSkinId) && badIds.every((x) => skinCssFor(x, tmp) === null), badIds.filter(isSkinId).join(","));
    check("skins: path traversal is refused: '..', '../skins/amber-crt', 'skins/..', and a pack name with a slash", ["..", "../skins/amber-crt", "skins/..", "amber-crt/../test-skin", "test-skin\\..\\amber-crt"].every((x) => skinCssFor(x, tmp) === null && pageSkin(x, tmp).skin === ""), "");
    if (junction) check("skins: a junction inside skins\\ is neither listed nor served", !ids.includes("linked") && skinCssFor("linked", tmp) === null && skinAssetFor("/skins/linked/tile.png", tmp) === null, "");

    // ---- 2. the pictures: /skins/<id>/<file> ----
    const a = skinAssetFor("/skins/test-skin/tile.png", tmp), w = skinAssetFor("/skins/test-skin/paper.webp", tmp), j = skinAssetFor("/skins/test-skin/photo.jpeg", tmp);
    const nope = ["/skins/test-skin/evil.svg", "/skins/test-skin/evil.js", "/skins/test-skin/skin.json", "/skins/test-skin/skin.css", "/skins/test-skin/../amber-crt/skin.json", "/skins/test-skin/..%2Ftile.png",
      "/skins/test-skin/%2e%2e%5ctile.png", "/skins/test-skin/sub/tile.png", "/skins/Test-Skin/tile.png", "/skins/test-skin/missing.png", "/skins/test-skin/a.b.png", "/skins/../workshop_config.json",
      "/skins/test-skin/tile.png%00.png", "/skins/test-skin", "/skins/", "/skins/test-skin/%E0%A4%A", "/assets/tile.png"].filter((p) => skinAssetFor(p, tmp) !== null);
    check("skins: skinAssetFor serves only plain .png/.webp/.jpg/.jpeg names inside skins\\<id> (no .svg/.js/.json/.css, .., %2F, subfolders, wrong case, bad escapes)",
      a && a.type === "image/png" && a.body.equals(PNG) && w && w.type === "image/webp" && j && j.type === "image/jpeg" && !nope.length, nope.join(" "));
    const fakeRes = () => { const o = { code: 0, headers: null, body: null }; o.writeHead = (c, h) => { o.code = c; o.headers = h || {}; }; o.end = (b) => { o.body = b; }; return o; };
    const r1 = fakeRes(), r2 = fakeRes(), r3 = fakeRes();
    const h1 = skinRoute({ method: "GET" }, r1, new URL("http://x/skins/test-skin/tile.png"), tmp), h2 = skinRoute({ method: "GET" }, r2, new URL("http://x/skins/test-skin/evil.svg"), tmp);
    const h3 = skinRoute({ method: "POST" }, r3, new URL("http://x/skins/test-skin/tile.png"), tmp), h4 = skinRoute({ method: "GET" }, fakeRes(), new URL("http://x/api/skins"), tmp);
    check("skins: the /skins/ door answers 200 image/png with nosniff, 404 (nosniff) for anything else, and leaves POST and /api/ alone",
      h1 && r1.code === 200 && r1.headers["Content-Type"] === "image/png" && r1.headers["X-Content-Type-Options"] === "nosniff" && r1.body.equals(PNG) && h2 && r2.code === 404 && r2.headers["X-Content-Type-Options"] === "nosniff" && h3 === false && h4 === false, `${r1.code} ${r2.code} ${h3} ${h4}`);

    // ---- 3. a pack that is gone: the built-in look, never an error ----
    pack(tmp, "soon-gone", { name: "Soon gone", vars: { "--c-bg": "#222222" } });
    const before = pageSkin("soon-gone", tmp);
    rmSync(path.join(tmp, "skins", "soon-gone"), { recursive: true, force: true });
    const after = pageSkin("soon-gone", tmp), pg = renderPage({ token: "T".repeat(48), theme: "clean-dark", skin: after.skin, skinCss: after.skinCss });
    check("skins: when the settings name a deleted pack, the page falls back to data-skin=\"\" and an empty <style id=skinCss> (no error)",
      before.skin === "soon-gone" && after.skin === "" && after.skinCss === "" && pageSkin("", tmp).skin === "" && pg.includes('data-theme="clean-dark" data-skin="" data-vdiff="1">') && pg.includes('<style id="skinCss"></style></head>'), JSON.stringify(after));

    // ---- 4. the page ----
    const tok = "a".repeat(48), html = renderPage({ token: tok, theme: "terminal", skin: "amber-crt", skinCss: amber.css });
    const evil = [renderPage({ token: tok, skin: '"><script>alert(1)</script>', skinCss: "a{}" }), renderPage({ token: tok, skin: "x", skinCss: "a{}</style><script>alert(1)</script>" }), renderPage({ token: tok, skin: "x", skinCss: "a{content:'__LEAD_TOKEN__'}" })];
    check("page: renderPage puts the skin into <html data-skin> and its css into <style id=skinCss> right after palCss; the token still goes into the script",
      html.startsWith('<!doctype html><html lang="en" data-theme="terminal" data-skin="amber-crt" data-vdiff="1">') && html.includes('<style id="palCss"></style><style id="skinCss">' + amber.css + "</style></head>")
      && html.includes(`const TOKEN = "${tok}"`) && !/__SKIN__|__SKIN_CSS__/.test(html), html.slice(0, 120));
    check("page: a bad skin id, css that would close the <style>, or css holding a placeholder puts nothing in (and the token stays in the script)",
      evil.every((p) => /data-skin="(x)?"/.test(p) && p.includes('<style id="skinCss"></style>') && !/alert\(1\)/.test(p) && p.includes(`const TOKEN = "${tok}"`)), "");
    check("page: <html data-skin=\"__SKIN__\"> and <style id=\"skinCss\">/*__SKIN_CSS__*/</style> right after the palette's <style>",
      PAGE.includes('<html lang="en" data-theme="__THEME__" data-skin="__SKIN__" data-vdiff="__VDIFF__">') && PAGE.includes('<style id="palCss">/*__PALETTE__*/</style><style id="skinCss">/*__SKIN_CSS__*/</style></head>'), "");

    // ---- 5. the settings: "skin" checked, written, and shown ----
    const cfgErr = (v) => { try { buildConfig({ skin: v }); return null; } catch (e) { return e instanceof ConfigError ? "refused" : e.message; } };
    check("settings: skin defaults to \"\", takes a pack id (installed or not), and refuses anything else", buildConfig({}).skin === "" && buildConfig({ skin: "amber-crt" }).skin === "amber-crt" && buildConfig({ skin: "not-installed" }).skin === "not-installed"
      && ["../x", "A", "a.b", "a/b", 5, true, {}, " amber-crt"].every((v) => cfgErr(v) === "refused") && JSON.stringify(CONFIG_THEMES) === JSON.stringify(THEME_IDS), "");
    const file = path.join(tmp, "cfg", "workshop_config.json"); mkdirSync(path.dirname(file), { recursive: true });
    const s1 = saveConfig({ skin: "amber-crt" }, { file, apply: false }), onDisk1 = JSON.parse(readFileSync(file, "utf8"));
    let refused = false; try { saveConfig({ skin: "../evil" }, { file, apply: false }); } catch (e) { refused = e instanceof ConfigError; }
    const onDisk2 = JSON.parse(readFileSync(file, "utf8")), s3 = saveConfig({ theme: "terminal" }, { file, apply: false }), s4 = saveConfig({ skin: "" }, { file, apply: false });
    check("settings: PUT-style save writes skin as checked, refuses a bad one (nothing written), keeps it through other changes, and clears it with \"\"",
      s1.config.skin === "amber-crt" && onDisk1.skin === "amber-crt" && refused && onDisk2.skin === "amber-crt" && s3.config.skin === "amber-crt" && sanitized(s3.config).skin === "amber-crt" && s4.config.skin === "" && JSON.parse(readFileSync(file, "utf8")).skin === "", JSON.stringify(onDisk2));

    // ---- 6. the wiring, the Settings row, the words ----
    const srv = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8"), api = readFileSync(path.join(HERE, "workshop_settings_api.mjs"), "utf8");
    check("wiring: the server serves /skins/ through skinRoute before the token check and renders GET / with pageSkin(c.skin); /api/skins and configView().skins are in the settings routes",
      srv.includes("if (skinRoute(req, res, u)) return;") && srv.indexOf("if (skinRoute(req, res, u)) return;") < srv.indexOf('if (!u.pathname.startsWith("/api/"))') && /sk = pageSkin\(c\.skin\)/.test(srv) && /skin: sk\.skin, skinCss: sk\.skinCss/.test(srv)
      && /p === "\/api\/skins" && req\.method === "GET"/.test(api) && /json\(200, \{ skins: listSkins\(\), active, css: pageSkin\(active\)\.skinCss \}\)/.test(api) && /canBrowse: canBrowse\(\), skins: listSkins\(\) \}/.test(api), "");
    check("Settings: a Skin pack row right below Look / Custom colours (#sSkinRow, <select id=sSkin>, #sSkinRefresh, a note naming skins\\)",
      /id="sPal"><\/div><\/div>\s*<div class="frow" id="sSkinRow"><label for="sSkin" data-i18n="skin\.label">Skin pack<\/label><select id="sSkin"><\/select><button type="button" class="sbtn" id="sSkinRefresh"/.test(PAGE) && /data-i18n="skin\.note">[^<]*skins\\/.test(PAGE), "");
    check("Settings script: None + the installed packs, Refresh asks GET /api/skins, Save sends skin and applies it at once (data-skin and #skinCss)",
      /"<option value=''>" \+ esc\(t\("skin\.none"\)\) \+ "<\/option>"/.test(SCRIPT_SETTINGS) && /\$\("sSkinRefresh"\)\.onclick = async \(\) => \{\s*try \{ const j = await \(await api\("\/api\/skins"\)\)\.json\(\);/.test(SCRIPT_SETTINGS)
      && /language: d\.language, skin: d\.skin \|\| "",/.test(SCRIPT_SETTINGS) && /document\.documentElement\.dataset\.skin = j\.css \? j\.active : ""; \$\("skinCss"\)\.textContent = j\.css \|\| "";/.test(SCRIPT_SETTINGS)
      && /if \(\(j\.config\.skin \|\| ""\) !== skinWas\) applySkin\(\);/.test(SCRIPT_SETTINGS) && /skinOptions\(SET\.skins \|\| \[\], c\.skin \|\| ""\);/.test(SCRIPT_SETTINGS), "");
    const loc = path.join(HERE, "locales"), files = readdirSync(loc).filter((f) => f.endsWith(".json")), en = JSON.parse(readFileSync(path.join(loc, "en.json"), "utf8")), lost = [];
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
    for (const f of files) { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); for (const k of SKIN_KEYS) if (typeof d[k] !== "string" || !d[k].trim() || ph(d[k]) !== ph(en[k])) lost.push(`${f}:${k}`); }
    const asked = [...new Set([...PAGE.matchAll(/["'](skin\.[A-Za-z]+)["']/g)].map((m) => m[1]))].filter((k) => !(k in en));
    check(`words: all ${SKIN_KEYS.length} skin.* words are in all ${files.length} language files with the same {placeholders}, and every one the page asks for exists`, files.length === 13 && !lost.length && !asked.length && en["skin.none"] === "None (built-in look)", lost.concat(asked).join(", "));
    const LEAK = /[A-Z]:\\\\?Demo|\bDemo\b|\bRiley\b|\bAlice\b|\bNico\b|\bNova\b|\bRemy\b/;
    const texts = [readFileSync(path.join(HERE, "workshop_skins.mjs"), "utf8"), readFileSync(path.join(HERE, "skins", "README.md"), "utf8"), ...files.flatMap((f) => { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); return SKIN_KEYS.map((k) => d[k]); })];
    check("skins: workshop_skins.mjs, skins\\README.md and the skin.* words name no Demo path or person", !texts.some((x) => LEAK.test(x)), (texts.find((x) => LEAK.test(x)) || "").match(LEAK)?.[0]);
    const kb = (f) => statSync(path.join(HERE, f)).size;
    check("skins: size budgets: workshop_skins.mjs, the settings script and the dialogs at most 34 KB; workshop_page_script_core.mjs at most 30 KB",
      kb("workshop_skins.mjs") <= 34 * 1024 && kb("workshop_page_script_settings.mjs") <= 34 * 1024 && kb("workshop_page_dialogs.mjs") <= 34 * 1024 && kb("workshop_page_script_core.mjs") <= 30 * 1024, `${kb("workshop_skins.mjs")} ${kb("workshop_page_script_core.mjs")}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // ---- 7. for real: a fresh copy in a throwaway folder, its settings naming a pack that is not there ----
  const tmp2 = mkdtempSync(path.join(os.tmpdir(), "wl-skins-http-")), wdir = path.join(tmp2, "fresh", "Workshop");
  mkdirSync(path.join(wdir, "locales"), { recursive: true });
  for (const f of readdirSync(HERE)) if (/^workshop_.*\.mjs$|^launch_workshop_brain\.cjs$/.test(f)) copyFileSync(path.join(HERE, f), path.join(wdir, f));
  copyFileSync(path.join(HERE, "locales", "en.json"), path.join(wdir, "locales", "en.json"));
  cpSync(path.join(HERE, "skins", "amber-crt"), path.join(wdir, "skins", "amber-crt"), { recursive: true });
  pack(path.join(wdir), "test-skin", { name: "Test Skin" }, ".t{background:url(tile.png)}", { "tile.png": PNG, "evil.svg": "<svg/>" });
  writeFileSync(path.join(wdir, "workshop_config.json"), JSON.stringify({ skin: "gone-skin" }, null, 2));
  const port = await new Promise((res) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  const child = spawn(process.execPath, [path.join(wdir, "workshop_lead.mjs"), `--port=${port}`], { cwd: path.join(tmp2, "fresh"), windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const up = await until(() => /is open on http:\/\/127\.0\.0\.1:\d+/.test(log) || child.exitCode !== null, 15000);
  const R = {};
  try {
    if (up && child.exitCode === null) {
      const base = `http://127.0.0.1:${port}`, page0 = await fetch(`${base}/`);
      R.html0 = await page0.text(); R.page0 = page0.status;
      const token = (R.html0.match(/const TOKEN = "([0-9a-f]{48})"/) || [])[1], hd = { "x-lead-token": token, "Content-Type": "application/json" };
      R.skins0 = await (await fetch(`${base}/api/skins`, { headers: hd })).json();
      R.cfg0 = await (await fetch(`${base}/api/config`, { headers: hd })).json();
      R.noToken = (await fetch(`${base}/api/skins`)).status;
      const pic = await fetch(`${base}/skins/test-skin/tile.png`);
      R.pic = { status: pic.status, type: pic.headers.get("content-type"), nosniff: pic.headers.get("x-content-type-options"), same: Buffer.from(await pic.arrayBuffer()).equals(PNG) };
      R.nope = [];
      for (const p of ["/skins/test-skin/evil.svg", "/skins/..%2Fworkshop_config.json", "/skins/test-skin/..%5C..%5Cworkshop_config.json", "/skins/test-skin/skin.json", "/skins/gone-skin/tile.png"]) R.nope.push((await fetch(base + p)).status);
      const put1 = await fetch(`${base}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { skin: "amber-crt" } }) });
      R.put1 = { status: put1.status, body: await put1.json() };
      R.put2 = (await fetch(`${base}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { skin: "../evil" } }) })).status;
      R.file = JSON.parse(readFileSync(path.join(wdir, "workshop_config.json"), "utf8"));
      R.html1 = await (await fetch(`${base}/`)).text();
      R.skins1 = await (await fetch(`${base}/api/skins`, { headers: hd })).json();
      rmSync(path.join(wdir, "skins", "amber-crt"), { recursive: true, force: true });     // the pack is deleted while it is the chosen one
      const page2 = await fetch(`${base}/`); R.page2 = page2.status; R.html2 = await page2.text();
      R.skins2 = await (await fetch(`${base}/api/skins`, { headers: hd })).json();
      R.put3 = (await fetch(`${base}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { skin: "" } }) })).status;
    }
  } catch (e) { log += `\n(fetch: ${e.message})`; }
  finally { try { child.kill(); } catch {} }
  await until(() => child.exitCode !== null || child.signalCode !== null, 3000);
  const ids = (x) => JSON.stringify(((x && x.skins) || []).map((s) => s.id));
  check("over HTTP: settings naming a missing pack still serve the page (200, data-skin=\"\", empty skinCss); /api/skins lists the packs with active \"gone-skin\" and no css; /api/config carries skins",
    R.page0 === 200 && /data-skin="" data-vdiff="1">/.test(R.html0) && R.html0.includes('<style id="skinCss"></style>') && ids(R.skins0) === '["amber-crt","test-skin"]' && R.skins0.active === "gone-skin" && R.skins0.css === ""
    && ids(R.cfg0) === '["amber-crt","test-skin"]' && R.cfg0.config?.skin === "gone-skin" && R.noToken === 403, `${R.page0} ${ids(R.skins0)} ${R.skins0?.active} ${log.slice(-300)}`);
  check("over HTTP: GET /skins/<id>/<file> sends the picture (image/png, nosniff); .svg, .., %5C, skin.json and a missing pack's folder get 404",
    R.pic?.status === 200 && R.pic.type === "image/png" && R.pic.nosniff === "nosniff" && R.pic.same && JSON.stringify(R.nope) === "[404,404,404,404,404]", JSON.stringify([R.pic, R.nope]));
  check("over HTTP: PUT /api/config { skin } round-trips (saved, a bad id refused with 400), and the next page is sent with the pack's rule",
    R.put1?.status === 200 && R.put1.body.config?.skin === "amber-crt" && R.put2 === 400 && R.file?.skin === "amber-crt" && /data-skin="amber-crt" data-vdiff="1">/.test(R.html1 || "")
    && R.html1.includes('<style id="skinCss">html[data-skin="amber-crt"][data-theme]{') && R.skins1?.active === "amber-crt" && /^html\[data-skin="amber-crt"\]/.test(R.skins1.css || ""), `${R.put1?.status} ${R.put2} ${JSON.stringify(R.file)}`);
  check("over HTTP: with the chosen pack's folder deleted, the page still loads in the built-in look and /api/skins no longer lists it; clearing skin works",
    R.page2 === 200 && /data-skin="" data-vdiff="1">/.test(R.html2 || "") && R.html2.includes('<style id="skinCss"></style>') && ids(R.skins2) === '["test-skin"]' && R.skins2.css === "" && R.put3 === 200, `${R.page2} ${ids(R.skins2)} ${R.put3}`);
  rmSync(tmp2, { recursive: true, force: true });
  if (existsSync(tmp2)) check("skins: the throwaway folders are cleaned up", false, tmp2);
}

export { skinsTests };
