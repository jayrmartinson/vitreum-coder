// workshop_selftest_preview.mjs — self-tests for Live Preview (workshop_preview.mjs, Vitreum v1.2, Dec 11, 2026), plus the
// size and line caps of every file v1.2 added or changed. A throwaway project folder in the temp folder, a throwaway server on
// a free port; nothing outside the temp folder is read or written.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { BRIDGE, MIME, checkKey, handlePreviewApi, handlePreviewStatic, injectBridge, previewKey, previewParts, previewUrl } from "./workshop_preview.mjs";
import { startServer } from "./workshop_server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAP_BYTES = 34816, CAP_LINES = 600;
const V12_FILES = ["workshop_preview.mjs", "workshop_gpu_procs.mjs", "workshop_server.mjs", "workshop_selftest_ui.mjs", "workshop_selftest.mjs",
  "workshop_selftest_preview.mjs", "workshop_selftest_gpu_procs.mjs"];

// one raw request (the path is sent exactly as written: no URL clean-up of "..")
function raw(port, method, p, headers = {}) {
  return new Promise((resolve) => {
    const r = http.request({ host: "127.0.0.1", port, method, path: p, headers }, (res) => {
      const parts = []; res.on("data", (c) => parts.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    r.on("error", (e) => resolve({ status: 0, headers: {}, body: Buffer.from(e.message) }));
    r.end();
  });
}

async function previewTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "vitreum-preview-"));
  const root = path.join(tmp, "demo"), outside = path.join(tmp, "outside");
  const put = (rel, body) => { const f = path.join(root, rel); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, body); };
  let server = null;
  try {
    put("index.html", "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<title>Demo</title>\n<script type=\"module\" src=\"./input.js\"></script>\n</head><body></body></html>");
    put("bare.html", "<!DOCTYPE html>\n<p>no head here</p>");
    put("input.js", "export const keys = new Set();\n"); put("mod.mjs", "export default 1;\n"); put("style.css", "body{margin:0}");
    put("data.json", "{\"made\":\"up\"}"); put("pic.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>"); put("a.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    put("b.jpg", Buffer.from([0xff, 0xd8, 0xff])); put("c.webp", Buffer.from("RIFF0000WEBP")); put("m.wasm", Buffer.from([0, 0x61, 0x73, 0x6d]));
    put(".env", "MADE_UP_KEY=1"); put(".git/config", "[core]"); put("notes.xyz", "made-up"); put("forbidden.js", "// fence says no");
    put("sub/index.html", "<html><HEAD data-x=\"1\"><title>Sub</title></HEAD></html>"); put("sub/x.js", "1");
    mkdirSync(outside, { recursive: true }); writeFileSync(path.join(outside, "secret.js"), "made-up secret"); writeFileSync(path.join(tmp, "outside-secret.js"), "made-up secret");
    let linked = false;
    try { symlinkSync(outside, path.join(root, "linkout"), "junction"); linked = true; } catch {}

    const ctx = { root, fenceOk: (p) => !/forbidden/i.test(p), port: 0, projectName: "Made-up Demo" };
    server = http.createServer(async (req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      if (await handlePreviewStatic(req, res, u, ctx)) return;
      if (await handlePreviewApi(req, res, u, ctx)) return;
      res.writeHead(404); res.end();
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port; ctx.port = port;
    const get = (p, h) => raw(port, "GET", p, h);
    const K = previewUrl(), KEY = previewKey();                                    // "/preview/<key>/", made when the module loaded

    // ---- the entry page, the error bridge, and the headers every preview answer carries ----
    const idx = await get(K + "");
    const html = idx.body.toString("utf8");
    check("preview: GET /preview/ serves the project's index.html (200, text/html)", idx.status === 200 && /^text\/html/.test(idx.headers["content-type"]) && html.includes("<title>Demo</title>"), `${idx.status} ${idx.headers["content-type"]}`);
    check("preview: the error bridge sits right after <head> and posts { type: \"vitreum-preview-err\", message, source, line } to window.parent",
      html.includes("<head>" + BRIDGE) && html.indexOf(BRIDGE) === html.indexOf("<head>") + 6 && /window\.parent/.test(BRIDGE) && /vitreum-preview-err/.test(BRIDGE) && /message:/.test(BRIDGE) && /source:/.test(BRIDGE) && /line:/.test(BRIDGE), html.slice(0, 200));
    check("preview: the bridge forwards error events, unhandledrejection and console.error", /addEventListener\("error"/.test(BRIDGE) && /unhandledrejection/.test(BRIDGE) && /console\.error=function/.test(BRIDGE), "a forwarder is missing");
    check("preview: /preview/* answers carry Access-Control-Allow-Origin: *, nosniff and Cache-Control: no-cache",
      idx.headers["access-control-allow-origin"] === "*" && idx.headers["x-content-type-options"] === "nosniff" && idx.headers["cache-control"] === "no-cache", JSON.stringify(idx.headers));
    check("preview: every preview page is sandboxed by its own header (opaque origin even opened on its own), framed only by the Lead's page",
      /^sandbox allow-scripts allow-forms allow-pointer-lock; frame-ancestors http:\/\/127\.0\.0\.1:\d+ http:\/\/localhost:\d+$/.test(idx.headers["content-security-policy"] || "") && !/allow-same-origin/.test(idx.headers["content-security-policy"]), idx.headers["content-security-policy"]);
    const bare = (await get(K + "bare.html")).body.toString("utf8");
    check("preview: a page with no <head> gets the bridge after its <!DOCTYPE> (never before it: no quirks mode)", bare.startsWith("<!DOCTYPE html>" + BRIDGE), bare.slice(0, 40));
    const sub = (await get(K + "sub/")).body.toString("utf8");
    check("preview: <HEAD attr> in any case is found; a folder's index.html is served at /preview/sub/", sub.startsWith("<html><HEAD data-x=\"1\">" + BRIDGE), sub.slice(0, 60));
    check("preview: injectBridge puts the bridge at the very top when there is no <head>, <html> or <!DOCTYPE>", injectBridge("<p>x</p>") === BRIDGE + "<p>x</p>", "");

    // ---- MIME types ----
    const want = { "input.js": "text/javascript", "mod.mjs": "text/javascript", "style.css": "text/css", "data.json": "application/json", "pic.svg": "image/svg+xml",
      "a.png": "image/png", "b.jpg": "image/jpeg", "c.webp": "image/webp", "m.wasm": "application/wasm", "index.html": "text/html" };
    const wrong = [];
    for (const [f, t] of Object.entries(want)) { const r = await get(`${K}${f}`); if (r.status !== 200 || !String(r.headers["content-type"]).startsWith(t) || r.headers["access-control-allow-origin"] !== "*" || r.headers["x-content-type-options"] !== "nosniff") wrong.push(`${f}:${r.status}:${r.headers["content-type"]}`); }
    check("preview: MIME types for .html .js .mjs .css .json .svg .png .jpg .webp .wasm, each with ACAO * and nosniff", wrong.length === 0 && Object.keys(want).every((f) => MIME[path.extname(f)]), wrong.join(" "));
    const js = await get(K + "input.js");
    check("preview: a non-HTML file is sent byte for byte (no bridge)", js.body.toString("utf8") === "export const keys = new Set();\n", js.body.toString("utf8"));

    // ---- escape attempts: every one a 403 ----
    const absWin = encodeURI(path.join(outside, "secret.js").replace(/\\/g, "/"));
    const escapes = [K + "../outside-secret.js", K + "%2e%2e/outside-secret.js", K + "%2E%2E/%2E%2E/x.js", K + ".%2e/outside-secret.js", K + "sub/../../outside-secret.js",
      K + "..%5coutside-secret.js", K + "..\\outside-secret.js", K + "%2e%2e%2foutside-secret.js", K + "C:/Windows/win.ini", K + "C%3A%5CWindows%5Cwin.ini",
      `${K}${absWin}`, `${K}${encodeURIComponent(path.join(outside, "secret.js"))}`, K + "/etc/passwd", K + "%2fetc/passwd", K + "input.js%00.png",
      K + ".env", K + ".git/config", K + "%2eenv", K + "index.html::$DATA", K + "INDEX~1.HTM", K + "NUL.js", K + "con", K + "input.js.", K + "input.js%20",
      K + "../../../../../../Windows/win.ini", "/x/../preview/index.html"];
    const leaked = [];
    for (const p of escapes) { const r = await get(p); if (r.status !== 403 || /made-up secret|MADE_UP_KEY|\[core\]/.test(r.body.toString("utf8"))) leaked.push(`${p} -> ${r.status}`); }
    check(`preview: path traversal refused with 403 (${escapes.length} tries: ../, %2e%2e, %5c, absolute paths, drive letters, NUL, dot-files, 8.3 names, device names, trailing dots)`, leaked.length === 0, leaked.join(" | "));
    const prePath = (p) => { try { previewParts(p); return "allowed"; } catch (e) { return e.status; } };
    check("preview: previewParts refuses before the disk is touched (pure)", prePath("/preview/../x") === 403 && prePath("/preview/a/%2E%2E/b") === 403 && prePath("/preview/a.js") === "allowed" && JSON.stringify(previewParts("/preview/sub/")) === "[\"sub\",\"\"]", "");
    if (linked) {
      const j = await get(K + "linkout/secret.js");
      check("preview: a junction inside the project that points outside it is refused (403, real path checked)", j.status === 403 && !j.body.toString("utf8").includes("made-up secret"), `${j.status}`);
    } else check("preview: junction escape (skipped: this computer would not make a junction in the temp folder)", true, "");
    const fz = await get(K + "forbidden.js");
    check("preview: the Workshop's fence is asked about the real path; a fenced file is 403", fz.status === 403, `${fz.status}`);
    const unk = await get(K + "notes.xyz"), miss = await get(K + "nothing-here.js");
    check("preview: a file type outside the MIME table is not served (404), nor a missing file (404)", unk.status === 404 && miss.status === 404 && !unk.body.toString().includes("made-up"), `${unk.status} ${miss.status}`);
    const r1 = await get(`/preview/${KEY}`), r2 = await get(K + "sub");
    check("preview: /preview/<key> and a folder without its slash redirect (301) to the slash form (key kept), so ./relative imports work", r1.status === 301 && r1.headers.location === K && r2.status === 301 && r2.headers.location === K + "sub/", `${r1.status} ${r1.headers.location} ${r2.status} ${r2.headers.location}`);

    // ---- the per-session key: required on every static address ----
    check("preview: the key is 32 hex characters (crypto.randomBytes(16)) and the preview address is \"/preview/<key>/\"", /^[0-9a-f]{32}$/.test(KEY) && K === `/preview/${KEY}/`, K);
    const flip = KEY.slice(0, -1) + (KEY.endsWith("0") ? "1" : "0");
    const noKey = ["/preview/", "/preview", "/preview/index.html", "/preview/input.js", "/preview/sub/", "/preview/data.json"];
    const badKey = [`/preview/${flip}/`, `/preview/${flip}/input.js`, `/preview/${KEY.toUpperCase()}/`, `/preview/${KEY.slice(0, 31)}/`, `/preview/${KEY}0/`, `/preview/${"0".repeat(32)}/index.html`,
      `/preview/x${KEY}/`, `/preview/${KEY.slice(0, 16)}/${KEY.slice(16)}/`, `/preview/%${KEY.slice(0, 2)}${KEY.slice(2)}/`, `/preview/../${KEY}/index.html`];
    const gotIn = [];
    for (const p of [...noKey, ...badKey]) { const r = await get(p); if (r.status !== 403 || r.body.toString("utf8").includes("Demo") || r.headers["access-control-allow-origin"]) gotIn.push(`${p} -> ${r.status}`); }
    check(`preview: a missing key (${noKey.length} addresses, bare /preview/ and /preview/index.html among them) is refused with 403, nothing served`, !gotIn.some((x) => noKey.some((p) => x.startsWith(p + " "))), gotIn.join(" | "));
    check(`preview: a wrong key (${badKey.length} tries: one character off, upper case, too short, too long, split, %-encoded, all zeros) is refused with 403`, gotIn.length === 0, gotIn.join(" | "));
    const ok1 = await get(K), ok2 = await get(K + "input.js");
    check("preview: the right key serves the page and its files (200)", ok1.status === 200 && ok1.body.toString("utf8").includes("<title>Demo</title>") && ok2.status === 200, `${ok1.status} ${ok2.status}`);
    const ck = (p) => { try { return JSON.stringify(checkKey(p)); } catch (e) { return e.status; } };
    check("preview: checkKey compares in constant time (crypto.timingSafeEqual) and strips the key for the path checks (pure)",
      ck(`/preview/${KEY}/a/b.js`) === JSON.stringify({ inner: "/preview/a/b.js" }) && ck(`/preview/${flip}/a.js`) === 403 && ck("/preview/") === 403 &&
      /timingSafeEqual\(/.test(readFileSync(path.join(HERE, "workshop_preview.mjs"), "utf8")), String(ck(`/preview/${KEY}/a/b.js`)));
    let other = "";
    try { other = execFileSync(process.execPath, ["--input-type=module", "-e", "const m = await import('./workshop_preview.mjs'); process.stdout.write(m.previewKey());"], { cwd: HERE, encoding: "utf8", timeout: 60000, windowsHide: true }).trim(); } catch (e) { other = "error: " + e.message.slice(0, 80); }
    check("preview: each start makes a new key (a second Lead process gets a different one, so an old address stops working)", /^[0-9a-f]{32}$/.test(other) && other !== KEY, other);
    const post = await raw(port, "POST", K + "input.js"), head = await raw(port, "HEAD", K + "input.js");
    check("preview: only GET and HEAD (POST is 405); HEAD gives the headers and no body", post.status === 405 && head.status === 200 && head.body.length === 0 && head.headers["content-length"] === "31", `${post.status} ${head.status} ${head.body.length}`);

    // ---- another web site can't read the project's files ----
    const own = `http://127.0.0.1:${port}`;
    const evil = await get(K + "data.json", { origin: "https://evil.example" });
    const sandboxed = await get(K + "input.js", { origin: "null", "sec-fetch-site": "cross-site", "sec-fetch-dest": "script", referer: `${own}/` });
    const otherPort = await get(K + "data.json", { origin: `http://127.0.0.1:${port + 1}`, "sec-fetch-site": "same-site", "sec-fetch-dest": "empty" });
    const ownPage = await get(K + "data.json", { origin: own }), noRef = await get(K + "input.js", { origin: "null", "sec-fetch-site": "cross-site", "sec-fetch-dest": "script" });
    const nav = await get(K + "", { "sec-fetch-site": "same-origin", "sec-fetch-dest": "iframe" });
    check("preview: a foreign Origin is refused (403); the Workshop's own sandboxed iframe (Origin: null, Referer from this Lead) gets the module with ACAO *",
      evil.status === 403 && sandboxed.status === 200 && sandboxed.headers["access-control-allow-origin"] === "*", `${evil.status} ${sandboxed.status}`);
    check("preview: another port on this PC is a foreign Origin too (403); the Lead's own origin, the iframe's own load and a sandboxed module load with no Referer (as Chromium sends it) get 200",
      otherPort.status === 403 && ownPage.status === 200 && noRef.status === 200 && nav.status === 200, `${otherPort.status} ${ownPage.status} ${noRef.status} ${nav.status}`);

    // ---- /api/preview/info ----
    const info = await get("/api/preview/info");
    let ij = {}; try { ij = JSON.parse(info.body.toString("utf8")); } catch {}
    check("preview: GET /api/preview/info → { ok: true, hasIndex: true, entry: \"index.html\", projectName, url: \"/preview/<key>/\" }, with no folder path in it",
      info.status === 200 && ij.ok === true && ij.hasIndex === true && ij.entry === "index.html" && ij.projectName === "Made-up Demo" && ij.url === K && JSON.stringify(Object.keys(ij)) === JSON.stringify(["ok", "hasIndex", "entry", "projectName", "url"]) && !info.body.toString().includes(tmp) && !info.body.toString().includes(tmp.replace(/\\/g, "\\\\")), info.body.toString());
    check("preview: /api/* answers never carry Access-Control-Allow-Origin", info.headers["access-control-allow-origin"] === undefined, info.headers["access-control-allow-origin"]);
    ctx.root = outside;
    const none = JSON.parse((await get("/api/preview/info")).body.toString("utf8"));
    check("preview: a project with no index.html → hasIndex: false, entry: null, url: null", none.ok === true && none.hasIndex === false && none.entry === null && none.url === null, JSON.stringify(none));
    ctx.root = path.join(tmp, "gone");
    const gone = await get(K + "");
    check("preview: a project folder that is not there gives 404, not an error", gone.status === 404, `${gone.status}`);

    // ---- the Lead's server: the static door before the /api/ wall, the API doors after the token check ----
    const srv = String(startServer), wall = srv.indexOf('if (!u.pathname.startsWith("/api/"))'), token = srv.indexOf('req.headers["x-lead-token"] !== TOKEN');
    const st = srv.indexOf("handlePreviewStatic(req, res, u)"), api = srv.indexOf("handlePreviewApi(req, res, u)"), gp = srv.indexOf("tryHandleGpuProcs(req, res, u");
    check("preview: server wiring: /preview/* is answered before the /api/ wall (no token), /api/preview/info and /api/gpu/* only after the Origin and token checks",
      st > 0 && st < wall && wall < token && api > token && gp > token, `static ${st}, wall ${wall}, token ${token}, api ${api}, gpu ${gp}`);
    const serverSrc = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8");
    check("preview: the server itself never sends Access-Control-Allow-Origin (only /preview/* answers have it); its page may frame only itself (frame-src 'self')",
      !/Access-Control-Allow-Origin/i.test(serverSrc) && /frame-src 'self'/.test(srv) && /frame-ancestors 'none'/.test(srv), "");
  } finally {
    try { server?.close(); } catch {}
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
  }

  // ---- caps and public-safety of every file v1.2 added or changed ----
  const over = [], bad = [];
  const personal = new RegExp("[AB]:[\\\\/]+" + "Demo", "i"), byName = new RegExp("task" + "kill[^\\n]*[\"'/]" + "I" + "M\\b", "i");   // spelled in pieces so this line can't match itself
  for (const f of V12_FILES) {
    let s; try { s = readFileSync(path.join(HERE, f), "utf8"); } catch { over.push(`${f}: missing`); continue; }
    const bytes = Buffer.byteLength(s, "utf8"), lines = s.split(/\r?\n/).length - (s.endsWith("\n") ? 1 : 0);
    if (bytes > CAP_BYTES || lines > CAP_LINES) over.push(`${f}: ${bytes} bytes, ${lines} lines`);
    if (byName.test(s)) bad.push(`${f}: stops by image name`);
    if (["workshop_preview.mjs", "workshop_gpu_procs.mjs", "workshop_selftest_preview.mjs", "workshop_selftest_gpu_procs.mjs"].includes(f) && personal.test(s)) bad.push(`${f}: a personal folder path`);
  }
  check(`v1.2 caps: ${V12_FILES.length} new or changed workshop_*.mjs files are each <= ${CAP_BYTES} bytes and <= ${CAP_LINES} lines`, over.length === 0, over.join("; "));
  check("v1.2 safety: no stop-by-image-name anywhere in them, and the four new files name no personal folder", bad.length === 0, bad.join("; "));
}

export { previewTests };
