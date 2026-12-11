// workshop_preview.mjs — Live Preview (Vitreum v1.2, Dec 11, 2026): the active project's own web page, served read-only
// Part of the Workshop Lead; the program starts from workshop_lead.mjs.
//
// Two doors, both GET (and HEAD) only:
//  - GET /api/preview/info (behind the page token, like every /api/ route): does the active project have an index.html?
//    Answers { ok, hasIndex, entry, projectName, url } and never a folder path; url is "/preview/<key>/" (or null).
//  - GET /preview/<key>/ and /preview/<key>/<relpath> (no token: a sandboxed <iframe> can't send one): static files from
//    inside the active project's root, and nothing else. <key> is 32 hex characters made fresh each time the Lead starts
//    (crypto.randomBytes(16)) and handed out only by /api/preview/info, behind the page token. A missing or wrong key
//    (bare /preview/, /preview/index.html, an old key from before a restart) is a 403, compared with timingSafeEqual.
//
// What keeps the door narrow (all checked before a byte is read):
//  - the address as it came in (before URL clean-up) must hold no "..", no %2e, no backslash, no NUL, no encoded slash, no
//    colon (drive letters, name:stream), no empty folder; each part is decoded once and checked again (no dot-files or
//    dot-folders like .env or .git, no name ending in a dot or space, no 8.3 short names, no device names like NUL or CON).
//    Any of these is a 403.
//  - the joined path must stay inside the real (resolved) root, and so must its real path after links and junctions are
//    followed; then the Workshop's fence (fenceOk) must allow it, so private words and secret files stay closed. 403.
//  - only known web file types are served (the MIME table below); any other kind of file is a 404.
//  - a request carrying a foreign Origin header (another web site, or another port on this PC) is refused (403), so a page
//    the person has open elsewhere can't fetch the project's files. Origin: null is let through: that is what the
//    Workshop's own sandboxed iframe sends. (Checked in a real browser, Dec 11, 2026: Chromium sends no Referer from an
//    opaque-origin iframe, so nothing in the request tells our iframe from another site's sandboxed iframe. That is why
//    the per-session key above exists: another site's sandboxed iframe can't guess it, so it reads nothing.)
//  - every answer carries X-Content-Type-Options: nosniff, Cache-Control: no-cache, and
//    Content-Security-Policy: sandbox allow-scripts allow-forms allow-pointer-lock, so even a preview page opened on its
//    own (outside the Workshop's iframe) runs in an opaque origin and can never read the Workshop page or its token.
//  - Access-Control-Allow-Origin: * is sent on /preview/* answers only (module scripts from an opaque-origin iframe are
//    CORS requests); /api/* never gets it, and the Lead's Origin and token checks still refuse the iframe there.
//  - .html pages get a tiny script right after <head> that forwards errors (error events, unhandled rejections and
//    console.error) to the Workshop page as { type: "vitreum-preview-err", message, source, line }.
import crypto from "node:crypto";
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { PORT } from "./workshop_consts.mjs";
import { fenceOk as liveFenceOk } from "./workshop_fence.mjs";
import { activeProject } from "./workshop_projects.mjs";

const PREFIX = "/preview";
const ENTRY = "index.html";
const KEY = crypto.randomBytes(16).toString("hex");    // this run's preview key: 32 hex characters, new at every start
const KEY_BUF = Buffer.from(KEY, "utf8");
const previewKey = () => KEY;
const previewUrl = () => `${PREFIX}/${KEY}/`;
const MAX_HTML = 8 * 1024 * 1024;          // an .html page is read whole (to add the error bridge): 8 MiB at most
const MAX_FILE = 256 * 1024 * 1024;        // anything else is streamed: 256 MiB at most
const MAX_PARTS = 32, MAX_PART = 255;

const MIME = Object.freeze({
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json",
});
const isHtml = (ext) => ext === ".html" || ext === ".htm";

// the error bridge: plain ES5, no globals left behind, never throws into the page
const BRIDGE = `<script>(function(){var P=window.parent;if(!P||P===window)return;` +
  `function s(m,src,l){try{P.postMessage({type:"vitreum-preview-err",message:String(m==null?"":m).slice(0,2000),source:String(src||"").slice(0,500),line:+l||0},"*")}catch(e){}}` +
  `window.addEventListener("error",function(e){var t=e&&e.target;if(t&&t!==window&&(t.src||t.href)){s("Failed to load "+(t.src||t.href),t.src||t.href,0);return}` +
  `s(e.message||"Error",e.filename,e.lineno)},true);` +
  `window.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;s("Unhandled promise rejection: "+(r&&r.message?r.message:String(r)),r&&r.fileName||"",r&&r.lineNumber||0)});` +
  `var ce=console.error;console.error=function(){try{s([].map.call(arguments,function(a){try{return a instanceof Error?a.message:typeof a==="string"?a:JSON.stringify(a)}catch(x){return String(a)}}).join(" "),"console.error",0)}catch(x){}` +
  `return ce.apply(console,arguments)}})();</script>`;

// put the bridge right after <head ...>; with no <head>, after <html ...>; else after <!DOCTYPE ...> (never before it:
// that would drop the page into quirks mode); else at the very top
function injectBridge(html) {
  const s = String(html);
  for (const rx of [/<head(?:\s[^>]*)?>/i, /<html(?:\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
    const m = rx.exec(s);
    if (m) return s.slice(0, m.index + m[0].length) + BRIDGE + s.slice(m.index + m[0].length);
  }
  return BRIDGE + s;
}

class PreviewError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const refuse = (status, msg) => { throw new PreviewError(status, msg); };
function inside(root, p) {
  const r = path.relative(root, p);
  return r === "" || (!!r && !r.startsWith("..") && !path.isAbsolute(r) && !r.split(/[\\/]/).includes(".."));
}

// the request's own path, exactly as it came in (no URL clean-up), without ?query or #hash
const rawPathOf = (req) => String(req.url || "").split(/[?#]/)[0];
const isPreviewPath = (p) => p === PREFIX || p.startsWith(PREFIX + "/");

// Pure: "/preview/<key>/<rest>" → { inner: "/preview/<rest>" } (the form previewParts reads), { redirect } for
// "/preview/<key>" without its slash, or a 403 when the key is missing or wrong (compared in constant time)
function checkKey(rawPath, key = KEY_BUF) {
  const raw = String(rawPath);
  const after = isPreviewPath(raw) ? raw.slice(PREFIX.length + 1) : "";
  const slash = after.indexOf("/");
  const given = slash < 0 ? after : after.slice(0, slash);
  const ok = /^[0-9a-f]{32}$/.test(given) && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given, "utf8"), key);
  if (!ok) refuse(403, "This preview address is missing its key or has an old one; open the preview from the Workshop page.");
  if (slash < 0) return { redirect: `${PREFIX}/${given}/` };
  return { inner: `${PREFIX}/${after.slice(slash + 1)}` };
}

// Pure: the raw request path → the decoded parts under /preview/ (a trailing "/" gives a last part of ""), or a refusal.
function previewParts(rawPath) {
  const raw = String(rawPath);
  if (!isPreviewPath(raw)) refuse(404, "not a preview address");
  const rest = raw.slice(PREFIX.length + 1);                                       // after "/preview/"
  if (/\.\.|%2e|%00|%5c|%2f|%3a|\\|\u0000|:/i.test(rest)) refuse(403, "That address tries to leave the project.");
  if (rest.length > 4096) refuse(403, "That address is too long.");
  const enc = rest === "" ? [""] : rest.split("/");
  if (enc.length > MAX_PARTS) refuse(403, "That address is too deep.");
  const parts = [];
  for (let i = 0; i < enc.length; i++) {
    const last = i === enc.length - 1;
    if (enc[i] === "") { if (last) { parts.push(""); continue; } refuse(403, "Empty folder names are not allowed."); }
    let seg;
    try { seg = decodeURIComponent(enc[i]); } catch { refuse(400, "Bad address."); }
    checkPart(seg);
    parts.push(seg);
  }
  return parts;
}
function checkPart(seg) {
  if (!seg || seg.length > MAX_PART) refuse(403, "Bad file or folder name.");
  if (seg === "." || seg === "..") refuse(403, "That address tries to leave the project.");
  if (/[\u0000-\u001f<>:"|?*\\/]/.test(seg)) refuse(403, "That name has characters file names don't use.");
  if (seg.startsWith(".")) refuse(403, "Hidden files and folders (like .env or .git) are never served.");
  if (/[ .]$/.test(seg)) refuse(403, "A name ending in a dot or space is not allowed.");
  if (/~\d/.test(seg)) refuse(403, "Short 8.3 names are not allowed.");
  if (/^(con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)(\..*)?$/i.test(seg)) refuse(403, "Device names are not allowed.");
}

// a foreign Origin (another site, another port) is refused; none (a navigation, a plain GET) or "null" (the sandbox) is not
function browserGate(req, port) {
  const own = port ? [`http://127.0.0.1:${port}`, `http://localhost:${port}`] : [];
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== "null" && !own.includes(origin)) refuse(403, "Only the Workshop's own preview may load these files.");
}

// Pure-ish (reads the disk, changes nothing): the parts → the real file to send, or a refusal / a redirect for a folder
function resolvePreviewFile(rootIn, parts, fenceOk) {
  if (typeof rootIn !== "string" || !rootIn) refuse(404, "No active project.");
  let root;
  try { root = realpathSync.native(rootIn); } catch { refuse(404, "The project's folder is not there."); }
  const wantsDir = parts[parts.length - 1] === "";
  const segs = wantsDir ? parts.slice(0, -1) : parts;
  const joined = path.resolve(root, ...segs);
  if (!inside(root, joined)) refuse(403, "That address tries to leave the project.");
  if (!existsSync(joined)) refuse(404, "Not found");
  let real;
  try { real = realpathSync.native(joined); } catch { refuse(403, "That path could not be resolved safely."); }
  if (!inside(root, real)) refuse(403, "That file links outside the project.");
  const relParts = path.relative(root, real).split(/[\\/]/).filter(Boolean);
  if (relParts.some((p) => p.startsWith(".") || p === "..")) refuse(403, "Hidden files and folders are never served.");
  if (!fenceOk(real)) refuse(403, "The Workshop's fence keeps that file closed.");
  let st;
  try { st = statSync(real); } catch { refuse(404, "Not found"); }
  if (st.isDirectory()) {
    if (!wantsDir) return { redirect: true };                                      // /preview/sub → /preview/sub/
    return resolvePreviewFile(rootIn, [...segs, ENTRY], fenceOk);
  }
  if (wantsDir) refuse(404, "Not found");
  if (!st.isFile()) refuse(403, "Only plain files are served.");
  const ext = path.extname(real).toLowerCase();
  if (!MIME[ext]) refuse(404, "That kind of file is not served in the preview.");
  if (st.size > (isHtml(ext) ? MAX_HTML : MAX_FILE)) refuse(413, "That file is too big for the preview.");
  return { file: real, ext, size: st.size };
}

const ctxRoot = (ctx) => (typeof ctx.root === "function" ? ctx.root() : ctx.root) ?? activeProject().root;
const ctxFence = (ctx) => (typeof ctx.fenceOk === "function" ? ctx.fenceOk : (p) => liveFenceOk(p));
const ctxPort = (ctx) => (ctx.port === undefined ? PORT : ctx.port);

function baseHeaders(type, port) {
  const h = { "Content-Type": type, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*",
    "Referrer-Policy": "strict-origin-when-cross-origin", "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-pointer-lock" };
  if (port) h["Content-Security-Policy"] += `; frame-ancestors http://127.0.0.1:${port} http://localhost:${port}`;
  return h;
}

// GET /preview/... → true when handled (answered), false when the address is not a preview one
async function handlePreviewStatic(req, res, u, ctx = {}) {
  const raw = rawPathOf(req);
  if (!isPreviewPath(raw) && !isPreviewPath(String(u?.pathname || ""))) return false;
  const port = ctxPort(ctx);
  const fail = (status, msg) => {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
    res.end(req.method === "HEAD" ? undefined : msg);
    return true;
  };
  try {
    if (!isPreviewPath(raw)) refuse(403, "That address tries to leave the project.");   // e.g. /x/../preview/ cleaned up by URL parsing
    if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("Allow", "GET, HEAD"); return fail(405, "Only GET and HEAD are allowed here."); }
    browserGate(req, port);
    const k = checkKey(raw);
    if (k.redirect) { res.writeHead(301, { Location: k.redirect, "Cache-Control": "no-cache" }); res.end(); return true; }
    const parts = previewParts(k.inner);
    const hit = resolvePreviewFile(ctxRoot(ctx), parts, ctxFence(ctx));
    if (hit.redirect) {
      const loc = previewUrl() + parts.map(encodeURIComponent).join("/") + "/";
      res.writeHead(301, { Location: loc, "Cache-Control": "no-cache" }); res.end(); return true;
    }
    const headers = baseHeaders(MIME[hit.ext], port);
    if (isHtml(hit.ext)) {
      const body = Buffer.from(injectBridge(readFileSync(hit.file, "utf8")), "utf8");
      res.writeHead(200, { ...headers, "Content-Length": body.length });
      res.end(req.method === "HEAD" ? undefined : body);
      return true;
    }
    res.writeHead(200, { ...headers, "Content-Length": hit.size });
    if (req.method === "HEAD") { res.end(); return true; }
    await new Promise((resolve) => {
      const s = createReadStream(hit.file);
      s.on("error", () => { try { res.destroy(); } catch {} resolve(); });
      s.on("end", resolve);
      s.pipe(res);
    });
    return true;
  } catch (e) {
    if (e instanceof PreviewError) return fail(e.status, e.message);
    return fail(500, "The preview could not read that file.");
  }
}

// GET /api/preview/info → true when handled. Call it only after the Lead's Origin and token checks.
async function handlePreviewApi(req, res, u, ctx = {}) {
  if (u?.pathname !== "/api/preview/info") return false;
  const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); return true; };
  if (req.method !== "GET") return json(405, { ok: false, error: "GET only" });
  let projectName = "";
  try { projectName = typeof ctx.projectName === "function" ? ctx.projectName() : (ctx.projectName ?? activeProject().name ?? ""); } catch {}
  let hasIndex = false;
  try { const hit = resolvePreviewFile(ctxRoot(ctx), [ENTRY], ctxFence(ctx)); hasIndex = !!hit.file; } catch {}
  return json(200, { ok: true, hasIndex, entry: hasIndex ? ENTRY : null, projectName: String(projectName), url: hasIndex ? previewUrl() : null });
}

// one call for both: the static door always, the API door only when the caller says its checks passed (authed: true)
async function tryHandlePreview(req, res, u, ctx = {}) {
  if (await handlePreviewStatic(req, res, u, ctx)) return true;
  return ctx.authed === true ? handlePreviewApi(req, res, u, ctx) : false;
}

export { BRIDGE, MIME, PreviewError, browserGate, checkKey, handlePreviewApi, handlePreviewStatic, injectBridge, previewKey, previewParts, previewUrl, resolvePreviewFile, tryHandlePreview };
