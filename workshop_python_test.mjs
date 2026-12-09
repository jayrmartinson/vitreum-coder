// workshop_python_test.mjs — Python in a project (Dec 7, 2026): the syntax check after a .py edit, and run_test for one
// .py test file. Part of the Workshop Lead.
// - checkPythonSyntax: python -m py_compile <file>, no shell, 15 s. The compiled copy goes to a folder in the computer's
//   temp folder (PYTHONPYCACHEPREFIX), never into the project as __pycache__\.
// - runPythonTest: only in a project whose testMode is "python", only a .py file inside its root (through its fence), and
//   only three ways: <file> --self-test, <file> --list-devices, -m unittest <file>. No shell; cwd is the project's root;
//   a time limit, after which the whole process tree is ended (taskkill /T /F), like runNodeFile.
// - Node's permission sandbox does not apply to Python: the test runs with the user's own rights. That is why it is
//   switched off unless the project's owner chose testMode "python" when creating the project.
import { spawn, execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import { IS_WIN, OUT_CAP, W } from "./workshop_consts.mjs";
import { headTail, tail } from "./workshop_helpers.mjs";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { setPythonDetector } from "./workshop_projects.mjs";

class PythonTestError extends Error {}
const PY_MODES = Object.freeze({ "self-test": ["--self-test"], "list-devices": ["--list-devices"], unittest: null });
const PYCACHE = W.join(os.tmpdir(), "vitreum-pycache");
const pyEnv = () => ({ ...process.env, PYTHONPYCACHEPREFIX: PYCACHE, PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8", NODE_OPTIONS: "" });
// the Microsoft Store's stand-in python.exe (WindowsApps): it runs no Python, it says so and exits 9009
const STORE_ALIAS = /\\microsoft\\windowsapps\\/i, STORE_STUB = /Microsoft Store|App execution alias/i, BARE_PY = /^(python3?|py)(\.exe)?$/i;
const isStub = (code, out) => code === 9009 && STORE_STUB.test(out);

// one program, no shell, a time limit; { code, out, killed, missing }
function runProc(exe, args, { cwd, timeoutMs, signal } = {}) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(exe, args, { cwd: cwd || os.tmpdir(), shell: false, windowsHide: true, env: pyEnv() }); }
    catch (e) { resolve({ code: -1, out: e.message, killed: false, missing: e.code === "ENOENT" }); return; }
    let out = "", killed = false, done = false;
    const add = (d) => { out += d; if (out.length > 400000) out = out.slice(-200000); };
    child.stdout.on("data", add); child.stderr.on("data", add);
    const kill = () => { killed = true; if (IS_WIN) execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {}); else child.kill("SIGKILL"); };
    const timer = setTimeout(kill, timeoutMs || 60000);
    const onAbort = () => kill(); signal?.addEventListener("abort", onAbort, { once: true });
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener("abort", onAbort); resolve(r); };
    child.on("close", (code) => finish({ code, out, killed, missing: isStub(code, out) }));   // the Store stub = no Python
    child.on("error", (e) => finish({ code: -1, out: e.message, killed, missing: e.code === "ENOENT" }));
  });
}

// { ok, out, unavailable }: unavailable = no Python at pythonExe (the edit is kept, unchecked, and the step says so)
async function checkPythonSyntax(filePath, pythonExe = "python", { timeoutMs = 15000 } = {}) {
  const r = await runProc(pythonExeFor(pythonExe), ["-m", "py_compile", filePath], { timeoutMs });
  if (r.missing) return { ok: false, unavailable: true, out: `Python was not found (${pythonExe}).` };
  if (r.killed) return { ok: false, out: `python -m py_compile took longer than ${timeoutMs / 1000} s.` };
  return { ok: r.code === 0, out: r.out };
}
// a brand-new .py file is checked in a throwaway folder before it lands in the project
async function precheckPythonNew(content, pythonExe = "python") {
  const dir = mkdtempSync(W.join(os.tmpdir(), "vitreum-pycheck-")), f = W.join(dir, "new_file.py");
  try { writeFileSync(f, content, "utf8"); return await checkPythonSyntax(f, pythonExe); }
  finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

// run_test's text -> { path, mode } or { error }. Accepted: [python|python3|py] <file>.py [--self-test|--list-devices]
// and [python|python3|py] -m unittest <file>.py. Nothing else (no other arguments, no shell words).
function parsePythonCommand(text) {
  const toks = [...String(text || "").trim().matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  if (toks.length && /^(python3?|py)(\.exe)?$/i.test(toks[0])) toks.shift();
  if (toks[0] === "-m" && toks[1] === "unittest" && toks.length === 3) return { path: toks[2], mode: "unittest" };
  if (toks.length === 1) return { path: toks[0], mode: "self-test" };
  if (toks.length === 2 && toks[1] === "--self-test") return { path: toks[0], mode: "self-test" };
  if (toks.length === 2 && toks[1] === "--list-devices") return { path: toks[0], mode: "list-devices" };
  return { error: "run_test runs one Python test file in one of three ways: python <file>.py --self-test, python <file>.py --list-devices, or python -m unittest <file>.py (nothing else; it is not a shell)." };
}

// { code, out, killed, abs, args } — refusals throw PythonTestError (or the fence's FenceError)
async function runPythonTest(filePath, mode, project, { timeoutMs = 60000, signal } = {}) {
  if (!project || project.isHouse || project.testMode !== "python") throw new PythonTestError("Python tests are switched off here (the project's testMode is not \"python\").");
  if (typeof mode !== "string" || !Object.prototype.hasOwnProperty.call(PY_MODES, mode)) throw new PythonTestError(`"${mode}" is not an allowed way to run a test (self-test, list-devices, unittest).`);
  const abs = project.fence.fence(filePath);                                     // the project's own fence: its root only
  const rootLow = project.root.toLowerCase(), l = abs.toLowerCase();
  if (!l.startsWith(rootLow + "\\")) throw new PythonTestError(`${abs} is not inside the project (${project.root}).`);
  if (W.extname(l) !== ".py") throw new PythonTestError(`${abs} is not a .py file.`);
  if (!existsSync(abs) || !statSync(abs).isFile()) throw new PythonTestError(`${abs} does not exist.`);
  const args = mode === "unittest" ? ["-m", "unittest", abs] : [abs, ...PY_MODES[mode]];
  const r = await runProc(pythonExeFor(project.pythonExe), args, { cwd: project.root, timeoutMs, signal });
  if (r.missing) throw new PythonTestError(`Python was not found (${project.pythonExe}).`);
  return { ...r, abs, args };
}

// run_test in a project (not the Demo): Python per the project's testMode; node --check is handled by the caller
async function projectRunTest(text, ctx, project, rel = (p) => p) {
  if (project.testMode !== "python") return { content: "Error: run_test is switched off in this project (its testMode is \"none\"); only node --check <file> works here.", usageError: true, label: "⚠️ run_test refused: tests are off in this project" };
  const cmd = parsePythonCommand(text);
  if (cmd.error) return { content: `Error: ${cmd.error}`, usageError: true, label: "⚠️ run_test refused: not one Python test file" };
  let r;
  try { r = await runPythonTest(cmd.path, cmd.mode, project, { timeoutMs: 60000, signal: ctx?.signal }); }
  catch (e) { if (e instanceof PythonTestError) return { content: `Error: ${e.message}`, usageError: true, label: `⚠️ run_test refused: ${e.message.slice(0, 80)}` }; throw e; }
  const pass = (r.out.match(/^PASS\b/gm) || []).length, fail = (r.out.match(/^FAIL\b/gm) || []).length;
  const summary = r.killed ? "stopped after 60 s" : pass + fail ? `${pass}/${pass + fail} passed` : `exit ${r.code}`;
  const ok = !r.killed && r.code === 0 && fail === 0, name = W.basename(r.abs);
  const shown = `python ${r.args.map((a) => (a === r.abs ? rel(a) : a)).join(" ")}`;
  return {
    content: `${shown} → ${summary} (not sandboxed: Python runs with the user's own rights)\n${headTail(r.out, OUT_CAP - 400, 0.35)}`,
    label: `🧪 Ran ${name} (${cmd.mode}, ${summary})`, ok,
    test: { name, ok, summary, out: tail(r.out, 6000), sandboxed: false },
  };
}

// ---- where Python is on this PC (Dec 7, 2026; Dec 8: the Store stub): asked once, when first needed, then remembered ----
// A candidate counts only when it really runs: `--version` exits 0 and says "Python X.Y" within 4 s. The Microsoft Store's
// WindowsApps\python.exe stub, which PATH may put ahead of a real Python, fails that (exit 9009, "Python was not found…"),
// and no path inside WindowsApps is ever kept. Order: plain python, then python3 (wherever PATH leads; kept only if they
// answer, remembered as their sys.executable); on Windows then the py launcher (py -3, py), where.exe's python.exe entries,
// and the usual installs under %LOCALAPPDATA% (Python\bin, Python\pythoncore-*, Programs\Python\Python*) and Program Files.
// No shell anywhere, no user's name or folder written in. opts (the self-test): env, run (execFileSync), list (readdirSync),
// isFile, platform; cache: false leaves the remembered answer alone.
let PY_FOUND;
const realFile = (f) => { try { const s = statSync(f); return s.isFile() && s.size > 0; } catch { return false; } };
const ASK = { timeout: 4000, windowsHide: true, shell: false, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
function ask(exe, args, run) {                                                   // { ok: exit 0, out }
  try { return { ok: true, out: String(run(exe, args, ASK)) }; }
  catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; }
}
const isPython = (r) => r.ok && /^Python \d+\.\d+/m.test(r.out) && !STORE_STUB.test(r.out);
// a command PATH finds (python, python3, py -3): "" unless it answers; then its real python.exe (sys.executable). A plain
// python/python3 that works but reports a WindowsApps path (a real Store install) is kept by its name, never by that path.
function viaPath(cmd, pre, { run, isFile }) {
  if (!isPython(ask(cmd, [...pre, "--version"], run))) return "";
  const r = ask(cmd, [...pre, "-c", "import sys; print(sys.executable)"], run), exe = r.ok ? r.out.trim().split(/\r?\n/).pop().trim() : "";
  if (exe && !STORE_ALIAS.test(exe) && isFile(exe)) return exe;
  return pre.length || cmd === "py" ? "" : cmd;
}
function pythonCandidates({ env, run, list }) {
  const out = [], add = (p) => { const s = String(p || "").trim(); if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s); };
  const scan = (dir, re) => { try { for (const d of list(dir).filter((n) => re.test(n)).sort().reverse()) add(W.join(dir, d, "python.exe")); } catch {} };
  const where = W.join(env.SystemRoot || env.windir || "C:\\Windows", "System32", "where.exe");
  try { String(run(where, ["python"], { ...ASK, timeout: 3000, stdio: ["ignore", "pipe", "ignore"] })).split(/\r?\n/).forEach(add); } catch {}
  if (env.LOCALAPPDATA) {
    add(W.join(env.LOCALAPPDATA, "Python", "bin", "python.exe"));
    scan(W.join(env.LOCALAPPDATA, "Python"), /^pythoncore-/i); scan(W.join(env.LOCALAPPDATA, "Programs", "Python"), /^python\d/i);
  }
  for (const pf of [env.ProgramFiles, env["ProgramFiles(x86)"]]) if (pf) scan(pf, /^python\d/i);
  return out;
}
function detectPythonExe({ env = process.env, run = execFileSync, list = readdirSync, isFile = realFile, cache = true, platform = process.platform } = {}) {
  if (cache && PY_FOUND !== undefined) return PY_FOUND;
  const o = { run, isFile };
  let found = viaPath("python", [], o) || viaPath("python3", [], o);
  if (!found && platform === "win32") found = viaPath("py", ["-3"], o) || viaPath("py", [], o);
  if (!found && platform === "win32") {
    for (const c of pythonCandidates({ env, run, list })) {
      if (!/\\python3?\.exe$/i.test(c) || STORE_ALIAS.test(c) || !isFile(c)) continue;
      if (isPython(ask(c, ["--version"], run))) { found = c; break; }
    }
  }
  if (cache) PY_FOUND = found;
  return found;
}
// what a project's pythonExe really starts: a plain name (python, python3, py) becomes the Python found on this PC, so the
// Store stub is never run in its place; a full path is used as it is
const pythonExeFor = (exe, detect = detectPythonExe) => (BARE_PY.test(String(exe || "")) ? detect() || exe : exe);
setPythonDetector(() => detectPythonExe());                                       // createProject / updateProject / GET /api/projects

export { PY_MODES, PythonTestError, checkPythonSyntax, detectPythonExe, parsePythonCommand, precheckPythonNew, projectRunTest, pythonExeFor, runPythonTest };
