// workshop_selftest_harness_install.mjs — the self-test's part for the one-click harness install and the Dec 6, 2026 audit
// fixes: the allowlist (only Codex CLI and Pi, by exact package), npm run by this Node with no shell (a made-up execFile:
// no npm, no network), one install at a time, the installed program found first and started by this Node, the route,
// the Settings buttons and their words; the engine swap that puts the old engine back, the Codex shim's tool-call
// deltas without an index and a request it can't translate. Everything on disk is in the system's temp folder.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { INSTALLABLE, harnessDir, installHarness, installedHarnessBin, npmCommand } from "./workshop_harness_install.mjs";
import { launchCodex, resolveCodex } from "./workshop_harness_codex.mjs";
import { resolvePi } from "./workshop_harness_pi.mjs";
import { setHarnessInstaller, settingsRoute } from "./workshop_settings_api.mjs";
import { swapInEngine } from "./workshop_wizard_engine.mjs";
import { startCodexShim } from "./workshop_codex_shim.mjs";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const fakeReq = (method, body = "") => Object.assign(Readable.from(body ? [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))] : []), { method, headers: {} });
async function route(method, p, body) { let out = null; await settingsRoute(fakeReq(method, body), new URL("http://127.0.0.1" + p), (status, o) => { out = { status, body: o }; }, async () => []); return out; }
const touch = (f, text = "// made-up\n") => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); };

async function harnessInstallTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-hninstall-"));
  try {
    // ---- 1. the allowlist ----
    check("install: only Codex CLI and Pi, by exact npm package, in a frozen list",
      JSON.stringify(Object.keys(INSTALLABLE)) === '["codex","pi"]' && INSTALLABLE.codex.pkg === "@openai/codex" && INSTALLABLE.pi.pkg === "@mariozechner/pi-coding-agent"
      && Object.isFrozen(INSTALLABLE) && Object.isFrozen(INSTALLABLE.codex) && JSON.stringify(INSTALLABLE.codex.relBin) === '["node_modules","@openai","codex","bin","codex.js"]', "");
    const calls = [], fake = (onRun) => (file, args, opts, cb) => { calls.push({ file, args, opts }); setTimeout(() => { const r = onRun ? onRun(args) : null; cb(r && r.err ? r.err : null, r && r.stdout || "", r && r.stderr || ""); }, 5); };
    const npm = { file: "NODE", pre: ["NPM-CLI.js"] };
    const refusals = [];
    for (const t of ["evil", "@openai/codex", "codex --global", "codex;calc", "__proto__", "constructor", "", null, 7]) {
      try { await installHarness(t, { baseDir: tmp, execFileImpl: fake(), npm }); refusals.push(`${t}: installed`); } catch (e) { if (e.status !== 400) refusals.push(`${t}: ${e.status} ${e.message}`); }
    }
    check("install: any other type, a package name, flags or prototype names are refused with 400 and npm is never run", !refusals.length && !calls.length, refusals.join(" | "));

    // ---- 2. a made-up npm: the exact command, no shell; the program found where npm puts it ----
    const base = path.join(tmp, "app"), cdir = harnessDir("codex", base), cbin = path.join(cdir, ...INSTALLABLE.codex.relBin);
    const r1 = await installHarness("codex", { baseDir: base, execFileImpl: fake(() => { touch(cbin); return null; }), npm });
    const c1 = calls[0] || { args: [], opts: {} };
    check("install: Codex CLI is installed with npm run by Node itself — exactly [npm-cli.js, install, --prefix, <app>\\bin\\harnesses\\codex, --no-audit, --no-fund, @openai/codex], no shell, hidden, 5 minutes at most",
      r1.ok === true && r1.bin === cbin && r1.dir === cdir && c1.file === "NODE" && JSON.stringify(c1.args) === JSON.stringify(["NPM-CLI.js", "install", "--prefix", cdir, "--no-audit", "--no-fund", "@openai/codex"])
      && c1.opts.shell === false && c1.opts.windowsHide === true && c1.opts.timeout === 300000 && c1.opts.cwd === cdir && installedHarnessBin("codex", base) === cbin, JSON.stringify(c1));
    const pkgDir = path.join(harnessDir("pi", base), "node_modules", "@mariozechner", "pi-coding-agent"), pbin = path.join(pkgDir, "dist", "cli.js");
    const r2 = await installHarness("pi", { baseDir: base, execFileImpl: fake(() => { touch(pbin); touch(path.join(pkgDir, "package.json"), JSON.stringify({ name: "@mariozechner/pi-coding-agent", bin: { pi: "dist/cli.js" } })); return null; }), npm });
    touch(path.join(pkgDir, "package.json"), JSON.stringify({ bin: { pi: "../../../../../outside.js" } })); touch(path.join(tmp, "outside.js"));
    const outside = installedHarnessBin("pi", base);
    check("install: Pi's program is read from its own package.json bin (and a bin pointing outside the package is ignored)", r2.ok === true && r2.bin === pbin && outside === "", JSON.stringify([r2.bin, outside]));
    let failed = null; try { await installHarness("codex", { baseDir: path.join(tmp, "app2"), execFileImpl: fake(() => ({ err: new Error("exit 1"), stderr: "npm ERR! 404 Not Found" })), npm }); } catch (e) { failed = e; }
    check("install: an npm failure says so plainly (502, the package and npm's error line)", failed && failed.status === 502 && /@openai\/codex/.test(failed.message) && /404 Not Found/.test(failed.message), failed && failed.message);
    let release; const slow = (file, args, opts, cb) => { release = () => cb(null, "", ""); };
    const first = installHarness("codex", { baseDir: path.join(tmp, "app3"), execFileImpl: slow, npm }).catch((e) => e);
    let second = null; try { await installHarness("pi", { baseDir: path.join(tmp, "app3"), execFileImpl: fake(), npm }); } catch (e) { second = e; }
    release(); const firstR = await first;
    check("install: one at a time — a second install while one runs is refused with 409 (and the first one still finishes)", second && second.status === 409 && /being installed already/.test(second.message) && firstR instanceof Error && firstR.status === 502, second && second.message);
    const nodeDir = path.join(tmp, "nodejs"), beside = path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"), pathNpm = path.join(tmp, "npmdir"), onPath = path.join(pathNpm, "node_modules", "npm", "bin", "npm-cli.js");
    touch(beside); touch(onPath);
    const n1 = npmCommand({ execPath: path.join(nodeDir, "node.exe"), env: { PATH: pathNpm }, isWin: true });
    const n2 = npmCommand({ execPath: path.join(tmp, "elsewhere", "node.exe"), env: { PATH: pathNpm }, isWin: true });
    const n3 = npmCommand({ execPath: path.join(tmp, "elsewhere", "node.exe"), env: { PATH: "" }, isWin: true });
    check("install: npm is the npm-cli.js beside Node first, else the one of an npm on PATH (both run by Node); on Windows, none found -> a plain error, never a shell",
      n1.file === path.join(nodeDir, "node.exe") && n1.pre[0] === beside && n2.pre[0] === onPath && n3 === null, JSON.stringify([n1, n2, n3]));

    // ---- 3. the installed copy first, run by this Node ----
    const fromPath = path.join(tmp, "path"); touch(path.join(fromPath, "codex.exe")); touch(path.join(fromPath, "pi.cmd"));
    check("Codex CLI: for \"codex\" (or nothing) the installed copy is used before PATH; a full path or another name is used as given",
      resolveCodex("", { env: { PATH: fromPath }, isWin: true, local: cbin }) === cbin && resolveCodex("codex", { env: { PATH: fromPath }, isWin: true, local: cbin }) === cbin
      && resolveCodex("codex", { env: { PATH: fromPath }, isWin: true, local: "" }) === path.join(fromPath, "codex.exe") && resolveCodex(path.join(fromPath, "codex.exe"), { local: cbin }) === path.join(fromPath, "codex.exe"), "");
    check("Pi: the same, the installed copy first", resolvePi("", { env: { PATH: fromPath }, isWin: true, local: pbin }) === pbin && resolvePi("pi", { env: { PATH: fromPath }, isWin: true, local: "" }) === path.join(fromPath, "pi.cmd"), "");
    const rec = []; launchCodex(cbin, ["exec", "-"], { cwd: tmp }, (file, args, opts) => { rec.push({ file, args, opts }); return {}; });
    check("Codex CLI: an installed .js program is started by this Node directly (process.execPath, no shell)", rec.length === 1 && rec[0].file === process.execPath && JSON.stringify(rec[0].args) === JSON.stringify([cbin, "exec", "-"]) && rec[0].opts.shell === false && rec[0].opts.cwd === tmp, JSON.stringify(rec));

    // ---- 4. the route and the page ----
    const seen = [];
    setHarnessInstaller(async (type) => { seen.push(type); if (type === "pi") throw Object.assign(new Error("Codex CLI is being installed already; wait for it to finish."), { status: 409 }); return { ok: true, type, bin: "x.js" }; });
    try {
      const ok = await route("POST", "/api/harness/install", { type: "codex" }), busy = await route("POST", "/api/harness/install", { type: "pi" });
      const bad = await Promise.all([{ type: "opencode" }, { type: "@openai/codex" }, { type: "__proto__" }, {}].map((b) => route("POST", "/api/harness/install", b)));
      const junk = await route("POST", "/api/harness/install", "{ not json");
      check("route: POST /api/harness/install { type } -> 200 { ok: true } for codex, 409 while one runs, 400 for anything not installable (nothing started)",
        ok.status === 200 && ok.body.ok === true && busy.status === 409 && busy.body.ok === false && bad.every((r) => r.status === 400 && r.body.ok === false) && junk.status === 400 && seen.join() === "codex,pi", JSON.stringify([ok, busy, bad.map((r) => r.status)]));
    } finally { setHarnessInstaller(null); }
    check("Settings: an Install button right below the harness note (hidden until needed) and one beside Test harness in Advanced",
      /<p class="fnote warnnote" id="sHarnessNote" hidden><\/p>\s*<div class="frow" id="sHarnessInstallRow" hidden><span class="flabel"><\/span><button type="button" class="sbtn" id="sHarnessInstall" data-i18n="hn\.install">Install<\/button><\/div>/.test(PAGE)
      && /id="aHnTest" data-i18n="adv\.hnTest">Test harness<\/button><button type="button" class="sbtn" id="aHnInstall" data-i18n="hn\.install" hidden>Install<\/button>/.test(PAGE), "");
    check("Settings script: Install disables both buttons, says it is installing, posts /api/harness/install, then probes again (the found note shows and the buttons hide); shown only for Codex CLI and Pi when missing",
      /btns\.forEach\(\(b\) => \{ b\.disabled = true; \}\); say\(t\("hn\.installing", \{ name: name \}\)\);/.test(SCRIPT_SETTINGS) && /await postJson\("\/api\/harness\/install", \{ type: type \}\);\s*say\(t\("hn\.installed", \{ name: name \}\), "ok"\);\s*const p = await harnessProbe\(\);/.test(SCRIPT_SETTINGS)
      && /const HN_INSTALLABLE = \["codex", "pi"\];/.test(SCRIPT_SETTINGS) && /if \(n === hnProbeN\) hnInstallShow\(!j\.ok\);/.test(SCRIPT_SETTINGS) && /finally \{ btns\.forEach\(\(b\) => \{ b\.disabled = false; \}\); \}/.test(SCRIPT_SETTINGS), "");
    const loc = path.join(HERE, "locales"), files = readdirSync(loc).filter((f) => f.endsWith(".json")), en = JSON.parse(readFileSync(path.join(loc, "en.json"), "utf8")), lost = [];
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
    for (const f of files) { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); for (const k of ["hn.install", "hn.installing", "hn.installed"]) if (typeof d[k] !== "string" || !d[k].trim() || ph(d[k]) !== ph(en[k])) lost.push(`${f}:${k}`); }
    check(`words: hn.install, hn.installing and hn.installed are in all ${files.length} language files with the same {placeholders}`, files.length === 13 && !lost.length && en["hn.install"] === "Install" && /\{name\}/.test(en["hn.installing"]), lost.join(", "));

    // ---- 5. the engine swap puts the old engine back when the new one can't go in ----
    const moves = [], rename = (fail) => (a, b) => { moves.push(`${path.basename(a)}->${path.basename(b)}`); if (fail && moves.length === 2) throw new Error("EPERM: the folder is in use"); };
    let swapErr = null; try { swapInEngine("stage", "llama-cpp", { rename: rename(true), exists: () => true, now: () => 1 }); } catch (e) { swapErr = e; }
    const failMoves = moves.splice(0).join(" ");
    const okOld = swapInEngine("stage", "llama-cpp", { rename: rename(false), exists: () => true, now: () => 2 }), okMoves = moves.splice(0).join(" ");
    const freshOld = swapInEngine("stage", "llama-cpp", { rename: rename(false), exists: () => false }), freshMoves = moves.splice(0).join(" ");
    check("engine swap: if the new engine can't be moved in, the old one is moved back before the error is passed on; otherwise the old one is kept aside (none on a first install)",
      swapErr && /EPERM/.test(swapErr.message) && failMoves === "llama-cpp->llama-cpp.old-1 stage->llama-cpp llama-cpp.old-1->llama-cpp"
      && okOld === "llama-cpp.old-2" && okMoves === "llama-cpp->llama-cpp.old-2 stage->llama-cpp" && freshOld === "" && freshMoves === "stage->llama-cpp", JSON.stringify([failMoves, okMoves, freshMoves]));

    // ---- 6. the Codex shim: tool-call deltas without an index, and a request it can't translate ----
    const lines = [
      { choices: [{ delta: { tool_calls: [{ id: "call_a", type: "function", function: { name: "shell", arguments: "{\"command\":" } }] } }] },
      { choices: [{ delta: { tool_calls: [{ function: { arguments: "[\"ls\"]}" } }] } }] },
      { choices: [{ delta: { tool_calls: [{ id: "call_b", type: "function", function: { name: "read_file", arguments: "{}" } }] } }] },
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ];
    const brain = http.createServer((req, res) => { req.resume(); req.on("end", () => { res.writeHead(200, { "Content-Type": "text/event-stream" }); for (const l of lines) res.write(`data: ${JSON.stringify(l)}\n\n`); res.end("data: [DONE]\n\n"); }); });
    await new Promise((r) => brain.listen(0, "127.0.0.1", r));
    const shim = await startCodexShim({ upstreamBaseUrl: `http://127.0.0.1:${brain.address().port}/v1`, model: "m" });
    try {
      const post = (body) => fetch(`${shim.url}/v1/responses`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${shim.token}` }, body });
      const text = await (await post(JSON.stringify({ input: "list files", stream: true }))).text();
      const evs = text.split("\n\n").map((b) => { const m = /^event: (\S+)\ndata: (.*)$/s.exec(b.trim()); return m ? { type: m[1], data: JSON.parse(m[2]) } : null; }).filter(Boolean);
      const added = evs.filter((e) => e.type === "response.output_item.added" && e.data.item.type === "function_call").map((e) => e.data.item);
      const argsOf = (item) => evs.filter((e) => e.type === "response.function_call_arguments.delta" && e.data.item_id === item.id).map((e) => e.data.delta).join("");
      check("shim: tool-call deltas without an index go on the open call (one call, its arguments whole); a delta naming another call id starts a new one",
        added.length === 2 && added[0].call_id === "call_a" && added[0].name === "shell" && argsOf(added[0]) === "{\"command\":[\"ls\"]}" && added[1].call_id === "call_b" && argsOf(added[1]) === "{}",
        JSON.stringify(added.map((a) => [a.call_id, a.name, argsOf(a)])));
      const nul = await post("null"), nulBody = await nul.json().catch(() => null);
      check("shim: a request it can't translate (a body of null) gets a clean 400 with the reason, not a blank 500", nul.status === 400 && /could not translate the request/.test(nulBody?.error?.message || ""), `${nul.status} ${JSON.stringify(nulBody)}`);
    } finally { await shim.close?.(); brain.close(); }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export { harnessInstallTests };
