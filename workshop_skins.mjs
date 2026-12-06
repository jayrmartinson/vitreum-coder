// workshop_skins.mjs — drop-in skin packs (Pass A, Dec 5, 2026). Part of the Workshop Lead.
// A skin pack is one folder in <app>\skins\ (beside this file): skins\<id>\skin.json, an optional skins\<id>\skin.css, and
// optional raster pictures (.webp .png .jpg .jpeg). Anyone can drop a folder in; nothing in it ever runs:
//  - the folder name is the skin's id: lowercase letters, digits, _ and - (no dots, no slashes), never a link or junction,
//    and its real path must sit right inside skins\
//  - skin.json (at most 8 KB): { name, author?, description?, baseTheme?, vars?, swatches? }. vars are CSS custom
//    properties (--name: value) with plain values only; other keys are ignored
//  - skin.css (at most 32 KB, UTF-8): no @import, javascript:, expression(, behavior:, -moz-binding, </style, image-set(,
//    backslash escapes or control characters; @keyframes may only move opacity and transform; url(…) may only name a
//    picture in the same folder (./foo.webp, foo.png…), and is rewritten to /skins/<id>/foo.webp. No http(s):, data:,
//    //, .., .svg or .js. The page's Content-Security-Policy (img-src 'self') is a second wall behind these checks.
//  - a pack that fails any check is left out of the list (the page never sees it); a settings file that names a pack
//    that is gone or broken simply gets the built-in look
//  - the pictures are served read-only at /skins/<id>/<file> (plain file names only, real path checked) like /assets/
// The variables go in as html[data-skin="<id>"][data-theme]{…}: the [data-theme] makes the rule outrank the theme's own
// :root[data-theme=…] palette, so a skin's colours win in every look.
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THEME_IDS as THEMES } from "./workshop_themes.mjs";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));     // the app's own folder (the same one workshop_config.mjs uses)
const SKIN_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const VAR_RE = /^--[a-z0-9-]{1,40}$/;
const HEX_RE = /^#[0-9a-f]{6}$/i;
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}\.(?:webp|png|jpe?g)$/i;    // a plain picture name: no dots but the extension's
const JSON_MAX = 8 * 1024, CSS_MAX = 32 * 1024, ASSET_MAX = 4 * 1024 * 1024, VALUE_MAX = 120;
const ASSET_TYPES = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };
const CTRL_ALL = /[\u0000-\u001f\u007f]/, CTRL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// words that would let a pack load something, run something, or step out of its <style>; and the page's own placeholders
const CSS_BANNED = [[/@import/i, "@import"], [/javascript:/i, "javascript:"], [/expression\s*\(/i, "expression("], [/behavior\s*:/i, "behavior:"],
  [/-moz-binding/i, "-moz-binding"], [/<\/style/i, "</style"], [/image-set\s*\(/i, "image-set("], [/\\/, "a backslash escape"], [/__[A-Z][A-Z0-9_]*__/, "a page placeholder"]];
const VALUE_BANNED = [[/url\s*\(/i, "url("], [/@import/i, "@import"], [/expression\s*\(/i, "expression("], [/javascript:/i, "javascript:"], [/<\/style/i, "</style"],
  [/[{};<>\\]/, "{ } ; < > or \\"], [/\/\*|\*\//, "a comment"], [/image-set\s*\(/i, "image-set("], [/__[A-Z][A-Z0-9_]*__/, "a page placeholder"]];

class SkinError extends Error {}
const bad = (why) => { throw new SkinError(why); };
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isSkinId = (id) => typeof id === "string" && SKIN_ID_RE.test(id);
const skinsRoot = (dir = APP_DIR) => path.join(dir, "skins");
const sameOrInside = (child, parent) => { const c = child.toLowerCase(), p = parent.toLowerCase(); return c.startsWith(p + path.sep.toLowerCase()) || c.startsWith(p + "/"); };

// skins\<id>: a real folder (not a link or junction) whose real path is skins\<id> itself
function skinFolder(id, dir = APP_DIR) {
  if (!isSkinId(id)) bad(`"${String(id).slice(0, 60)}" is not a skin id (lowercase letters, digits, _ and -)`);
  const root = skinsRoot(dir), f = path.join(root, id);
  let st; try { st = lstatSync(f); } catch { bad(`there is no skins\\${id} folder`); }
  if (st.isSymbolicLink() || !st.isDirectory()) bad(`skins\\${id} is not a plain folder`);
  const realRoot = realpathSync(root), real = realpathSync(f);
  if (real.toLowerCase() !== path.join(realRoot, id).toLowerCase()) bad(`skins\\${id} leads somewhere else`);
  return real;
}
// one plain file right inside the skin's folder (null when it is not there); a link, a folder or a big file is refused
function readInside(folder, file, max) {
  const f = path.join(folder, file);
  let st; try { st = lstatSync(f); } catch { return null; }
  if (st.isSymbolicLink() || !st.isFile()) bad(`${file} is not a plain file`);
  if (st.size > max) bad(`${file} is bigger than ${Math.round(max / 1024)} KB`);
  if (!sameOrInside(realpathSync(f), folder)) bad(`${file} leads outside the skin's folder`);
  return readFileSync(f);
}
const utf8 = (buf, file) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); } catch { bad(`${file} is not UTF-8 text`); } };
const text = (v, where, max, need = false) => {
  if (v === undefined || v === null) { if (need) bad(`${where} is missing`); return ""; }
  if (typeof v !== "string") bad(`${where} must be text`);
  const s = v.trim(); if (need && !s) bad(`${where} is empty`);
  if (s.length > max) bad(`${where} is longer than ${max} characters`); if (CTRL_ALL.test(s)) bad(`${where} has control characters`);
  return s;
};
function varValue(v, where) {
  if (typeof v !== "string" && typeof v !== "number") bad(`${where} must be text`);
  const s = String(v).trim();
  if (!s) bad(`${where} is empty`); if (s.length > VALUE_MAX) bad(`${where} is longer than ${VALUE_MAX} characters`);
  if (CTRL_ALL.test(s)) bad(`${where} has control characters`);
  for (const [re, what] of VALUE_BANNED) if (re.test(s)) bad(`${where} may not hold ${what}`);
  return s;
}
// skin.json -> the checked manifest
function checkManifest(raw) {
  if (!isObj(raw)) bad("skin.json must hold one { … } object");
  const m = { name: text(raw.name, "name", 40, true), author: text(raw.author, "author", 40), description: text(raw.description, "description", 160), baseTheme: "clean-dark", vars: {}, swatches: [] };
  if (raw.baseTheme !== undefined) { if (!THEMES.includes(raw.baseTheme)) bad(`baseTheme must be one of ${THEMES.join(", ")}`); m.baseTheme = raw.baseTheme; }
  if (raw.vars !== undefined) {
    if (!isObj(raw.vars) || Object.getPrototypeOf(raw.vars) !== Object.prototype) bad("vars must be a set of \"--name\": \"value\" pairs");
    const ks = Object.keys(raw.vars); if (ks.length > 64) bad("vars has more than 64 entries");
    for (const k of ks) { if (!VAR_RE.test(k)) bad(`vars: "${k.slice(0, 50)}" is not a CSS custom property like --c-bg`); m.vars[k] = varValue(raw.vars[k], `vars.${k}`); }
  }
  if (raw.swatches !== undefined) {
    if (!Array.isArray(raw.swatches) || raw.swatches.length > 4) bad("swatches must be a list of at most 4 colours");
    m.swatches = raw.swatches.map((c, i) => { if (typeof c !== "string" || !HEX_RE.test(c)) bad(`swatches[${i}] must be a #rrggbb colour`); return c.toLowerCase(); });
  }
  return m;
}
// the end of the { … } block that opens at s[open]; -1 when it never closes
function blockEnd(s, open) { let d = 0; for (let i = open; i < s.length; i++) { if (s[i] === "{") d++; else if (s[i] === "}" && --d === 0) return i; } return -1; }
// every @keyframes may only move opacity and transform
function checkKeyframes(css) {
  const re = /@(?:-[a-z]+-)?keyframes\b[^{]*\{/gi; let m;
  while ((m = re.exec(css))) {
    const open = m.index + m[0].length - 1, end = blockEnd(css, open);
    if (end < 0) bad("an @keyframes block is never closed");
    const body = css.slice(open + 1, end);
    for (const step of body.matchAll(/\{([^{}]*)\}/g)) for (const decl of step[1].split(";")) {
      if (!decl.trim()) continue;
      const prop = decl.split(":")[0].trim().toLowerCase();
      if (prop !== "opacity" && prop !== "transform") bad(`@keyframes may only animate opacity and transform (found "${prop.slice(0, 40)}")`);
    }
    // what is left between the steps may only be their selectors (from, to, 50%…): no loose declarations, no deeper blocks
    if (!/^[\s\w%.,-]*$/.test(body.replace(/\{[^{}]*\}/g, ""))) bad("an @keyframes block holds something other than from/to/% steps");
    re.lastIndex = end + 1;
  }
}
// skin.css -> the checked css, comments gone and every url(…) pointing at /skins/<id>/<file>
function checkCss(raw, id) {
  if (CTRL_TEXT.test(raw)) bad("skin.css has control characters");
  for (const [re, what] of CSS_BANNED) if (re.test(raw)) bad(`skin.css may not hold ${what}`);
  let css = raw.replace(/\/\*[\s\S]*?\*\//g, "");
  if (css.includes("/*")) bad("skin.css has a comment that is never closed");
  checkKeyframes(css);
  const wanted = (css.match(/url\s*\(/gi) || []).length;
  let done = 0;
  css = css.replace(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^'"()\s]*))\s*\)/gi, (all, a, b, c) => {
    const u = (a ?? b ?? c ?? "").trim(), name = u.replace(/^\.\//, "");
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|\.\.|\/|\.svg|\.js/i.test(name) || !FILE_RE.test(name)) bad(`skin.css: url(${u.slice(0, 60)}) must name a .webp, .png, .jpg or .jpeg file in the skin's own folder`);
    done++;
    return `url("/skins/${id}/${name}")`;
  });
  if (done !== wanted) bad("skin.css has a url( that is not a plain url(\"./picture.png\")");
  return css.trim();
}
// one pack, fully checked: { id, name, author, description, baseTheme, swatches, vars, css } (throws SkinError)
function loadSkin(id, dir = APP_DIR) {
  const folder = skinFolder(id, dir);
  const jbuf = readInside(folder, "skin.json", JSON_MAX); if (!jbuf) bad("skin.json is missing");
  let raw; try { raw = JSON.parse(utf8(jbuf, "skin.json")); } catch (e) { if (e instanceof SkinError) throw e; bad(`skin.json is not valid JSON (${e.message.slice(0, 80)})`); }
  const m = checkManifest(raw);
  const cbuf = readInside(folder, "skin.css", CSS_MAX);
  return { id, ...m, css: cbuf ? checkCss(utf8(cbuf, "skin.css"), id) : "" };
}
// every pack that passes, sorted by name; a broken one is skipped (and never throws here)
function listSkins(dir = APP_DIR) {
  let ents = []; try { ents = readdirSync(skinsRoot(dir), { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of ents) {
    if (!e.isDirectory() || !isSkinId(e.name)) continue;
    try { const s = loadSkin(e.name, dir); out.push({ id: s.id, name: s.name, author: s.author, description: s.description, baseTheme: s.baseTheme, swatches: s.swatches }); } catch {}
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
// the page's <style id="skinCss">: the variables as one rule, then the pack's own css; null for a missing or broken pack
function skinCssFor(id, dir = APP_DIR) {
  if (!isSkinId(id)) return null;
  let s; try { s = loadSkin(id, dir); } catch { return null; }
  const vars = Object.entries(s.vars).map(([k, v]) => `${k}:${v}`).join(";");
  const head = vars ? `html[data-skin="${id}"][data-theme]{${vars}}` : "";
  return { id, baseTheme: s.baseTheme, css: [head, s.css].filter(Boolean).join("\n") };
}
// GET /skins/<id>/<file>: a plain picture name inside a real skins\<id> folder, or null
function skinAssetFor(pathname, dir = APP_DIR) {
  let rest; try { rest = decodeURIComponent(String(pathname).slice("/skins/".length)); } catch { return null; }
  if (!String(pathname).startsWith("/skins/")) return null;
  const parts = rest.split("/");
  if (parts.length !== 2 || !isSkinId(parts[0]) || !FILE_RE.test(parts[1]) || rest.includes("..") || rest.includes("\\")) return null;
  try {
    const folder = skinFolder(parts[0], dir), f = path.join(folder, parts[1]), st = lstatSync(f);
    if (st.isSymbolicLink() || !st.isFile() || st.size > ASSET_MAX || !sameOrInside(realpathSync(f), folder)) return null;
    return { type: ASSET_TYPES[path.extname(parts[1]).toLowerCase()], body: readFileSync(f) };
  } catch { return null; }
}
// the server's door for /skins/… (same posture as /assets/: read-only, nosniff, 404 for anything else)
function skinRoute(req, res, u, dir = APP_DIR) {
  if (req.method !== "GET" || !u.pathname.startsWith("/skins/")) return false;
  const a = skinAssetFor(u.pathname, dir);
  if (!a) { res.writeHead(404, { "X-Content-Type-Options": "nosniff" }); res.end(); return true; }
  res.writeHead(200, { "Content-Type": a.type, "Cache-Control": "max-age=3600", "X-Content-Type-Options": "nosniff" });
  res.end(a.body);
  return true;
}
// what GET / puts in: the named pack when it is there and passes, else the built-in look (never an error)
function pageSkin(id, dir = APP_DIR) { const r = id ? skinCssFor(id, dir) : null; return r ? { skin: r.id, skinCss: r.css } : { skin: "", skinCss: "" }; }

export { SKIN_ID_RE, SkinError, isSkinId, listSkins, loadSkin, pageSkin, skinAssetFor, skinCssFor, skinRoute };
