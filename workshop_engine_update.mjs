// workshop_engine_update.mjs — Settings → Advanced: a manual "Update llama.cpp" (Dec 5, 2026). Part of the Workshop Lead.
// Only ever run when the person clicks Check / Update in Settings → Advanced: never on start, never on a timer.
//   detectInstalledVersion(serverPath)  llama-server --version (no shell, 5 s), read into { ok, raw, version, build }
//   checkEngineUpdate({ serverPath })   GitHub's official ggml-org/llama.cpp release list (the wizard's RELEASES_API and
//                                       pickRelease, so the same build for this PC and the same URL rules, ASSET_URL), set
//                                       against the installed build: { installed, latestTag, assetName, upToDate, … }
//   applyEngineUpdate({ … })            refuses while a task runs (409); downloads and unpacks beside the engine folder
//                                       (the brain keeps running meanwhile); stops the Workshop's own brain only if it runs
//                                       (the injected stopBrain: its port, never every llama-server on the PC); moves the
//                                       old engine folder to <Archive>\YYYY-MM-DD-llama-update-hhmmss\ BEFORE the new one
//                                       goes in; runs the new llama-server --version, and puts the old folder back if that
//                                       fails; saves backend.llamaServer only when the program's path changed.
// Never touched: a folder that is a drive's root, the workspace root or the app's own folder (or holds one of them), the
// workspace's Program\ and Archive\ folders, Sessions\, the system's folders, a private folder, a folder that has no
// llama-server in it, and a folder that also holds .gguf models.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync } from "node:fs";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { APP_DIR } from "./workshop_config.mjs";
import { makeJobs } from "./workshop_wizard_api.mjs";
import { ASSET_URL, RELEASES_API, findServerIn, ghHostOk, pickRelease } from "./workshop_wizard_engine.mjs";

class EngineUpdateError extends Error { constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; Object.assign(this, extra); } }
const no = (msg, status = 400, extra) => { throw new EngineUpdateError(msg, status, extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const officialUrl = (u) => ASSET_URL.test(String(u));                          // the one URL rule, never loosened here
const SERVER_EXE = /^llama-server(\.exe)?$/i;

// ---- the installed version ----
// one program, fixed words, no shell: { code, error, stdout, stderr } (a non-zero exit is an answer, not a throw)
function runProgram(file, args, { timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    try {
      execFile(file, args, { timeout, windowsHide: true, shell: false, maxBuffer: 1 << 20 }, (err, stdout, stderr) => resolve({
        code: err ? (typeof err.code === "number" ? err.code : -1) : 0,
        error: err ? (err.killed ? "it did not answer within 5 s" : typeof err.code === "number" ? `exit code ${err.code}` : String(err.code || err.message)) : "",
        stdout: String(stdout || ""), stderr: String(stderr || "") }));
    } catch (e) { resolve({ code: -1, error: e.message, stdout: "", stderr: "" }); }
  });
}
// llama.cpp prints "version: 6123 (abc1234f)" (to stderr); other builds may say "b6123" or "v1.1.1"
function parseVersion(text) {
  const s = String(text || "");
  const m = s.match(/version:\s*b?(\d{1,7})\s*\(([0-9a-f]{6,40})\)/i);
  if (m) return { version: m[1], build: `b${m[1]}`, commit: m[2].toLowerCase() };
  const b = s.match(/\b(b\d{3,7})\b/), v = s.match(/\bv?(\d+\.\d+(?:\.\d+)?)\b/);
  return { version: v ? v[1] : b ? b[1].slice(1) : "", build: b ? b[1] : "", commit: "" };
}
async function detectInstalledVersion(serverPath, { run = runProgram, exists = existsSync } = {}) {
  const p = String(serverPath || "").trim(), none = { ok: false, raw: "", version: "", build: "", commit: "" };
  if (!p) return { ...none, error: "no llama-server program is set" };
  let there = false; try { there = exists(p); } catch {}
  if (!there) return { ...none, error: "the llama-server program was not found" };
  const r = await run(p, ["--version"], { timeout: 5000 });
  const raw = `${r.stdout || ""}\n${r.stderr || ""}`.replace(/\r/g, "").trim().slice(0, 2000), v = parseVersion(raw);
  const ok = r.code === 0 && !!(v.build || v.version);
  return { ok, raw, ...v, ...(ok ? {} : { error: r.code !== 0 ? r.error || `exit code ${r.code}` : "no version in its answer" }) };
}
const buildNum = (s) => { const m = String(s || "").trim().match(/^b?(\d{1,7})$/i); return m ? Number(m[1]) : NaN; };
const isUpToDate = (installed, tag) => { const a = buildNum(installed && installed.build), b = buildNum(tag); return Number.isFinite(a) && Number.isFinite(b) && a >= b; };

// ---- which folder, and is it safe to replace ----
// the folder holding the configured llama-server, or <app>\bin\llama-cpp (where the wizard installs) when none is set
function engineTarget(serverPath, appDir = APP_DIR) {
  const p = String(serverPath || "").trim();
  return p ? path.dirname(p) : path.join(appDir, "bin", "llama-cpp");
}
const key = (s) => String(s || "").replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
const within = (child, parent) => { const c = key(child), p = key(parent); return !!p && (c === p || c.startsWith(p + "\\")); };
function checkTargetDir(dir, { appDir = APP_DIR, root = "", archiveDir = "", fence = null, env = process.env, home = os.homedir(), exists = existsSync, realpath = realpathSync.native } = {}) {
  const d = String(dir || "").trim();
  if (!d || d.length > 260 || /[\u0000-\u001f*?"<>|]/.test(d) || /^[\\/]{2}/.test(d) || !path.isAbsolute(d) || (process.platform === "win32" && !/^[A-Za-z]:[\\/]/.test(d)))
    no("The engine folder must be a full local path: set the full path of the llama-server program in Settings → Advanced first.");
  if (d.split(/[\\/]+/).some((x) => x === "." || x === "..")) no("The engine folder can't contain \".\" or \"..\".");
  const norm = path.resolve(d);
  const guard = (where, shown) => {
    if (path.parse(where).root.replace(/[\\/]+$/, "").toLowerCase() === key(where)) no(`Refused: a drive's root folder${shown} is never replaced.`);
    for (const [p, what] of [[appDir, "the app's own folder"], [root, "the workspace root"], [archiveDir, "the Archive"], [home, "your home folder"]])
      if (p && within(p, where)) no(`Refused: that folder${shown} is or holds ${what}.`);
    const sys = [root && path.join(root, "Program"), archiveDir, appDir && path.join(appDir, "Sessions"), env.SystemRoot || env.windir, env.ProgramFiles, env["ProgramFiles(x86)"], env.ProgramData].filter(Boolean);
    for (const p of sys) if (within(where, p)) no(`Refused: ${where}${shown} is inside ${p}, which the update never writes to.`);
    if (fence && where.split(/[\\/]+/).some((x) => fence.companions?.has(x.toLowerCase()) || fence.privateFolder?.has(x.toLowerCase()))) no(`Refused: that folder${shown} is a private one.`);
  };
  guard(norm, "");
  // the same rules for where it really leads (junctions, links): the nearest part that exists is resolved
  let probe = norm; const rest = [];
  while (!exists(probe)) { const up = path.dirname(probe); if (up === probe) return norm; rest.unshift(path.basename(probe)); probe = up; }
  let real; try { real = path.join(realpath(probe), ...rest); } catch { no("That engine folder could not be checked safely."); }
  if (key(real) !== key(norm)) guard(real, ` (it really leads to ${real})`);
  return norm;
}

// ---- GitHub's official release list ----
async function fetchPlan({ fetchImpl = fetch, api = RELEASES_API, hostOk = ghHostOk, platform = process.platform, arch = process.arch, nvidia = false } = {}) {
  let au; try { au = new URL(api); } catch { no("bad release list address"); }
  if (!hostOk(au) || au.hostname.toLowerCase() !== "api.github.com" || !/^\/repos\/ggml-org\/llama\.cpp\/releases\/?$/.test(au.pathname))
    no("Refused a release list that is not the official ggml-org/llama.cpp one on GitHub.");
  let r; try { r = await fetchImpl(au.href, { headers: { Accept: "application/vnd.github+json", "User-Agent": "Vitreum-update" }, signal: AbortSignal.timeout(20000) }); }
  catch (e) { no(`GitHub could not be reached (${e.message})`, 502); }
  if (!r.ok) no(`GitHub answered ${r.status}; try again in a minute`, 502);
  let list; try { list = await r.json(); } catch { no("GitHub's answer was not a release list", 502); }
  const plan = pickRelease(list, { platform, arch, nvidia, urlOk: officialUrl });
  if (!plan.assets.length || !/^b\d{3,7}$/.test(plan.tag)) no("No official llama.cpp build for this computer was found in the newest releases.", 502);
  if (!plan.assets.every((a) => officialUrl(a.url) && a.url.includes(`/releases/download/${plan.tag}/`))) no("Refused a download that is not an official llama.cpp release file.");
  return plan;
}
async function checkEngineUpdate({ serverPath = "", appDir = APP_DIR, root = "", archiveDir = "", fence = null, nvidia = false, gpus, fetchImpl = fetch, api = RELEASES_API,
  hostOk = ghHostOk, platform = process.platform, arch = process.arch, run = runProgram } = {}) {
  const gpuList = typeof gpus === "function" ? await gpus() : gpus;
  const nv = nvidia || (Array.isArray(gpuList) && gpuList.length > 0);
  const installed = await detectInstalledVersion(serverPath, { run });
  const plan = await fetchPlan({ fetchImpl, api, hostOk, platform, arch, nvidia: nv });
  const main = plan.assets[0], targetDir = engineTarget(serverPath, appDir);
  let targetError = ""; try { checkTargetDir(targetDir, { appDir, root, archiveDir, fence }); } catch (e) { targetError = e.message; }
  return { ok: true, installed, latestTag: plan.tag, build: plan.build, assetName: main.name, assetSize: plan.assets.reduce((s, a) => s + a.size, 0), assetUrl: main.url,
    assets: plan.assets.map((a) => ({ name: a.name, size: a.size })), upToDate: isUpToDate(installed, plan.tag), targetDir, serverPath: String(serverPath || ""), ...(targetError ? { targetError } : {}) };
}

// ---- the update ----
const untarTo = (file, dir) => new Promise((res, rej) => execFile("tar", ["-xf", file, "-C", dir], { windowsHide: true, shell: false, timeout: 300000 }, (e, so, se) => (e ? rej(new Error(`unpacking failed: ${String(se || e.message).trim().slice(0, 200)}`)) : res())));
// the release files, through the wizard's own downloader (every redirect hop checked against GitHub's hosts, never over a
// file that is there, size and GitHub's sha256 checked)
async function downloadAssets(plan, dir, { fetchImpl, hostOk }) {
  const jobs = makeJobs({ fetchImpl, hostOk }), files = [];
  await jobs.start("custom", { kind: "engine-update", id: "llama.cpp", label: "llama.cpp" }, async (j, t) => {
    for (const a of plan.assets) {
      if (!officialUrl(a.url)) no("Refused a download that is not an official llama.cpp release file.");
      const name = decodeURIComponent(new URL(a.url).pathname.split("/").pop()), file = path.join(dir, name);
      j.status = `downloading ${name}`;
      const { r } = await t.open(a.url, hostOk, "GitHub");
      const got = await t.streamTo(r, file, j);
      if (a.size && got.bytes !== a.size) no(`the download of ${name} stopped early`, 502);
      if (a.sha && got.sha !== a.sha) no(`${name}'s checksum does not match GitHub's`, 502);
      files.push(file);
    }
  });
  const v = jobs.view();
  if (v.state !== "done") no(`The download failed: ${v.error || v.state}`, 502);
  return files;
}
// a folder moved in one step; another drive: copied, then the original removed; a file still locked: a few more tries
async function moveDir(from, to, { tries = 6, waitMs = 500 } = {}) {
  for (let i = 0; ; i++) {
    try { renameSync(from, to); return; }
    catch (e) {
      if (e.code === "EXDEV") { cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); rmSync(from, { recursive: true, force: true }); return; }
      if (["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"].includes(e.code) && i < tries - 1) { await sleep(waitMs); continue; }
      if (["EBUSY", "EPERM", "EACCES"].includes(e.code)) no(`The engine files are still in use (${e.code}): is another llama-server running from this folder? Stop it and try again.`, 409);
      throw e;
    }
  }
}
const pad = (n) => String(n).padStart(2, "0");
function archiveStamp(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-llama-update-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; }
const samePath = (a, b) => (process.platform === "win32" ? key(a) === key(b) : String(a || "").replace(/\/+$/, "") === String(b || "").replace(/\/+$/, ""));

let updating = false;
async function applyEngineUpdate({ serverPath = "", targetDir = "", appDir = APP_DIR, root = "", archiveDir = "", fence = null,
  isTaskActive = () => false, isBrainRunning = async () => false, stopBrain = async () => ({}), saveServerPath = null,
  nvidia = false, gpus, platform = process.platform, arch = process.arch, fetchImpl = fetch, api = RELEASES_API, hostOk = ghHostOk,
  extract = untarTo, run = runProgram, settleMs = 2500, retryMs = 500, now = () => new Date() } = {}) {
  if (await isTaskActive()) no("A Coder task or benchmark is running; wait for it to finish (or stop it) before updating llama.cpp.", 409);
  if (updating) no("llama.cpp is already being updated.", 409);
  updating = true;
  try {
    if (!archiveDir || !path.isAbsolute(archiveDir)) no("No Archive folder is set, so the old engine could not be kept; nothing was changed.", 500);
    const target = checkTargetDir(targetDir || engineTarget(serverPath, appDir), { appDir, root, archiveDir, fence });
    const had = existsSync(target);
    if (had) {
      if (!statSync(target).isDirectory()) no("The engine folder is not a folder.");
      const names = readdirSync(target);
      if (!names.some((n) => SERVER_EXE.test(n))) no(`${target} has no llama-server in it, so it is not replaced. Point Settings at the llama-server program first.`, 409);
      if (names.some((n) => /\.gguf$/i.test(n))) no(`${target} also holds model files (.gguf); move them out first, so the update does not archive them with the engine.`, 409);
    }
    const gpuList = typeof gpus === "function" ? await gpus() : gpus;
    const plan = await fetchPlan({ fetchImpl, api, hostOk, platform, arch, nvidia: nvidia || (Array.isArray(gpuList) && gpuList.length > 0) });
    const previous = had && serverPath ? await detectInstalledVersion(serverPath, { run }) : null;
    // staging beside the engine folder (the same drive, so the swap is one rename); removed at the end whatever happens
    const parent = path.dirname(target); mkdirSync(parent, { recursive: true });
    const stage = path.join(parent, `.llama-cpp-update-${Date.now()}`), dl = path.join(stage, "download"), unpacked = path.join(stage, "unpacked");
    mkdirSync(dl, { recursive: true }); mkdirSync(unpacked, { recursive: true });
    let stoppedBrain = false, archivedTo = "";
    try {
      const files = await downloadAssets(plan, dl, { fetchImpl, hostOk });          // the brain keeps running meanwhile
      for (const f of files) await extract(f, unpacked);
      const exe = findServerIn(unpacked);
      if (!exe) no("The download did not contain llama-server; nothing was changed.", 502);
      if (platform !== "win32") try { chmodSync(exe, 0o755); } catch {}
      const src = path.dirname(exe), exeName = path.basename(exe), benchName = platform === "win32" ? "llama-bench.exe" : "llama-bench";
      // only now: the Workshop's own brain, if it runs (the injected stopBrain stops its port, nothing else)
      if (await isBrainRunning()) { await stopBrain(); stoppedBrain = true; await sleep(settleMs); }
      // the old engine goes to the Archive first, then the new one takes its place
      if (had) {
        let a = path.join(archiveDir, archiveStamp(now())), n = 2;
        while (existsSync(a)) a = path.join(archiveDir, `${archiveStamp(now())}-${n++}`);
        mkdirSync(a, { recursive: true });
        try { await moveDir(target, path.join(a, path.basename(target)), { waitMs: retryMs }); }
        catch (e) { try { rmdirSync(a); } catch {} throw e; }                     // the old engine stayed where it was
        archivedTo = path.join(a, path.basename(target));
      }
      const putBack = async (why) => {
        try {
          if (existsSync(target)) renameSync(target, path.join(stage, "failed"));
          if (archivedTo) { await moveDir(archivedTo, target, { waitMs: retryMs }); try { rmdirSync(path.dirname(archivedTo)); } catch {} }   // the empty stamp folder
        } catch (e) { no(`${why}, and the previous engine could not be put back (${e.message}); it is in ${archivedTo}: copy it back by hand.`, 500, { rolledBack: false, archivedTo }); }
        no(`${why}; ${archivedTo ? "the previous engine was put back" : "nothing was installed"}.`, 502, { rolledBack: !!archivedTo, archivedTo });
      };
      try { await moveDir(src, target, { waitMs: retryMs }); } catch (e) { await putBack(`The new engine could not be put in place (${e.message})`); }
      const newServer = path.join(target, exeName), hasBench = existsSync(path.join(target, benchName));
      // the new llama-server must answer --version cleanly, else the old engine comes back
      const v = await detectInstalledVersion(newServer, { run });
      if (!v.ok) await putBack(`The new llama-server did not run cleanly (${v.error || "no version"})`);
      let benchOk = null;
      if (hasBench) { const b = await run(path.join(target, benchName), ["--help"], { timeout: 5000 }); benchOk = b.code === 0; }
      // the settings change only when the program's path did
      let configUpdated = false;
      if (!samePath(newServer, serverPath)) { if (saveServerPath) { await saveServerPath(newServer); configUpdated = true; } }   // only when it was saved
      return { ok: true, stoppedBrain, archivedTo, serverPath: newServer, hasBench, benchOk, installedVersion: v.build || v.version, previousVersion: previous ? previous.build || previous.version : "",
        latestTag: plan.tag, build: plan.build, configUpdated };
    } finally {
      try { rmSync(stage, { recursive: true, force: true }); } catch {}
    }
  } finally { updating = false; }
}

export { EngineUpdateError, applyEngineUpdate, buildNum, checkEngineUpdate, checkTargetDir, detectInstalledVersion, engineTarget, isUpToDate, parseVersion, runProgram };
