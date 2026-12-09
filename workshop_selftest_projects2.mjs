// workshop_selftest_projects2.mjs — the self-test for the simple New Project window and Python auto-detection (Dec 7, 2026).
// Runs inside workshop_selftest_projects.mjs's throwaway folder (it is handed tmp; that file clears the folder at the end),
// with a made-up Python detector: nothing here needs Python installed, and no real python.exe or where.exe is started.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { W } from "./workshop_consts.mjs";
import { createProject, setPythonDetector, updateProject } from "./workshop_projects.mjs";
import { detectPythonExe, pythonExeFor } from "./workshop_python_test.mjs";
import { projectsRoute } from "./workshop_projects_api.mjs";
import { PAGE } from "./workshop_page.mjs";
const EN = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));   // v1.1 i18n: the English the keys hold

async function projects2Tests(check, { tmp }) {
  const fakePy = W.join(tmp, "fakepy", "python.exe");
  mkdirSync(W.dirname(fakePy), { recursive: true }); writeFileSync(fakePy, "a made-up python.exe for the self-test");
  const before = setPythonDetector(() => fakePy);
  try {
    // ---- two fields are enough ----
    const a = createProject({ name: "Two Fields", root: W.join(tmp, "two-fields") });
    check("simple: a project from just a name and a folder gets sensible defaults (folder made, tests off, the usual file types, nothing locked)",
      a.id === "two-fields" && existsSync(W.join(tmp, "two-fields")) && a.testMode === "none" && a.pythonExe === "python"
      && [".py", ".js", ".mjs", ".json", ".md", ".txt", ".html", ".css"].every((x) => a.writeExt.includes(x)) && !a.writeExt.includes(".bat") && !a.noWrite.length && !a.protect.length, JSON.stringify(a));
    // ---- Python tests on, no path given: the Python the Lead found ----
    const b = createProject({ name: "Py Auto", root: W.join(tmp, "py-auto"), testMode: "python" });
    const c = updateProject(a.id, { testMode: "python", pythonExe: "" });
    setPythonDetector(() => "");
    const d = createProject({ name: "Py None", root: W.join(tmp, "py-none"), testMode: "python" });
    setPythonDetector(() => fakePy);
    check("simple: turning Python tests on without a path uses the Python the Lead found (create and update), else plain python",
      b.pythonExe === fakePy && c.pythonExe === fakePy && c.testMode === "python" && d.pythonExe === "python", JSON.stringify([b.pythonExe, c.pythonExe, d.pythonExe]));
    const got = [];
    await projectsRoute({ method: "GET" }, new URL("http://127.0.0.1/api/projects"), (s, o) => got.push([s, o]), { busy: () => false, readBody: async () => "" });
    check("simple: GET /api/projects says detectedPython", got[0][0] === 200 && got[0][1].detectedPython === fakePy, JSON.stringify(got[0] && got[0][1].detectedPython));
  } finally { setPythonDetector(before); }

  // ---- the detector itself, on made-up answers ----
  // the Microsoft Store stub answers plain "python" (exit 9009 and its message); python3 and the py launcher are not there
  const STUB = Object.assign(new Error("exit 9009"), { status: 9009, stdout: "", stderr: "Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.\r\n" });
  const NONE = () => Object.assign(new Error("spawn ENOENT"), { code: "ENOENT", stdout: "", stderr: "" });
  const fake = (answers) => { const calls = []; return { calls, run: (exe, args) => { calls.push([exe, ...args].join(" ")); const a = answers(exe, args); if (a instanceof Error) throw a; return a; } }; };
  const env = { LOCALAPPDATA: "C:\\Users\\X\\AppData\\Local", SystemRoot: "C:\\Windows" };
  const list = (dir) => (/\\Local\\Python$/i.test(dir) ? ["pythoncore-3.12-64", "bin", "_cache"] : []);
  const det = (f, o = {}) => detectPythonExe({ env, run: f.run, list, isFile: (p) => !/pythoncore/i.test(p), cache: false, platform: "win32", ...o });
  const f1 = fake((exe, args) => exe === "python" ? STUB : /\\where\.exe$/i.test(exe)
    ? "C:\\Users\\X\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe\r\nD:\\Silent\\python.exe\r\nE:\\Good\\python.exe\r\nF:\\Other\\pythonw.exe\r\n" : exe === "E:\\Good\\python.exe" ? "Python 3.12.1\n" : NONE());
  const found = det(f1), c1 = f1.calls;
  check("simple: detectPythonExe rejects the Store stub plain python answers with, then python3 and py; skips the WindowsApps alias, a missing file, pythonw and a Python that doesn't answer; takes the first real one",
    found === "E:\\Good\\python.exe" && c1[0] === "python --version" && c1[1] === "python3 --version" && c1[2] === "py -3 --version" && c1[3] === "py --version" && /System32\\where\.exe python$/.test(c1[4])
    && !c1.some((x) => /WindowsApps|pythonw|pythoncore|-c /i.test(x)) && c1.includes("D:\\Silent\\python.exe --version"), JSON.stringify({ found, c1 }));
  const f2 = fake((exe, args) => exe === "python" ? (args[0] === "--version" ? "Python 3.13.1\r\n" : "D:\\Real\\Py313\\python.exe\r\n") : NONE());
  const f3 = fake((exe, args) => exe === "python" ? (args[0] === "--version" ? "Python 3.12.8\r\n" : "C:\\Users\\X\\AppData\\Local\\Microsoft\\WindowsApps\\PythonSoftwareFoundation.Python.3.12_x\\python.exe\r\n") : NONE());
  const f4 = fake((exe) => exe === "py" || exe === "python" ? STUB : exe === "C:\\Users\\X\\AppData\\Local\\Python\\bin\\python.exe" ? "Python 3.14.0\n" : NONE());
  const f5 = fake((exe, args) => exe === "python3" ? (args[0] === "--version" ? "Python 3.11.2\n" : "/usr/bin/python3\n") : NONE());
  check("simple: a plain python that really runs is used first, by its real path (sys.executable); a real Store install's WindowsApps path is never kept, only the name; nothing else is asked",
    det(f2) === "D:\\Real\\Py313\\python.exe" && f2.calls.length === 2 && det(f3) === "python" && f3.calls.length === 2, JSON.stringify([f2.calls, f3.calls]));
  check("simple: with only the Store stub on PATH, the usual per-user install (%LOCALAPPDATA%\\Python\\bin) is found without any PATH change",
    det(f4) === "C:\\Users\\X\\AppData\\Local\\Python\\bin\\python.exe", JSON.stringify(f4.calls));
  check("simple: detectPythonExe finds nothing gracefully (\"\"); off Windows only plain python / python3 are asked (no py, no where.exe)",
    detectPythonExe({ env: {}, run: () => { throw NONE(); }, list: () => [], isFile: () => true, cache: false, platform: "win32" }) === ""
    && det(f5, { platform: "linux", isFile: () => true }) === "/usr/bin/python3" && f5.calls.every((x) => /^python3? /.test(x)), JSON.stringify(f5.calls));
  check("simple: a project's plain python / python3 / py runs the Python found on this PC (never the stub); a full path is used as it is; nothing found keeps the name",
    pythonExeFor("python", () => "D:\\Real\\python.exe") === "D:\\Real\\python.exe" && pythonExeFor("py.exe", () => "D:\\Real\\python.exe") === "D:\\Real\\python.exe"
    && pythonExeFor("E:\\Mine\\python.exe", () => "D:\\Real\\python.exe") === "E:\\Mine\\python.exe" && pythonExeFor("python3", () => "") === "python3", "");

  // ---- the window: two fields, the rest in a closed Advanced options ----
  const at = PAGE.indexOf('id="newProjModal"'), modal = PAGE.slice(at, PAGE.indexOf("</footer>", at));
  const adv = modal.indexOf('<details class="npadv" id="npAdv"><summary data-i18n="proj.advanced">Advanced options</summary>');
  check("simple: New Project shows only the name and the folder; file types, tests and Python sit in a closed Advanced options",
    adv > 0 && modal.indexOf('id="npName"') < adv && modal.indexOf('id="npRoot"') < adv && ["npExt", "npMode", "npPy"].every((x) => modal.indexOf(`id="${x}"`) > adv)
    && !/<details[^>]*\bopen\b/.test(modal) && /Created automatically if it doesn't exist yet\./.test(modal) && /Let the Coder check its own work/.test(modal)
    && /Off \(default — safest\)/.test(modal) && /On — run project checks with Python \(for your own code\)/.test(modal)
    && /Leave off for code from strangers\./.test(modal) && /Python location \(auto-detected\)/.test(modal), "");
  check("simple: Settings → Safety uses the same plain words (the same proj.* keys as New Project; en.json holds them)", /data-i18n="proj\.check"/.test(PAGE) && (PAGE.match(/esc\(t\("proj\.check"\)\)/g) || []).length >= 2
    && /data-i18n="proj\.py"/.test(PAGE) && /class='psPy'[^>]*aria-label='" \+ esc\(t\("proj\.py"\)\)/.test(PAGE) && EN["proj.check"] === "Let the Coder check its own work" && EN["proj.py"] === "Python location (auto-detected)", "");
  check("simple: the page fills in the Python the Lead found (New Project and Settings → Safety)", /PROJ_PY = j\.detectedPython \|\| ""/.test(PAGE)
    && /e\.target\.value === "python" && !projSafeDraft\.pythonExe && PROJ_PY/.test(PAGE), "");
}

export { projects2Tests };
