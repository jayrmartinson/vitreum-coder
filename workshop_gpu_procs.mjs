// workshop_gpu_procs.mjs — GPU Process Inspector and Single-PID Stop (Vitreum v1.2, Dec 11, 2026)
// Part of the Workshop Lead; the program starts from workshop_lead.mjs.
//
//  - GET /api/gpu/procs: each card (nvidia-smi --query-gpu) and what runs on it (nvidia-smi --query-compute-apps), plus
//    every llama-server on the computer (on Windows from Get-CimInstance Win32_Process, which also gives each process's
//    command line). A computer with no nvidia-smi (other GPU makers, a Mac, CPU only) gets { ok: true, gpus: [], procs: [] }.
//    Each process is answered as { pid, name, vramMiB, port, role, stoppable }; command lines never leave the server
//    (they can hold API keys).
//  - POST /api/gpu/stop-pid { pid }: stops ONE process by its exact PID, and only the Workshop's own Coder. The PID is
//    checked (a positive whole number), the process is looked up again live, classified again, and anything that is not
//    stoppable is refused with 403. Stopping is process.kill(pid), then taskkill /PID <pid> /F if that fails; never by
//    image name, never the process tree.
//
// Who is stoppable (classifyGpuProcess, pure): a process named llama-server.exe (llama-server off Windows) whose command
// line gives exactly one --port, equal to the Workshop Coder's port (the llama.cpp brain's port in Settings), or whose PID
// the Lead says it spawned itself. Every other llama-server (another port like 28500, no --port, two different --port
// values) is "External LLM (protected)"; everything else is "System / App". No PID at or below 4, and never the Lead itself.
import { execFile } from "node:child_process";
import { label } from "./workshop_backends.mjs";
import { live } from "./workshop_config.mjs";

const IS_WIN = process.platform === "win32";
const ROLE_CODER = "Workshop Coder", ROLE_EXTERNAL = "External LLM (protected)", ROLE_SYSTEM = "System / App";
const GPU_QUERY = ["--query-gpu=index,name,memory.used,memory.free,memory.total,temperature.gpu,utilization.gpu", "--format=csv,noheader,nounits"];
const APPS_QUERY = ["--query-compute-apps=pid,process_name,used_memory", "--format=csv,noheader"];
const WATCHED = ["llama-server.exe", "node.exe", "python.exe"];   // their command lines are read (port, role)
const MAX_PID = 0x7fffffff;

// ---- pure helpers -------------------------------------------------------------------------------------------------
const num = (x) => { const s = String(x ?? "").trim().replace(/\s*MiB$/i, ""); return /^-?\d+(\.\d+)?$/.test(s) ? +s : null; };
const isPid = (n) => Number.isInteger(n) && n > 4 && n <= MAX_PID;
const baseName = (p) => String(p ?? "").trim().replace(/^["']+|["']+$/g, "").split(/[\\/]/).pop();
const isLlamaServer = (name) => /^llama-server(\.exe)?$/i.test(baseName(name));

// nvidia-smi CSV, either query: kind "gpu" → [{ index, name, usedMiB, freeMiB, totalMiB, tempC, utilPct }],
// kind "apps" → [{ pid, processName, vramMiB }]. "[N/A]" and the like become null; a name with commas in it is kept whole.
function parseNvidiaSmiCsv(text, kind = "gpu") {
  const rows = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^(no running|index,|pid,)/i.test(l));
  const out = [];
  for (const line of rows) {
    const f = line.split(",").map((x) => x.trim());
    if (kind === "apps") {
      if (f.length < 3) continue;
      const pid = num(f[0]);
      if (!Number.isInteger(pid) || pid <= 0) continue;
      out.push({ pid, processName: f.slice(1, -1).join(","), vramMiB: num(f[f.length - 1]) });
    } else {
      if (f.length < 7) continue;
      const idx = num(f[0]);
      if (!Number.isInteger(idx)) continue;
      const t = f.slice(-5).map(num);
      out.push({ index: idx, name: f.slice(1, -5).join(","), usedMiB: t[0], freeMiB: t[1], totalMiB: t[2], tempC: t[3], utilPct: t[4] });
    }
  }
  return out;
}

// split a Windows command line into arguments, keeping "quoted parts" together (enough for --port; not a full parser)
function splitCommandLine(cmd) {
  const out = []; let cur = "", q = false, any = false;
  for (const ch of String(cmd ?? "")) {
    if (ch === '"') { q = !q; any = true; continue; }
    if (!q && /\s/.test(ch)) { if (any) { out.push(cur); cur = ""; any = false; } continue; }
    cur += ch; any = true;
  }
  if (any) out.push(cur);
  return out;
}
// the --port a command line gives: one value, or null (none, a bad one, or two different ones)
function portFromCommandLine(cmd) {
  const a = splitCommandLine(cmd), seen = new Set();
  for (let i = 0; i < a.length; i++) {
    let v = null;
    if (a[i] === "--port") v = a[i + 1];
    else if (a[i].startsWith("--port=")) v = a[i].slice(7);
    else continue;
    if (!/^\d{1,5}$/.test(String(v ?? "")) || +v < 1 || +v > 65535) return null;
    seen.add(+v);
  }
  return seen.size === 1 ? [...seen][0] : null;
}

// meta: { pid, name, commandLine?, vramMiB? }; opts: { coderPort, ownPids } → { pid, name, vramMiB, port, role, stoppable }
function classifyGpuProcess(meta, opts = {}) {
  const pid = Number(meta?.pid), name = baseName(meta?.name);
  const vramMiB = meta?.vramMiB == null ? null : num(meta.vramMiB);
  const port = portFromCommandLine(meta?.commandLine);
  const coderPort = Number.isInteger(+opts.coderPort) && +opts.coderPort > 0 ? +opts.coderPort : null;
  const own = new Set((opts.ownPids || []).map(Number).filter(isPid));
  let role = ROLE_SYSTEM, stoppable = false;
  if (isLlamaServer(name)) {
    const mine = isPid(pid) && pid !== process.pid && ((coderPort !== null && port === coderPort) || own.has(pid));
    role = mine ? ROLE_CODER : ROLE_EXTERNAL;
    stoppable = mine;
  }
  return { pid: Number.isFinite(pid) ? pid : null, name, vramMiB, port, role, stoppable };
}

// ---- reading the computer (each runner can be swapped by the self-test) -------------------------------------------
const run = (file, args, timeout = 8000) => new Promise((resolve) =>
  execFile(file, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, so) => resolve(err ? null : String(so))));
const ps = (script) => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 10000);
const asList = (j) => (Array.isArray(j) ? j : j && typeof j === "object" ? [j] : []);
const cimRows = (text) => {
  let j; try { j = JSON.parse(String(text || "").trim() || "[]"); } catch { return []; }
  return asList(j).map((r) => ({ pid: Number(r.ProcessId), name: String(r.Name || ""), commandLine: String(r.CommandLine || "") })).filter((r) => isPid(r.pid));
};
const SELECT = "Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress";

// processes by PID (only whole numbers ever reach the command) plus every watched name → Map(pid → { pid, name, commandLine })
async function readProcesses(pids, runner = { ps, run }) {
  const ids = [...new Set(pids.filter(isPid))].slice(0, 256);
  const map = new Map();
  if (IS_WIN) {
    const names = WATCHED.map((n) => `Name='${n}'`).join(" OR ");
    const filter = ids.length ? `${names} OR ${ids.map((p) => `ProcessId=${p}`).join(" OR ")}` : names;
    for (const r of cimRows(await runner.ps(`Get-CimInstance Win32_Process -Filter "${filter}" | ${SELECT}`))) map.set(r.pid, r);
    return map;
  }
  const out = await runner.run("ps", ["-ww", "-eo", "pid=,comm=,args="], 5000);
  for (const line of String(out || "").split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+(\S+)\s+(.*)$/);
    if (!m) continue;
    const pid = +m[1], name = baseName(m[2]);
    if (ids.includes(pid) || isLlamaServer(name)) map.set(pid, { pid, name, commandLine: m[3] });
  }
  return map;
}
// one process, looked up live by its exact PID → { pid, name, commandLine } or null
async function lookupProcess(pid, runner = { ps, run }) {
  if (!isPid(pid)) return null;
  if (IS_WIN) return cimRows(await runner.ps(`Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | ${SELECT}`)).find((r) => r.pid === pid) || null;
  const out = await runner.run("ps", ["-ww", "-o", "pid=,comm=,args=", "-p", String(pid)], 5000);
  const m = String(out || "").trim().match(/^(\d+)\s+(\S+)\s+(.*)$/);
  return m && +m[1] === pid ? { pid, name: baseName(m[2]), commandLine: m[3] } : null;
}

// the Workshop Coder's port: the llama.cpp brain's port in Settings (no port when the brain is not llama.cpp)
function liveCoderPort() {
  try { const b = live().backend; return b?.type === "llamacpp" ? label(b).port || null : null; } catch { return null; }
}
const optsFrom = (ctx) => ({
  coderPort: typeof ctx.coderPort === "function" ? ctx.coderPort() : ctx.coderPort !== undefined ? ctx.coderPort : liveCoderPort(),
  ownPids: typeof ctx.ownPids === "function" ? ctx.ownPids() : ctx.ownPids || [],
});

// the whole picture: cards, and each GPU process (and each llama-server) classified
async function gpuProcs(ctx = {}) {
  const runner = { ps: ctx.ps || ps, run: ctx.run || run };
  const gpuText = await runner.run("nvidia-smi", GPU_QUERY, 5000);
  if (gpuText === null) return { ok: true, gpus: [], procs: [], note: "nvidia-smi is not available on this computer." };
  const gpus = parseNvidiaSmiCsv(gpuText, "gpu");
  const apps = parseNvidiaSmiCsv(await runner.run("nvidia-smi", APPS_QUERY, 5000), "apps");
  const info = await readProcesses(apps.map((a) => a.pid), runner);
  const opts = optsFrom(ctx), byPid = new Map();
  for (const a of apps) {
    const p = info.get(a.pid);
    const prev = byPid.get(a.pid);                                             // one process on two cards: its VRAM adds up
    const vram = prev ? (prev.vramMiB ?? 0) + (a.vramMiB ?? 0) : a.vramMiB;
    byPid.set(a.pid, { pid: a.pid, name: p?.name || a.processName, commandLine: p?.commandLine || "", vramMiB: vram });
  }
  for (const p of info.values()) if (isLlamaServer(p.name) && !byPid.has(p.pid)) byPid.set(p.pid, { ...p, vramMiB: null });
  const procs = [...byPid.values()].map((m) => classifyGpuProcess(m, opts))
    .sort((x, y) => (y.stoppable - x.stoppable) || ((y.vramMiB ?? -1) - (x.vramMiB ?? -1)) || (x.pid - y.pid));
  return { ok: true, gpus, procs, coderPort: opts.coderPort ?? null };
}

// stop exactly one PID: process.kill first, then taskkill /PID <pid> /F (never by image name, never /T)
async function killPid(pid, runner = { run }) {
  try { process.kill(pid); return "process.kill"; } catch (e) {
    if (!IS_WIN) throw e;
    const out = await runner.run("taskkill", ["/PID", String(pid), "/F"], 8000);
    if (out === null) throw new Error(`Could not stop PID ${pid}.`);
    return "taskkill";
  }
}

function readJson(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(new Error("too big")); req.destroy(); } else parts.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8") || "null")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}
// a positive whole number (a number, or a string of digits) → the PID, else null
function cleanPid(x) {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\d{1,10}$/.test(x.trim()) ? Number(x.trim()) : NaN;
  return Number.isInteger(n) && n > 0 && n <= MAX_PID ? n : null;
}

// the stop, with every step swappable for the self-test: ctx.lookup(pid), ctx.kill(pid), ctx.busy(), ctx.onStopped(pid)
async function stopPid(rawPid, ctx = {}) {
  const pid = cleanPid(rawPid);
  if (pid === null) return { status: 400, body: { ok: false, error: "pid must be a positive whole number." } };
  if (pid <= 4 || pid === process.pid) return { status: 403, body: { ok: false, error: "That process is protected.", pid } };
  if (typeof ctx.busy === "function" && ctx.busy()) return { status: 409, body: { ok: false, error: "A task, benchmark, brain switch or update is running; wait for it to finish (or stop it) first." } };
  const meta = await (ctx.lookup || ((p) => lookupProcess(p, { ps: ctx.ps || ps, run: ctx.run || run })))(pid);
  if (!meta) return { status: 404, body: { ok: false, error: `No process with PID ${pid} is running.`, pid } };
  const c = classifyGpuProcess({ ...meta, pid }, optsFrom(ctx));
  if (c.stoppable !== true) return { status: 403, body: { ok: false, error: `PID ${pid} (${c.name || "unknown"}) is ${c.role}; the Workshop only stops its own Coder.`, pid, role: c.role } };
  let method;
  try { method = await (ctx.kill || ((p) => killPid(p, { run: ctx.run || run })))(pid); }
  catch (e) { return { status: 500, body: { ok: false, error: e.message, pid, role: c.role } }; }
  try { ctx.onStopped?.(pid); } catch {}
  return { status: 200, body: { ok: true, pid, name: c.name, role: c.role, method: typeof method === "string" ? method : "process.kill" } };
}

// the two routes → true when handled. Call it only after the Lead's Origin and token checks.
async function tryHandleGpuProcs(req, res, u, ctx = {}) {
  const p = u?.pathname;
  if (p !== "/api/gpu/procs" && p !== "/api/gpu/stop-pid") return false;
  const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); return true; };
  if (p === "/api/gpu/procs") {
    if (req.method !== "GET") return json(405, { ok: false, error: "GET only" });
    try { return json(200, await gpuProcs(ctx)); } catch { return json(200, { ok: true, gpus: [], procs: [] }); }
  }
  if (req.method !== "POST") return json(405, { ok: false, error: "POST only" });
  let b;
  try { b = await readJson(req); } catch { return json(400, { ok: false, error: "bad request" }); }
  if (!b || typeof b !== "object" || Array.isArray(b)) return json(400, { ok: false, error: "bad request" });
  const r = await stopPid(b.pid, ctx);
  return json(r.status, r.body);
}

export { GPU_QUERY, APPS_QUERY, ROLE_CODER, ROLE_EXTERNAL, ROLE_SYSTEM, classifyGpuProcess, cleanPid, gpuProcs, killPid, lookupProcess, parseNvidiaSmiCsv, portFromCommandLine, readProcesses, splitCommandLine, stopPid, tryHandleGpuProcs };
