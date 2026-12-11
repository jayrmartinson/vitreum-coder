// workshop_selftest_gpu_procs.mjs — self-tests for the GPU Process Inspector and Single-PID Stop (workshop_gpu_procs.mjs,
// Vitreum v1.2, Dec 11, 2026). Made-up nvidia-smi output, made-up process lists and a made-up kill: no real process is
// looked up or stopped here.
import http from "node:http";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ROLE_CODER, ROLE_EXTERNAL, ROLE_SYSTEM, classifyGpuProcess, cleanPid, gpuProcs, parseNvidiaSmiCsv, portFromCommandLine, readProcesses, stopPid, tryHandleGpuProcs } from "./workshop_gpu_procs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CODER = 28505, OTHER = 28500;
const LLAMA = "C:\\Made\\Up\\llama-server.exe";
const cmd = (port) => `"${LLAMA}" -m "D:\\Models\\made-up.gguf" --host 127.0.0.1 ${port === null ? "" : `--port ${port}`} -ngl 99`;
// made-up processes: 1111 Workshop Coder, 2222 external llama-server, 3333 explorer, 4444 brave, 5555 node on the GPU
const PROCS = {
  1111: { pid: 1111, name: "llama-server.exe", commandLine: cmd(CODER) },
  2222: { pid: 2222, name: "llama-server.exe", commandLine: cmd(OTHER) },
  3333: { pid: 3333, name: "explorer.exe", commandLine: `C:\\Windows\\explorer.exe --port ${CODER}` },
  4444: { pid: 4444, name: "brave.exe", commandLine: `"C:\\Made\\Up\\brave.exe" --port=${CODER}` },
  5555: { pid: 5555, name: "node.exe", commandLine: `node made-up.mjs --port ${CODER}` },
};
const SMI_GPU = "0, NVIDIA GeForce RTX 3090 Ti, 4829, 19481, 24564, 48, 26\r\n1, NVIDIA GeForce RTX 3090 Ti, 23578, 732, 24564, [N/A], [N/A]\r\n";
const SMI_APPS = `1111, ${LLAMA}, 18000 MiB\n2222, ${LLAMA}, 20000 MiB\n3333, C:\\Windows\\explorer.exe, [N/A]\n4444, C:\\Made\\Up\\brave.exe, 310 MiB\n5555, C:\\Made\\Up\\node.exe, [N/A]\n`;

async function gpuProcsTests(check) {
  // ---- nvidia-smi CSV ----
  const g = parseNvidiaSmiCsv(SMI_GPU, "gpu");
  check("gpu procs: parseNvidiaSmiCsv reads --query-gpu rows (index, name, used, free, total, temperature, load); [N/A] becomes null",
    g.length === 2 && g[0].index === 0 && g[0].name === "NVIDIA GeForce RTX 3090 Ti" && g[0].usedMiB === 4829 && g[0].freeMiB === 19481 && g[0].totalMiB === 24564 && g[0].tempC === 48 && g[0].utilPct === 26 && g[1].tempC === null && g[1].utilPct === null, JSON.stringify(g));
  const a = parseNvidiaSmiCsv(SMI_APPS, "apps");
  check("gpu procs: parseNvidiaSmiCsv reads --query-compute-apps rows (pid, process_name, used_memory in MiB); [N/A] VRAM is null",
    a.length === 5 && a[0].pid === 1111 && a[0].processName === LLAMA && a[0].vramMiB === 18000 && a[2].vramMiB === null && a[3].vramMiB === 310, JSON.stringify(a));
  check("gpu procs: \"No running processes found\", empty and junk output give no rows; a name with a comma is kept whole",
    parseNvidiaSmiCsv("No running processes found", "apps").length === 0 && parseNvidiaSmiCsv("", "gpu").length === 0 && parseNvidiaSmiCsv(null, "apps").length === 0 &&
    parseNvidiaSmiCsv("x, y\nabc, d, e", "apps").length === 0 && parseNvidiaSmiCsv("77, C:\\a,b\\app.exe, 5 MiB", "apps")[0].processName === "C:\\a,b\\app.exe", "");

  // ---- classifyGpuProcess ----
  const opts = { coderPort: CODER };
  const c = (pid, o = opts) => classifyGpuProcess(PROCS[pid], o);
  const w = c(1111);
  check("gpu procs: the Workshop's llama-server.exe on the Coder's port → role \"Workshop Coder\", stoppable: true, port read from its command line",
    w.stoppable === true && w.role === ROLE_CODER && w.role === "Workshop Coder" && w.port === CODER && w.pid === 1111 && w.name === "llama-server.exe", JSON.stringify(w));
  const x = c(2222);
  check("gpu procs: an external llama-server.exe on port 28500 → \"External LLM (protected)\", stoppable: false",
    x.stoppable === false && x.role === ROLE_EXTERNAL && x.role === "External LLM (protected)" && x.port === OTHER, JSON.stringify(x));
  const others = [c(3333), c(4444), c(5555)];
  check("gpu procs: explorer.exe, brave.exe and node.exe → \"System / App\", stoppable: false (even with the Coder's port on their command line)",
    others.every((p) => p.stoppable === false && p.role === ROLE_SYSTEM && p.role === "System / App"), JSON.stringify(others));
  const llama = (commandLine, extra = {}, o = opts) => classifyGpuProcess({ pid: 7777, name: "llama-server.exe", commandLine, ...extra }, o);
  check("gpu procs: --port=28505 counts; a full path and any case of LLAMA-SERVER.EXE count",
    llama(`llama-server.exe --port=${CODER}`).stoppable === true && classifyGpuProcess({ pid: 7778, name: "C:\\X\\LLAMA-SERVER.EXE", commandLine: `x --port ${CODER}` }, opts).stoppable === true, "");
  check("gpu procs: protected when the command line has no --port, two different --port values, a bad one, or the port only inside a quoted argument",
    [llama(cmd(null)), llama(`${cmd(OTHER)} --port ${CODER}`), llama("llama-server --port 99999"), llama("llama-server --port"), llama(`llama-server --alias "--port ${CODER}"`), llama(`llama-server --alias "x --port ${CODER}" --port ${OTHER}`)]
      .every((p) => p.stoppable === false && p.role === ROLE_EXTERNAL), "");
  check("gpu procs: with no Coder port (the brain is not llama.cpp) no llama-server is stoppable",
    llama(cmd(CODER), {}, { coderPort: null }).stoppable === false && llama(cmd(CODER), {}, {}).stoppable === false, "");
  check("gpu procs: a PID the Lead says it spawned is the Workshop Coder even on another port; never the Lead's own PID or PID <= 4",
    llama(cmd(OTHER), {}, { coderPort: CODER, ownPids: [7777] }).stoppable === true && llama(cmd(CODER), { pid: process.pid }).stoppable === false && llama(cmd(CODER), { pid: 4 }).stoppable === false, "");
  check("gpu procs: portFromCommandLine reads one --port (or --port=), else null", portFromCommandLine(cmd(CODER)) === CODER && portFromCommandLine("a --port=8080") === 8080 && portFromCommandLine("a") === null && portFromCommandLine(null) === null, "");
  check("gpu procs: cleanPid takes a positive whole number (or digits) only",
    cleanPid(1111) === 1111 && cleanPid("2222") === 2222 && [0, -5, 1.5, "abc", "12; Stop-Process", "", null, undefined, {}, [], 2 ** 31, NaN, "0x10"].every((v) => cleanPid(v) === null), "");

  // ---- the stop: looked up again, classified again, one PID ----
  const killed = [];
  let lookups = 0;
  const fake = (extra = {}) => ({ coderPort: CODER, lookup: async (pid) => { lookups++; return PROCS[pid] || null; }, kill: async (pid) => { killed.push(pid); return "process.kill"; }, ...extra });
  const rx = await stopPid(2222, fake()), re = await stopPid(3333, fake()), rb = await stopPid(4444, fake());
  check("gpu procs: stop-pid refuses the external llama-server, explorer.exe and brave.exe with 403 and stops nothing",
    rx.status === 403 && re.status === 403 && rb.status === 403 && rx.body.role === ROLE_EXTERNAL && re.body.role === ROLE_SYSTEM && killed.length === 0, JSON.stringify([rx, re, rb]));
  const rw = await stopPid(1111, fake());
  check("gpu procs: stop-pid stops the Workshop Coder, that exact PID only (200, one kill)", rw.status === 200 && rw.body.ok === true && rw.body.role === ROLE_CODER && killed.length === 1 && killed[0] === 1111, JSON.stringify(rw));
  const bads = await Promise.all(["abc", -5, 1.5, 0, "12; Stop-Process", null].map((v) => stopPid(v, fake())));
  check("gpu procs: stop-pid answers 400 to a PID that is not a positive whole number", bads.every((r) => r.status === 400), bads.map((r) => r.status).join(","));
  const r4 = await stopPid(4, fake()), rself = await stopPid(process.pid, fake()), r404 = await stopPid(9999, fake());
  const before = lookups, rbusy = await stopPid(1111, fake({ busy: () => true }));
  check("gpu procs: PID 4 and the Lead itself are 403, a PID that is not running is 404, and while a task runs it is 409 before any lookup",
    r4.status === 403 && rself.status === 403 && r404.status === 404 && rbusy.status === 409 && lookups === before && killed.length === 1, `${r4.status} ${rself.status} ${r404.status} ${rbusy.status}`);
  let stoppedCb = 0;
  const rlive = await stopPid(1111, fake({ lookup: async () => ({ ...PROCS[1111], commandLine: cmd(OTHER) }), onStopped: () => stoppedCb++ }));
  check("gpu procs: the live re-check wins: a PID whose command line now gives another port is refused (403), nothing stopped, no onStopped",
    rlive.status === 403 && killed.length === 1 && stoppedCb === 0, JSON.stringify(rlive));

  // ---- the routes over HTTP, with made-up runners ----
  const runner = { run: async (file, args) => (file === "nvidia-smi" ? (args[0].startsWith("--query-gpu") ? SMI_GPU : SMI_APPS) : ""),
    ps: async () => JSON.stringify(Object.values(PROCS).map((p) => ({ ProcessId: p.pid, Name: p.name, CommandLine: p.commandLine }))) };
  let ctx = { coderPort: CODER, ...runner, lookup: async (pid) => PROCS[pid] || null, kill: async (pid) => { killed.push(pid); return "process.kill"; } };
  const server = http.createServer(async (req, res) => { const u = new URL(req.url, "http://127.0.0.1"); if (!(await tryHandleGpuProcs(req, res, u, ctx))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const call = (method, p, body) => fetch(`http://127.0.0.1:${port}${p}`, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, text: await r.text() }));
  try {
    const listing = await call("GET", "/api/gpu/procs");
    let j = {}; try { j = JSON.parse(listing.text); } catch {}
    const by = (pid) => (j.procs || []).find((p) => p.pid === pid) || {};
    check("gpu procs: GET /api/gpu/procs → cards and classified processes ({ pid, name, vramMiB, port, role, stoppable }), the Coder first",
      listing.status === 200 && j.ok === true && j.gpus.length === 2 && j.procs.length === 5 && j.procs[0].pid === 1111 && by(1111).stoppable === true && by(2222).stoppable === false && by(2222).vramMiB === 20000 &&
      by(3333).role === ROLE_SYSTEM && JSON.stringify(Object.keys(by(1111)).sort()) === JSON.stringify(["name", "pid", "port", "role", "stoppable", "vramMiB"]), listing.text.slice(0, 300));
    check("gpu procs: command lines (they can hold keys) never leave the server", !listing.text.includes("made-up.gguf") && !/commandLine/i.test(listing.text), "");
    ctx = { ...ctx, run: async () => null };
    const none = await call("GET", "/api/gpu/procs");
    check("gpu procs: no nvidia-smi (other GPUs, a Mac, CPU only) → { ok: true, gpus: [], procs: [] }", none.status === 200 && /"ok":true/.test(none.text) && /"gpus":\[\]/.test(none.text) && /"procs":\[\]/.test(none.text), none.text);
    const k0 = killed.length;
    const s1 = await call("POST", "/api/gpu/stop-pid", { pid: 2222 }), s2 = await call("POST", "/api/gpu/stop-pid", { pid: "nope" }), s3 = await call("POST", "/api/gpu/stop-pid", "{not json");
    const s4 = await call("GET", "/api/gpu/stop-pid"), s5 = await call("POST", "/api/gpu/stop-pid", { pid: 1111 });
    check("gpu procs: POST /api/gpu/stop-pid: external 403, bad PID 400, bad JSON 400, GET 405, the Coder 200 (one kill, PID 1111)",
      s1.status === 403 && s2.status === 400 && s3.status === 400 && s4.status === 405 && s5.status === 200 && killed.length === k0 + 1 && killed[killed.length - 1] === 1111, [s1, s2, s3, s4, s5].map((s) => s.status).join(","));
  } finally { server.close(); }

  // ---- what reaches the computer: whole-number PIDs only; one PID by taskkill, never by name ----
  let script = "";
  await readProcesses([123, "1; Remove-Item", 5.5, -1, 4], { ps: async (s) => { script = s; return "[]"; }, run: async () => "" });
  check("gpu procs: only whole-number PIDs reach the process query",
    process.platform !== "win32" || (/ProcessId=123\b/.test(script) && !/Remove-Item|5\.5|ProcessId=-1|ProcessId=4\b/.test(script) && /Name='llama-server\.exe'/.test(script)), script);
  const src = readFileSync(path.join(HERE, "workshop_gpu_procs.mjs"), "utf8");
  check("gpu procs: the fallback stop is taskkill /PID <pid> /F (no /T), after process.kill(pid)",
    /process\.kill\(pid\)/.test(src) && /"taskkill", \["\/PID", String\(pid\), "\/F"\]/.test(src) && !/"\/T"/.test(src), "");
  const fallback = await gpuProcs({ run: async () => null, ps: async () => "[]" });
  check("gpu procs: gpuProcs fails soft with no nvidia-smi", fallback.ok === true && fallback.gpus.length === 0 && fallback.procs.length === 0, JSON.stringify(fallback));
}

export { gpuProcsTests };
