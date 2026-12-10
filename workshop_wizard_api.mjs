// workshop_wizard_api.mjs — the setup wizard's own routes (Day 3A, Nov 20, 2026). Part of the Workshop Lead.
// Like every /api/ route they answer only with the page token (workshop_server.mjs checks it first), and none of them is a
// Coder tool. One download or pull runs at a time.
//   GET  /api/wizard/catalog              the model list matched to this PC (workshop_catalog.mjs)
//   POST /api/wizard/download             { url, destDir, filename? } -> a catalog .gguf, streamed to <destDir>\<file>.part,
//                                         checked (size, and sha256 when Hugging Face gives it), then renamed to <file>;
//                                         a split quant (hf.parts, Step 3A) downloads every shard into <destDir>\<hf.folder>\
//                                         and answers with shard 1's path (a shard already there at its exact size is kept)
//   GET  /api/wizard/download/status      the running (or last) download or pull: bytes, total, %, MB/s, state
//   POST /api/wizard/download/cancel      stops it; the .part file is removed
//   POST /api/wizard/ollama-pull          { tag, baseUrl? } -> Ollama's own /api/pull for a catalog tag, on this PC only
//   POST /api/wizard/llama-server         { path? } -> is llama-server there? (the given path, or the usual places)
//   POST /api/wizard/backend-status       { type, baseUrl } -> installed? running? its models (Day 3B; workshop_wizard_engine.mjs)
//   POST /api/wizard/install-engine       llama.cpp's official build for this PC into <app>\bin\llama-cpp (status/cancel as above)
//   POST /api/wizard/start-service        { service: "ollama" | "lmstudio" } -> ollama serve / lms server start, nothing else
//   POST /api/wizard/install-service      { service: "ollama" | "lmstudio" } -> winget / brew with fixed words, as the one job
//                                         (status/cancel as above; Pass 4A)
//   POST /api/wizard/browse               { kind: "folder" | "gguf" | "file", initialDir? } -> the OS's own picker (Pass 4B;
//                                         workshop_wizard_browse.mjs): { supported, path, cancelled }
//   POST /api/wizard/model-file           { path } -> is it a .gguf file that is there? { ok, sizeGB } (Pass 4B)
// The rules that keep this safe: only an exact catalog URL or tag (anything else: 400); the file name is the catalog's,
// never the page's; redirects only to Hugging Face's own hosts, https only; the folder must be a full local path with no
// ".." and no private folder in it; nothing is overwritten; a half-done file never keeps the real name.
import { closeSync, createWriteStream, existsSync, mkdirSync, openSync, readSync, realpathSync, renameSync, statSync, statfsSync, unlinkSync } from "node:fs";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { byOllamaTag, byUrl, catalogFor, recommendCustom } from "./workshop_catalog.mjs";
import { modelParams } from "./workshop_gguf_params.mjs";
import { DEFAULT_URLS, FENCE, baseUrlFor, live } from "./workshop_config.mjs";
import { readCapped } from "./workshop_cards.mjs";
import { backendStatus, findServerIn, installEngine, installService, startService } from "./workshop_wizard_engine.mjs";
import { DL_DEFAULTS, parallelDownload } from "./workshop_wizard_dl.mjs";
import { BrowseError, browse, canBrowse } from "./workshop_wizard_browse.mjs";

const W = path.win32;
const RELEASES_URL = "https://github.com/ggml-org/llama.cpp/releases";
const HF_HOST = /^(?:huggingface\.co|[a-z0-9-]+\.huggingface\.co|(?:[a-z0-9-]+\.)*hf\.co)$/i;
const FILE_RE = /^[A-Za-z0-9][\w.+-]{0,150}\.gguf$/;

class WizardError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const no = (msg, status) => { throw new WizardError(msg, status); };

// ---- the download folder ----
// a full local path (C:\Models, /home/me/models), no "..", no network share, no private or companion folder in it
function checkDest(dest, fence = FENCE, isWin = process.platform === "win32", { exists = existsSync, realpath = realpathSync.native } = {}) {
  const d = String(dest ?? "").trim();
  if (!d || d.length > 240 || /[\u0000-\u001f*?"<>|]/.test(d)) no("Choose a download folder (a full path, like C:\\Models).");
  if (/^[\\/]{2}/.test(d)) no("The download folder must be on this PC, not a network share.");
  const winAbs = /^[A-Za-z]:[\\/]/.test(d), posixAbs = d.startsWith("/");
  if (!(isWin ? winAbs : winAbs || posixAbs)) no("Give the download folder as a full path, like C:\\Models.");
  const parts = d.split(/[\\/]+/).filter(Boolean);
  if (parts.some((p) => p === "." || p === "..")) no("The download folder can't contain \".\" or \"..\".");
  const P = winAbs ? W : path.posix, norm = P.normalize(d);
  // the same rules for the folder as typed and for where it really leads: the nearest part that exists is resolved
  // (junctions, symlinks, 8.3 names), as the fence does, so a link inside the chosen folder can't point the download
  // into the app's own folder, the backups or a private folder
  const key = (s) => s.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
  const appLow = key(fence.appLow), archive = key(`${fence.rootLow}\\${fence.archiveLow}`);
  const guard = (where, shown) => {
    if (where.split(/[\\/]+/).some((p) => fence.companions.has(p.toLowerCase()) || fence.privateFolder.has(p.toLowerCase()))) no(`That folder${shown} is a private one; choose another download folder.`);
    const n = key(where);
    if (n === appLow || n.startsWith(appLow + "\\") || n === archive || n.startsWith(archive + "\\")) no(`Keep models out of the app's own folder and the backups folder${shown}.`);
  };
  guard(norm, "");
  let probe = norm; const rest = [];
  while (!exists(probe)) { const up = P.dirname(probe); if (up === probe) return norm; rest.unshift(P.basename(probe)); probe = up; }
  let real;
  try { real = P.join(realpath(probe), ...rest); } catch { no("That download folder could not be checked safely; choose another."); }
  if (key(real) !== key(norm)) guard(real, ` (it really leads to ${real})`);
  return norm;
}
// the file name is always the catalog's; a name sent by the page must be exactly that one
function checkFile(entry, sent) {
  if (sent !== undefined && sent !== null && sent !== "" && sent !== entry.hf.file) no("That file name is not the catalog's.");
  if (!FILE_RE.test(entry.hf.file)) no("bad catalog file name", 500);
  return entry.hf.file;
}

// where a catalog model's file(s) go (Step 3A): one .gguf straight into the folder, or every shard of a split quant
// (hf.parts) into <folder>\<hf.folder>\. target is the file the preset points at (shard 1). Names come from the catalog
// only, and are checked again here.
const FOLDER_RE = /^[A-Za-z0-9][\w+-]*(\.[\w+-]+)*$/;
function downloadPlan(entry, dest) {
  const h = entry.hf, folder = h.folder || "";
  if (folder && (!FOLDER_RE.test(folder) || folder.length > 120)) no("bad catalog folder name", 500);
  const dir = folder ? path.join(dest, folder) : dest;
  const list = Array.isArray(h.parts) && h.parts.length ? h.parts : [{ file: h.file, url: h.url, bytes: h.bytes }];
  const parts = list.map((x) => { if (!FILE_RE.test(x.file)) no("bad catalog file name", 500); return { file: x.file, url: x.url, bytes: Number(x.bytes) || 0, path: path.join(dir, x.file) }; });
  if (parts[0].file !== h.file) no("the catalog's first shard is not its file", 500);
  return { dir, folder, target: parts[0].path, parts, bytes: parts.reduce((s, x) => s + x.bytes, 0) };
}

// ---- one job at a time: a download or an Ollama pull ----
function makeJobs({ fetchImpl = fetch, hostOk = (u) => u.protocol === "https:" && HF_HOST.test(u.hostname), maxHops = 6, threads = DL_DEFAULTS.threads, chunkBytes = DL_DEFAULTS.chunkBytes, minParallelBytes = DL_DEFAULTS.minParallelBytes } = {}) {
  let job = { state: "idle" };
  const view = () => { const { ac, _win, ...v } = job; return { ...v, pct: v.total ? Math.min(100, Math.floor((v.bytes || 0) * 1000 / v.total) / 10) : null }; };
  const busy = () => job.state === "running";
  function speed(j, n) {                                                        // MB/s, smoothed over about a second
    const now = Date.now(); j._win = j._win || { t: now, b: j.bytes - n };
    if (now - j._win.t >= 1000) { j.mbps = Math.round(((j.bytes - j._win.b) / MB / ((now - j._win.t) / 1000)) * 10) / 10; j._win = { t: now, b: j.bytes }; }
  }
  // follow Hugging Face's redirect (to its file servers) by hand, so every hop is checked
  async function open(url, signal, ok = hostOk, who = "Hugging Face") {
    let u = new URL(url), expect = { sha: "", size: 0 };
    for (let hop = 0; hop < maxHops; hop++) {
      if (!ok(u)) no(`refused a download address outside ${who} (${u.host})`);
      const r = await fetchImpl(u.href, { redirect: "manual", signal, headers: { "User-Agent": "Vitreum-setup" } });
      const etag = String(r.headers.get("x-linked-etag") || "").replace(/"/g, ""), size = Number(r.headers.get("x-linked-size")) || 0;
      if (/^[a-f0-9]{64}$/i.test(etag) && !expect.sha) expect.sha = etag.toLowerCase();
      if (size && !expect.size) expect.size = size;
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get("location"); try { await r.body?.cancel(); } catch {}
        if (!loc) no("the download server sent a redirect without an address", 502);
        u = new URL(loc, u); continue;
      }
      if (!r.ok || !r.body) no(`the download server answered ${r.status}`, 502);
      return { r, expect, finalUrl: u.href };
    }
    no("too many redirects", 502);
  }
  // one response body -> <part> (never over an existing file), counting bytes into j; returns { bytes, sha }
  async function streamTo(r, part, j, outRef = {}) {
    const hash = createHash("sha256"), start = j.bytes;
    const out = outRef.out = createWriteStream(part, { flags: "wx" });           // "wx": never write over a file that is there
    const done = new Promise((res, rej) => { out.on("finish", res); out.on("error", rej); });
    let failed = null; done.catch((e) => { failed = e; });                       // a file that can't be opened fails the job, not the process
    const reader = r.body.getReader();
    for (;;) {
      const { value, done: end } = await reader.read();
      if (failed) { try { await reader.cancel(); } catch {} throw failed; }
      if (end) break;
      hash.update(value); j.bytes += value.length; speed(j, value.length);
      if (!out.write(value)) await new Promise((res) => { out.once("drain", res); out.once("error", res); });
    }
    out.end(); await done;
    return { bytes: j.bytes - start, sha: hash.digest("hex") };
  }
  // one catalog model: its one .gguf, or every shard of a split quant in turn (Step 3A). A shard already there at the catalog's
  // exact size is kept (so a cancelled download goes on where it stopped); each new one is checked, then renamed.
  async function download(entry, dest) {
    const plan = downloadPlan(entry, dest), n = plan.parts.length;
    const ac = new AbortController(), j = job = { state: "running", kind: "file", id: entry.id, label: entry.label, file: plan.target, bytes: 0, total: plan.bytes || entry.hf.bytes, mbps: 0, started: Date.now(), ac, part: 0, parts: n };
    const ref = {}; let part = "";
    try { mkdirSync(plan.dir, { recursive: true }); } catch {}                     // the quant's own folder (the route made it too)
    const fail = (e) => { try { ref.out?.destroy(); } catch {} try { if (part && existsSync(part)) unlinkSync(part); } catch {} j.state = ac.signal.aborted ? "cancelled" : "error"; j.error = ac.signal.aborted ? "" : e.message; };
    try {
      const shas = []; let verified = true;
      for (const [i, p] of plan.parts.entries()) {
        j.part = i + 1;
        if (n > 1 && existsSync(p.path)) {
          if (!p.bytes || statSync(p.path).size !== p.bytes) no(`${p.file} is already in the folder with another size; nothing was overwritten`, 409);
          j.bytes += p.bytes; verified = false; continue;
        }
        part = p.path + ".part"; ref.out = null;
        const { r, expect, finalUrl } = await open(p.url, ac.signal);
        const len = Number(r.headers.get("content-length")) || 0;
        if (n === 1) j.total = len || expect.size || j.total;
        let bytes, sha;
        const ranges = String(r.headers.get("accept-ranges") || "").toLowerCase().includes("bytes");
        if (ranges && len >= minParallelBytes) {
          try { await r.body?.cancel(); } catch {}
          ({ bytes, sha } = await parallelDownload({ url: finalUrl, total: len, part, signal: ac.signal, fetchImpl, hostOk, maxHops, threads, chunkBytes, onBytes: (nb) => { j.bytes = Math.max(0, j.bytes + nb); if (nb > 0) speed(j, nb); } }));
        } else {
          ({ bytes, sha } = await streamTo(r, part, j, ref));
        }
        const want = len || expect.size;
        if (want && bytes !== want) no(`the download stopped early (${bytes} of ${want} bytes)`, 502);
        if (n > 1 && p.bytes && bytes !== p.bytes) no(`${p.file} is not the catalog's size (${bytes} of ${p.bytes} bytes); it was removed`, 502);
        if (expect.sha && sha !== expect.sha) no("the file's checksum does not match Hugging Face's; it was removed", 502);
        if (existsSync(p.path)) no("a file with that name appeared while downloading; nothing was overwritten", 409);
        renameSync(part, p.path); part = "";
        shas.push(sha); verified = verified && !!expect.sha;
      }
      Object.assign(j, { state: "done", sha256: n === 1 ? shas[0] : shas.join(","), verified, mbps: 0 });
    } catch (e) { fail(e); }
  }
  // any other job (the engine install, workshop_wizard_engine.mjs): worker(j, { signal, open, streamTo, fetchImpl, hostOk })
  async function custom(fields, worker) {
    const ac = new AbortController(), j = job = { state: "running", bytes: 0, total: 0, mbps: 0, started: Date.now(), ...fields, ac };
    try { await worker(j, { signal: ac.signal, open: (u, ok, who) => open(u, ac.signal, ok, who), streamTo, fetchImpl, hostOk }); if (j.state === "running") Object.assign(j, { state: "done", mbps: 0 }); }
    catch (e) { j.state = ac.signal.aborted ? "cancelled" : "error"; j.error = ac.signal.aborted ? "" : e.message; }
  }
  // Ollama's own /api/pull: NDJSON lines { status, total, completed }
  async function pull(tag, origin) {
    const ac = new AbortController(), j = job = { state: "running", kind: "ollama", id: tag, label: tag, bytes: 0, total: 0, mbps: 0, status: "starting", started: Date.now(), ac };
    try {
      const r = await fetchImpl(`${origin}/api/pull`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: tag, stream: true }), signal: ac.signal });
      if (!r.ok || !r.body) no(`Ollama answered ${r.status}`, 502);
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line) continue;
          let o; try { o = JSON.parse(line); } catch { continue; }
          if (o.error) no(`Ollama: ${String(o.error).slice(0, 200)}`, 502);
          j.status = String(o.status || "").slice(0, 80);
          if (o.total) { const before = j.bytes; j.total = o.total; j.bytes = o.completed || 0; speed(j, Math.max(0, j.bytes - before)); }
          if (o.status === "success") j.state = "done";
        }
      }
      if (j.state !== "done") no("Ollama stopped before the model was complete", 502);
      j.mbps = 0;
    } catch (e) { j.state = ac.signal.aborted ? "cancelled" : "error"; j.error = ac.signal.aborted ? "" : e.message; }
  }
  return {
    view, busy,
    start(kind, ...a) { if (busy()) no("A download is already running; cancel it first.", 409); return kind === "file" ? download(...a) : kind === "custom" ? custom(...a) : pull(...a); },
    cancel() { if (busy()) job.ac.abort(); return view(); },
  };
}

// ---- llama-server: the given path, or the usual places ----
function findLlamaServer(given, { root = live().root, app = path.join(live().root, live().folders.app), env = process.env, isWin = process.platform === "win32", exists = existsSync, configured = live().backend.llamaServer, nested = findServerIn } = {}) {
  const exe = isWin ? "llama-server.exe" : "llama-server";
  if (given) {
    const g = String(given).trim();
    const ok = /^llama-server(\.exe)?$/i.test(path.basename(g.replace(/\\/g, "/"))) && exists(g);
    return { found: ok, path: ok ? g : "", checked: [g], releasesUrl: RELEASES_URL };
  }
  const j = isWin ? W.join : path.join;
  // the wizard's own install first (<app>\bin\llama-cpp\, where installEngine unpacks; Pass 4B: this was <app>\llama-cpp),
  // also when the release keeps it one folder down; then the setting, the House's Program\ folder and the older spots
  const own = j(app, "bin", "llama-cpp");
  const spots = [j(own, exe), exists(own) ? nested(own, 2) : "", configured, j(root, "Program", "llama-cpp", exe), j(app, "llama-cpp", exe), j(root, "llama-cpp", exe)];
  if (isWin && env.LOCALAPPDATA) spots.push(W.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", exe));   // winget install llama.cpp
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 60)) if (d) spots.push(j(d, exe));
  const checked = [...new Set(spots.filter(Boolean))];
  const hit = checked.find((p) => { try { return exists(p) && statSync(p).isFile(); } catch { return false; } });
  return { found: !!hit, path: hit || "", checked: checked.slice(0, 8), releasesUrl: RELEASES_URL };
}

// the download folder the wizard offers first (Pass 4B): <project>\Models, else <home>\Models, the first one the
// download rules accept (never inside the app's own folder or the backups)
function defaultModelsDir({ root = live().root, home = os.homedir(), fence = FENCE, isWin = process.platform === "win32" } = {}) {
  const P = isWin ? W : path.posix;
  for (const d of [root && P.join(root, "Models"), home && P.join(home, "Models")]) { if (!d) continue; try { return checkDest(d, fence, isWin); } catch {} }
  return "";
}
let winDrivesCache = null, winDrivesAt = 0;                                     // kept 30 s, so a drive plugged in later shows up
function probeWinDrives() {
  if (winDrivesCache && Date.now() - winDrivesAt < 30000) return Promise.resolve(winDrivesCache);
  const ps = "$pds=@{};Get-PhysicalDisk -ErrorAction SilentlyContinue|ForEach-Object{$pds[[string]$_.DeviceId]=$_.MediaType};Get-Disk -ErrorAction SilentlyContinue|ForEach-Object{$d=$_;$mt=$pds[[string]$d.Number];$isSsd=($mt -eq 'SSD' -or $d.BusType -eq 'NVMe');$isHdd=($mt -eq 'HDD');Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue|Where-Object{$_.DriveLetter}|ForEach-Object{$v=Get-Volume -DriveLetter $_.DriveLetter -ErrorAction SilentlyContinue;if($v){\"$($_.DriveLetter)|$(if($isSsd){'SSD'}elseif($isHdd){'HDD'}else{'UNK'})|$([math]::Floor($v.SizeRemaining/1GB))\"}}}";
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const list = stdout.trim().split(/\r?\n/).map((line) => {
        const [letter, kind, gb] = line.trim().split("|");
        return /^[A-Z]$/i.test(letter || "") ? { letter: letter.toUpperCase(), kind, freeGB: Number(gb) || 0 } : null;
      }).filter(Boolean);
      if (list.length) { winDrivesCache = list; winDrivesAt = Date.now(); }
      resolve(list);
    });
  });
}
async function preferredModelsDir() {
  const base = defaultModelsDir();
  if (process.platform !== "win32" || !base || !/^[A-Za-z]:/.test(base)) return base;
  const drives = await probeWinDrives();
  const cur = drives.find((d) => d.letter === base[0].toUpperCase());
  if (!cur || cur.kind !== "HDD") return base;
  const home = os.homedir(), homeDrive = /^[A-Za-z]:/.test(home) ? home[0].toUpperCase() : "";
  const ssds = drives.filter((d) => d.kind === "SSD" && d.freeGB >= 20).sort((a, b) => b.freeGB - a.freeGB);
  for (const s of ssds) {
    const cands = s.letter === homeDrive ? [W.join(home, "Models"), `${s.letter}:\\Models`] : [`${s.letter}:\\Models`];
    for (const c of cands) { try { return checkDest(c); } catch {} }
  }
  return base;
}
// a model file the wizard can use: a .gguf that is there (a quick look, nothing read)
const GGUF_SCALAR = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
function readGgufMeta(filePath) {
  let fd = -1;
  try {
    fd = openSync(filePath, "r");
    const buf = Buffer.allocUnsafe(131072), len = readSync(fd, buf, 0, buf.length, 0);
    if (len < 24 || buf.toString("ascii", 0, 4) !== "GGUF") return {};
    const ver = buf.readUInt32LE(4);
    if (ver < 2 || ver > 3) return {};
    const kvCount = Number(buf.readBigUInt64LE(16));
    let pos = 24;
    const need = (n) => pos + n <= len;
    const u64 = () => { const v = Number(buf.readBigUInt64LE(pos)); pos += 8; return v; };
    const readStr = () => {
      if (!need(8)) return null;
      const n = u64();
      if (n < 0 || n > 65536 || !need(n)) return null;
      const out = buf.toString("utf8", pos, pos + n); pos += n; return out;
    };
    const readVal = (t, keep) => {
      if (t === 8) {
        if (!need(8)) return undefined;
        const n = u64();
        if (n < 0 || !need(n)) return undefined;
        const out = keep && n <= 256 ? buf.toString("utf8", pos, pos + n) : "";
        pos += n; return out;
      }
      if (t === 9) {
        if (!need(12)) return undefined;
        const et = buf.readUInt32LE(pos); pos += 4;
        const cnt = u64();
        if (cnt < 0 || cnt > 10000000) return undefined;
        if (GGUF_SCALAR[et]) { const bytes = cnt * GGUF_SCALAR[et]; if (!need(bytes)) return undefined; pos += bytes; return null; }
        for (let i = 0; i < cnt; i++) if (readVal(et, false) === undefined) return undefined;
        return null;
      }
      const w = GGUF_SCALAR[t];
      if (!w || !need(w)) return undefined;
      let v = null;
      if (keep) {
        if (t === 4) v = buf.readUInt32LE(pos);
        else if (t === 5) v = buf.readInt32LE(pos);
        else if (t === 10) v = Number(buf.readBigUInt64LE(pos));
        else if (t === 11) v = Number(buf.readBigInt64LE(pos));
        else if (t === 2) v = buf.readUInt16LE(pos);
        else if (t === 0) v = buf.readUInt8(pos);
      }
      pos += w; return v;
    };
    const meta = {};
    for (let i = 0; i < kvCount && i < 512; i++) {
      const k = readStr();
      if (k === null || !need(4)) break;
      const vt = buf.readUInt32LE(pos); pos += 4;
      const want = k === "general.architecture" || k === "general.parameter_count" || k === "general.size_label" || /\.(context_length|block_count|embedding_length|attention\.head_count|attention\.head_count_kv|attention\.key_length|attention\.value_length|full_attention_interval)$/.test(k);
      const v = readVal(vt, want);
      if (v === undefined) break;
      if (want && v !== null) meta[k] = v;
    }
    const arch = typeof meta["general.architecture"] === "string" ? meta["general.architecture"] : "";
    // how big the model is (Dec 7, 2026; workshop_gguf_params.mjs), when the header says so before the first 128 KB run out
    const params = { paramCount: Number(meta["general.parameter_count"]) || 0, sizeLabel: typeof meta["general.size_label"] === "string" ? meta["general.size_label"] : "" };
    if (!arch) return params;
    const g = (k) => Number(meta[`${arch}.${k}`]) || 0;
    const maxCtx = g("context_length"), layers = g("block_count"), heads = g("attention.head_count"), embd = g("embedding_length");
    const kvHeads = g("attention.head_count_kv") || heads;
    const keyLen = g("attention.key_length") || (heads > 0 ? Math.round(embd / heads) : 0);
    const valLen = g("attention.value_length") || keyLen;
    const interval = g("full_attention_interval");
    const kvLayers = interval > 1 ? Math.ceil(layers / interval) : layers;
    const kvMB = kvLayers > 0 && kvHeads > 0 && keyLen > 0 ? Math.max(4, Math.round((kvLayers * kvHeads * (keyLen + valLen) * 1.0625) / 1024)) : 0;
    return { arch, maxCtx, kvMB, ...params };
  } catch { return {}; }
  finally { if (fd >= 0) try { closeSync(fd); } catch {} }
}
function modelFile(p, { exists = existsSync, stat = statSync } = {}) {
  const s = typeof p === "string" ? p.trim() : "";
  if (!s || s.length > 400 || !/\.gguf$/i.test(s) || !(path.win32.isAbsolute(s) || path.posix.isAbsolute(s))) return { ok: false, sizeGB: 0 };
  try {
    const st = exists(s) ? stat(s) : null;
    if (!st || !st.isFile() || st.size <= 0) return { ok: false, sizeGB: 0 };
    let totalBytes = st.size;
    const split = s.match(/^(.*-)(\d{5})(-of-(\d{5})\.gguf)$/i);
    if (split && stat === statSync) {
      const n = Number(split[4]);
      if (n > 1 && n <= 64) {
        let sum = 0, found = 0;
        for (let i = 1; i <= n; i++) {
          const part = `${split[1]}${String(i).padStart(5, "0")}${split[3]}`;
          try { const pst = stat(part); if (pst.isFile() && pst.size > 0) { sum += pst.size; found++; } } catch {}
        }
        if (found > 1) totalBytes = sum;
      }
    }
    const meta = stat === statSync ? readGgufMeta(s) : {}, sizeGB = Math.round(totalBytes / 107374182.4) / 10;
    const pr = modelParams({ paramCount: meta.paramCount, sizeLabel: meta.sizeLabel, fileName: s, sizeGB });       // { paramsB, paramsSource }
    return { ok: true, sizeGB, ...(meta.maxCtx ? { maxCtx: meta.maxCtx } : {}), ...(meta.kvMB ? { kvMB: meta.kvMB } : {}), ...(pr.paramsB ? pr : {}) };
  } catch { return { ok: false, sizeGB: 0 }; }
}

// ---- the routes ----
const JOBS = makeJobs();
function freeBytes(dir) { try { const s = statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } }
async function body(req) { try { return JSON.parse(await readCapped(req, 8192)); } catch { no("bad request"); } }
const loopback = (u) => ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);

async function wizardRoute(req, u, json, gpus, jobs = JOBS) {
  const p = u.pathname;
  if (!p.startsWith("/api/wizard/")) return false;
  try {
    if (p === "/api/wizard/catalog" && req.method === "GET") {
      const g = await gpus();
      json(200, { ...catalogFor({ gpus: g.map((x) => ({ idx: x.idx, totalMB: x.total, freeMB: x.free })), ramGB: os.totalmem() / 1073741824 }), defaultDest: await preferredModelsDir(), canBrowse: canBrowse() });
    } else if (p === "/api/wizard/download" && req.method === "POST") {
      const b = await body(req);
      const entry = byUrl(typeof b.url === "string" ? b.url : "");
      if (!entry) no("Only the models in the wizard's list can be downloaded here.");
      checkFile(entry, b.filename);
      const dest = checkDest(b.destDir);
      const plan = downloadPlan(entry, dest), target = plan.target;
      try { mkdirSync(plan.dir, { recursive: true }); } catch (e) { no(`Could not make the folder: ${e.code || e.message}`); }
      const have = plan.parts.filter((x) => existsSync(x.path));
      if (have.length === plan.parts.length) { json(409, { error: "That model is already in this folder.", path: target, exists: true }); return true; }
      for (const x of have) if (!x.bytes || statSync(x.path).size !== x.bytes) no(`${x.file} is already in the folder, but not at the catalog's size; move it away first.`, 409);
      if (plan.parts.some((x) => existsSync(x.path + ".part"))) no("A half-done download of this file is in the folder; delete the .part file first.", 409);
      const needBytes = plan.parts.filter((x) => !existsSync(x.path)).reduce((s, x) => s + (x.bytes || 0), 0) || entry.hf.bytes, free = freeBytes(plan.dir);
      if (free < needBytes * 1.02 + 1e9) no(`Not enough free space there: ${Math.round(free / 1e8) / 10} GB free, about ${Math.ceil(needBytes / 1e9 + 1)} GB needed.`);
      jobs.start("file", entry, dest);
      json(202, { ok: true, path: target, parts: plan.parts.length, folder: plan.folder, ...jobs.view() });
    } else if (p === "/api/wizard/download/status" && req.method === "GET") {
      json(200, jobs.view());
    } else if (p === "/api/wizard/download/cancel" && req.method === "POST") {
      json(200, jobs.cancel());
    } else if (p === "/api/wizard/ollama-pull" && req.method === "POST") {
      const b = await body(req);
      const entry = byOllamaTag(typeof b.tag === "string" ? b.tag : "");
      if (!entry) no("Only the models in the wizard's list can be pulled here.");
      const lb = live().backend, given = b.baseUrl ? String(b.baseUrl) : lb.type === "ollama" ? lb.baseUrl : DEFAULT_URLS.ollama;
      let url; try { url = new URL(baseUrlFor("ollama", given)); } catch (e) { no(e.message); }
      if (!loopback(url)) no("Models are pulled only into an Ollama on this PC.");
      jobs.start("ollama", entry.ollama, url.origin);
      json(202, { ok: true, ...jobs.view() });
    } else if (p === "/api/wizard/llama-server" && req.method === "POST") {
      const b = await body(req);
      json(200, findLlamaServer(typeof b.path === "string" ? b.path.slice(0, 260) : ""));
    } else if (p === "/api/wizard/backend-status" && req.method === "POST") {
      const b = await body(req);
      if (!["llamacpp", "ollama", "lmstudio", "openai-compat"].includes(b.type)) no("unknown backend");
      json(200, await backendStatus(b.type, typeof b.baseUrl === "string" ? b.baseUrl.slice(0, 200) : ""));
    } else if (p === "/api/wizard/install-engine" && req.method === "POST") {
      const g = await gpus();
      installEngine(jobs, { nvidia: g.length > 0 });
      json(202, { ok: true, ...jobs.view() });
    } else if (p === "/api/wizard/start-service" && req.method === "POST") {
      const b = await body(req);
      json(200, startService(typeof b.service === "string" ? b.service : ""));
    } else if (p === "/api/wizard/browse" && req.method === "POST") {
      const b = await body(req);
      json(200, await browse(b.kind, b.initialDir));
    } else if (p === "/api/wizard/model-file" && req.method === "POST") {
      const b = await body(req);
      const info = modelFile(b.path);
      if (info.ok) {
        const g = typeof gpus === "function" ? await gpus() : [];
        const hw = { gpus: g.map((x) => ({ idx: x.idx, totalMB: x.total, freeMB: x.free })), ramGB: os.totalmem() / 1073741824 };
        const fit = recommendCustom({ sizeGB: info.sizeGB, maxCtx: info.maxCtx, kvMB: info.kvMB, paramsB: info.paramsB }, hw);
        info.rec = fit.rec; info.fit = fit.fit; info.summary = fit.summary;
      }
      json(200, info);
    } else if (p === "/api/wizard/install-service" && req.method === "POST") {
      const b = await body(req);
      installService(jobs, typeof b.service === "string" ? b.service : "");
      json(202, { ok: true, ...jobs.view() });
    } else json(404, { error: "not found" });
  } catch (e) { json(e instanceof WizardError || e instanceof BrowseError ? e.status : 500, { error: e.message }); }
  return true;
}

const MB = 1048576;
export { defaultModelsDir, downloadPlan, modelFile, HF_HOST, JOBS, RELEASES_URL, WizardError, checkDest, checkFile, findLlamaServer, makeJobs, wizardRoute };
