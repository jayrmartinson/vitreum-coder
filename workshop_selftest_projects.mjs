// workshop_selftest_projects.mjs — the self-test for Multi-Project Workspaces and Python tests (Dec 7, 2026).
// Everything happens in a throwaway folder under the computer's temp folder: the projects folder is pointed there for the
// test (never Workshop\Projects\), and the Demo is switched back on and the folder removed at the end, pass or fail.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import { ARCHIVE, CONFIG, DEMO, SESSIONS, W, WORKSHOP } from "./workshop_consts.mjs";
import { isHouse } from "./workshop_prompt_generic.mjs";
import { FenceError, fence } from "./workshop_fence.mjs";
import { HOUSE_PROJECT, ProjectError, activeProject, createProject, listProjects, removeProject, rootProblem, setProjectsDir, switchProject, updateProject } from "./workshop_projects.mjs";
import { settingsRoute } from "./workshop_settings_api.mjs";
import { readdirSync } from "node:fs";
import { Readable } from "node:stream";
import { PAGE } from "./workshop_page.mjs";
import { PythonTestError, checkPythonSyntax, detectPythonExe, parsePythonCommand, runPythonTest } from "./workshop_python_test.mjs";
import { keeperOptsFor, projectPageVars, projectsRoute } from "./workshop_projects_api.mjs";
import { summaryPath, systemPrompt } from "./workshop_window.mjs";
import { runTool } from "./workshop_tools_more.mjs";
const EN = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));   // v1.1 i18n: the English the keys hold

const blockedBy = (p, opts = {}) => { try { fence(p, opts); return null; } catch (e) { return e instanceof FenceError ? e.message : `other error: ${e.message}`; } };
const refused = (fn) => { try { fn(); return false; } catch (e) { return e instanceof ProjectError; } };
const rejects = async (fn, Cls) => { try { await fn(); return false; } catch (e) { return e instanceof Cls; } };

async function projectsTests(check, more = null) {
  // ---- the Demo stays exactly as it was ----
  const h = activeProject();
  check("projects: the Lead starts on the built-in Demo project with its old folders", h.id === "demo" && h.isHouse && h.sessionsDir === SESSIONS && h.archiveDir === ARCHIVE
    && h.shelfDir === W.join(WORKSHOP, "Shelf") && h.agentsFile === W.join(WORKSHOP, "AGENTS.md") && h.deletedDir === W.join(ARCHIVE, "deleted-threads") && h.testMode === "none", JSON.stringify(h));
  check("projects: with the Demo on, the Shelf path, page words and memory keeper are unchanged", summaryPath("t1") === "D:\\Demo\\Workshop\\Shelf\\20_session_t1.md"
    && Object.keys(projectPageVars()).join() === "npHints" && JSON.stringify(projectPageVars().npHints) === JSON.stringify({ owner: CONFIG.ownerName }) && JSON.stringify(keeperOptsFor()) === "{}" && /D:\\Demo/.test(systemPrompt("build", "R")), summaryPath("t1"));
  for (const p of ["D:\\Demo\\Workshop\\Projects\\demo\\project.json", "D:\\Demo\\Workshop\\Projects", "Workshop/Projects/demo/Sessions/x.json"])
    check(`projects: the Demo fence closes ${p} (read and write)`, !!blockedBy(p) && !!blockedBy(p, { write: true }), "was allowed");
  // the root rules on their own (no disk: nothing in E:\Nova_Transcripts or A:\NICO is opened, read or listed)
  const okRoots = ["E:\\Nova_Transcripts\\v2", "E:\\Nova_Transcripts", "A:\\NICO", "D:\\Projects\\alice-tools", "D:\\Diary-app"], badRoots = ["D:\\Demo\\Nova", "D:\\Demo\\nova\\logs",
    "D:\\Demo\\Nico", "D:\\Demo\\Alice\\Desk", "D:\\Demo\\Program", "D:\\Demo\\Program\\sub", "D:\\Demo\\Workshop", "D:\\Demo\\Archive", "D:\\Demo\\Design\\journal", "D:\\Demo", "A:\\", "C:\\Windows\\x"];
  check("projects: outside D:\\Demo a companion's name or a private word is fine in a root (E:\\Nova_Transcripts\\v2, A:\\NICO)", okRoots.every((r) => rootProblem(r) === null), okRoots.map((r) => `${r}: ${rootProblem(r)}`).join(" | "));
  check("projects: inside D:\\Demo the companions' rooms, Program, Workshop, Archive and private words stay refused", badRoots.every((r) => !!rootProblem(r)), badRoots.filter((r) => !rootProblem(r)).join(" "));
  // the page: the pill, its list, the Library's choice and the New Project window are all there
  const ids = ["projBadge", "projPop", "libProjSelect", "newProjModal", "libNewProj", "npName", "npRoot", "npExt", "npMode", "npPy", "npCreate"];
  check("projects page: #projBadge, #projPop, #libProjSelect and #newProjModal are in the rendered page", ids.every((x) => PAGE.includes(`id="${x}"`))
    && /id="sbBadge"[^>]*>SANDBOX …<\/span><span id="projBadge" class="tape projpill" role="button" tabindex="0" aria-haspopup="listbox"/.test(PAGE)
    && !/\bRiley\b|\bNova\b|D:\\Demo/.test(PAGE.slice(PAGE.indexOf('id="newProjModal"'), PAGE.indexOf("</footer>", PAGE.indexOf('id="newProjModal"')))) && /\.py, \.js, \.mjs, \.json, \.md, \.txt, \.html, \.css/.test(PAGE)
    && /api\("\/api\/projects\/switch"/.test(PAGE) && /r\.status === 409/.test(PAGE) && /api\("\/api\/projects\/create"/.test(PAGE), ids.filter((x) => !PAGE.includes(`id="${x}"`)).join(" "));
  check("projects: the Demo fence still allows a look-alike name (Workshop\\ProjectsNotes.md)", !blockedBy("D:\\Demo\\Workshop\\ProjectsNotes.md", { write: true }), blockedBy("D:\\Demo\\Workshop\\ProjectsNotes.md", { write: true }));

  const tmp = realpathSync.native(mkdtempSync(W.join(os.tmpdir(), "vitreum-projtest-")));
  const meta = W.join(tmp, "meta"), work = W.join(tmp, "work");
  mkdirSync(meta, { recursive: true }); mkdirSync(work, { recursive: true });
  const before = setProjectsDir(meta);
  try {
    // ---- creating: the refusals ----
    const roots = ["D:\\Demo\\Program\\x", "D:\\Demo\\Program", "D:\\Demo\\Workshop\\Projects\\x", "D:\\Demo\\Alice\\x", "D:\\Demo", "A:\\", "D:\\Demo\\Archive\\x",
      "D:\\Demo\\Design\\Diary\\x", "relative\\x", `${work}\\..\\work`, "C:\\Windows\\Temp\\x"];
    for (const r of roots) check(`projects: a project root is refused: ${r}`, refused(() => createProject({ name: "x", root: r })), "was accepted");
    check("projects: a pythonExe that is not Python is refused; so is an unknown testMode or a bad extension",
      refused(() => createProject({ name: "x", root: work, pythonExe: "cmd.exe" })) && refused(() => createProject({ name: "x", root: work, pythonExe: "C:\\Windows\\System32\\cmd.exe" }))
      && refused(() => createProject({ name: "x", root: work, testMode: "shell" })) && refused(() => createProject({ name: "x", root: work, writeExt: ["py"] })) && refused(() => createProject({ name: "", root: work })), "");
    // ---- creating: the folders and the settings ----
    const PY = detectPythonExe() || "python";                                     // a real Python, never the Store stub PATH may put first
    const made = createProject({ name: "Self Test Proj", root: work, writeExt: [".py", ".md", ".txt", ".bat", ".ps1", ".exe", ".cmd"], pythonExe: PY, testMode: "python" });
    const dir = W.join(meta, made.id), pj = JSON.parse(readFileSync(W.join(dir, "project.json"), "utf8"));
    check("projects: create scaffolds project.json, Shelf, Sessions, Archive, Logbooks and AGENTS.md", made.id === "self-test-proj"
      && ["Shelf", "Sessions", "Archive", "Logbooks", "AGENTS.md"].every((x) => existsSync(W.join(dir, x))) && pj.root === work && pj.testMode === "python", JSON.stringify(made));
    check("projects: .bat/.ps1/.exe/.cmd are stripped from writeExt", JSON.stringify(pj.writeExt) === JSON.stringify([".py", ".md", ".txt"]) && made.dropped.length === 4, JSON.stringify(pj.writeExt));
    const second = createProject({ name: "Self Test Proj", root: work });
    check("projects: a second project with the same name gets its own folder; testMode defaults to none, writeExt to the defaults plus .py",
      second.id === "self-test-proj-2" && second.testMode === "none" && second.writeExt.includes(".py") && !second.writeExt.includes(".bat"), JSON.stringify(second));
    mkdirSync(W.join(meta, "broken"), { recursive: true });
    writeFileSync(W.join(meta, "broken", "project.json"), JSON.stringify({ name: "Broken", root: "D:\\Demo\\Program", testMode: "python" }));
    const list = listProjects();
    check("projects: the list has the Demo first, both projects, and a hand-broken project marked not ok", list[0].id === "demo" && list.length === 4
      && list.find((x) => x.id === "broken")?.ok === false && list.filter((x) => x.ok).length === 3, JSON.stringify(list.map((x) => [x.id, x.ok])));
    check("projects: a broken or unknown project can't be switched to, and the Demo stays on", refused(() => switchProject("broken")) && refused(() => switchProject("nope"))
      && refused(() => switchProject("..\\x")) && activeProject().id === "demo", activeProject().id);

    // ---- a root folder that is not there yet: made only after every check passed ----
    const fresh = W.join(tmp, "fresh", "deep", "proj"), fp = createProject({ name: "Fresh Root", root: fresh });
    check("projects: a new safe root folder is created on disk (with its missing parents)", existsSync(fresh) && statSync(fresh).isDirectory() && fp.root === fresh && fp.id === "fresh-root", JSON.stringify(fp));
    writeFileSync(W.join(tmp, "afile.txt"), "x");
    check("projects: a root that exists as a file, or sits under a file, is refused", refused(() => createProject({ name: "f", root: W.join(tmp, "afile.txt") }))
      && refused(() => createProject({ name: "f", root: W.join(tmp, "afile.txt", "sub") })), "");
    check("projects: an unsafe new root is still refused: D:\\Demo\\Program\\sneaky", refused(() => createProject({ name: "s", root: "D:\\Demo\\Program\\sneaky" })), "was accepted");
    const sneakyWs = "D:\\Demo\\Workshop\\sneaky-project-root", sneakyArch = "D:\\Demo\\Archive\\sneaky-project-root";
    check("projects: unsafe new roots in Workshop and Archive are refused and no folder is made", refused(() => createProject({ name: "s", root: sneakyWs })) && refused(() => createProject({ name: "s", root: sneakyArch }))
      && !existsSync(sneakyWs) && !existsSync(sneakyArch), "");
    // a junction in an existing parent that leads into Workshop: the new folder would land there, so it is refused
    const jx = W.join(tmp, "jx"), jtarget = W.join(WORKSHOP, "sneaky-junction-sub");
    let junction = false;
    try { symlinkSync(WORKSHOP, jx, "junction"); junction = true; } catch {}
    if (junction) check("projects: a new root behind a junction into Workshop is refused and nothing is made there", refused(() => createProject({ name: "j", root: W.join(jx, "sneaky-junction-sub") })) && !existsSync(jtarget), "");
    else check("projects: (no junction could be made here; the junction check is skipped)", true, "");
    // ---- New Project → Browse…: the routes with made-up pickers (no real picker window ever opens in the self-test) ----
    const picked = [], gotP = [];
    const pickDeps = (folderAnswer, pyAnswer) => ({ busy: () => false, restartKeeper() {}, probe: async () => {}, readBody: async (req) => req.body,
      browse: async (kind, d) => { picked.push([kind, d]); return folderAnswer; }, browsePython: async (d) => { picked.push(["python", d]); return pyAnswer; } });
    const P = (pth, body, dps) => projectsRoute({ method: "POST", body: JSON.stringify(body) }, new URL(`http://127.0.0.1${pth}`), (c, b) => gotP.push([c, b]), dps);
    await P("/api/projects/pick-folder", { initialDir: W.join(tmp, "not-there", "x") }, pickDeps({ supported: true, path: "D:\\Picked\\Folder", cancelled: false }));
    await P("/api/projects/pick-folder", {}, pickDeps({ supported: true, path: "", cancelled: true }));
    await P("/api/projects/pick-python", { initialDir: "C:\\Python\\python.exe" }, pickDeps(null, { supported: true, path: "C:\\Py\\python.exe", cancelled: false }));
    await P("/api/projects/pick-python", {}, pickDeps(null, { supported: true, path: "", cancelled: false, error: "That is not the Python program (python.exe, python3.exe or py.exe)." }));
    await P("/api/projects/pick-folder", {}, pickDeps({ supported: false, path: "", cancelled: false }));
    check("projects: pick-folder / pick-python answer { ok, path } or { ok: false, canceled }, start at the nearest existing folder, and pass refusals on",
      gotP[0][1].ok === true && gotP[0][1].path === "D:\\Picked\\Folder" && picked[0][0] === "folder" && picked[0][1] === tmp
      && gotP[1][1].ok === false && gotP[1][1].canceled === true && gotP[2][1].ok === true && gotP[2][1].path === "C:\\Py\\python.exe" && picked[2][0] === "python"
      && gotP[3][1].ok === false && /not the Python program/.test(gotP[3][1].error) && gotP[4][1].supported === false, JSON.stringify({ gotP, picked }));
    const gotG = [];
    await projectsRoute({ method: "GET" }, new URL("http://127.0.0.1/api/projects"), (c, b) => gotG.push(b), pickDeps(null, null));
    check("projects: GET /api/projects says where new folders are suggested (beside the Demo's root; Documents\\VitreumProjects on other installs) and whether a picker exists", gotG[0].suggestedBaseDir === (isHouse(CONFIG) ? W.dirname(DEMO) : W.join(os.homedir(), "Documents", "VitreumProjects")) && typeof gotG[0].canBrowse === "boolean", JSON.stringify(gotG[0]).slice(0, 300));
    const modal = PAGE.slice(PAGE.indexOf('id="newProjModal"'), PAGE.indexOf("</footer>", PAGE.indexOf('id="newProjModal"')));
    check("projects page: Browse… sits beside Root folder and Python executable in #newProjModal, and the note says a new folder is created",
      /<input id="npRoot"[^>]*><button type="button" class="sbtn npbrowse" id="npRootB" data-i18n="wiz\.browse">Browse…<\/button>/.test(modal) && /<input id="npPy"[^>]*><button type="button" class="sbtn npbrowse" id="npPyB" data-i18n="wiz\.browse">Browse…<\/button>/.test(modal)
      && /Created automatically if it doesn't exist yet/.test(modal) && /api\("\/api\/projects\/pick-folder"|"\/api\/projects\/pick-folder"/.test(PAGE) && /npRootTouched = true/.test(PAGE), "");

    // ---- switching: the fence and every path follow ----
    const p = switchProject(made.id);
    check("projects: switching moves Sessions, Shelf, Archive and AGENTS.md into the project's own folder", activeProject() === p && p.sessionsDir === W.join(dir, "Sessions")
      && summaryPath("t1") === W.join(dir, "Shelf", "20_session_t1.md") && p.archiveDir === W.join(dir, "Archive") && p.agentsFile === W.join(dir, "AGENTS.md")
      && projectPageVars().desk === false && keeperOptsFor().shelfDir === W.join(dir, "Shelf"), JSON.stringify(p));
    check("projects: the project's system prompt names it and not the Demo", /Self Test Proj/.test(systemPrompt("build", "R")) && !/D:\\Demo|companions/.test(systemPrompt("build", "R")), "");
    for (const f of [W.join(work, "a.py"), "a.py", "src/b.py", W.join(work, "notes.md")])
      check(`projects: in the project, write allowed: ${f}`, !blockedBy(f, { write: true }), blockedBy(f, { write: true }));
    check("projects: a relative path lands in the project's root", fence("src/b.py", { write: true }) === W.join(work, "src", "b.py"), fence("src/b.py", { write: true }));
    for (const f of [W.join(work, "run.bat"), W.join(work, "x.ps1"), W.join(work, "x.exe"), W.join(work, "x.cmd"), W.join(work, "x.mjs")])
      check(`projects: in the project, write refused: ${f}`, !!blockedBy(f, { write: true }), "write was allowed");
    for (const f of ["D:\\Demo\\Program\\home.mjs", "D:\\Demo\\Program", "D:\\Demo\\Workshop\\workshop_lead.mjs", "D:\\Demo\\Workshop\\AGENTS.md", "D:\\Demo\\LOGBOOK.md",
      "D:\\Demo\\Alice\\Desk\\anchor.md", W.join(dir, "Sessions", "x.json"), W.join(dir, "project.json"), "..\\meta\\x.md", W.join(work, "diary.md"), W.join(tmp, "x.md")])
      check(`projects: in the project, read and write blocked: ${f}`, !!blockedBy(f) && !!blockedBy(f, { write: true }), "was allowed");

    // ---- the tools in the project: writes with the Python check, the archive, the refusals ----
    const ctx = { mode: "build", allowDesk: false, archives: [], changed: new Set(), snapshot: null };
    const probe = await checkPythonSyntax(W.join(work, "none.py"), PY);
    const havePy = !probe.unavailable;
    const w1 = await runTool("write_file", { path: W.join(work, "good.py"), content: "x = 1\n" }, ctx);
    check("projects: write_file creates a .py file inside the project", w1.ok === true && existsSync(W.join(work, "good.py")), w1.content);
    const e1 = await runTool("edit_file", { path: "good.py", old_text: "x = 1", new_text: "x = 2" }, ctx);
    check("projects: edit_file archives the old copy in the project's own Archive", e1.ok === true && ctx.archives.length === 1 && ctx.archives[0].archive.toLowerCase().startsWith(W.join(dir, "Archive").toLowerCase() + "\\")
      && readFileSync(ctx.archives[0].archive, "utf8") === "x = 1\n", ctx.archives[0]?.archive || e1.content);
    for (const [name, args] of [["write_file", { path: W.join(work, "run.bat"), content: "echo" }], ["write_file", { path: "D:\\Demo\\Workshop\\x.md", content: "x" }],
      ["read_file", { path: "D:\\Demo\\Program\\home.mjs" }], ["list_dir", { path: "D:\\Demo\\Workshop" }]])
      check(`projects: the tools refuse ${name} ${args.path}`, (await runTool(name, args, ctx)).blocked === true, "not blocked");
    check("projects: run_suite (the Demo's suites) is refused in a project", (await runTool("run_suite", {}, ctx)).usageError === true, "");

    if (!havePy) check(`python: not available here (${probe.out}); the Python checks are skipped`, true, "");
    else {
      // ---- Python: the syntax check and run_test ----
      writeFileSync(W.join(work, "ok.py"), "def f(x):\n    return x + 1\n");
      writeFileSync(W.join(work, "broken.py"), "def f(:\n    return\n");
      const ok = await checkPythonSyntax(W.join(work, "ok.py"), PY), badR = await checkPythonSyntax(W.join(work, "broken.py"), PY);
      check("python: py_compile passes valid code and fails invalid code (no __pycache__ left in the project)", ok.ok && !badR.ok && /SyntaxError|invalid syntax/i.test(badR.out) && !existsSync(W.join(work, "__pycache__")), `${ok.out} | ${badR.out}`);
      const wb = await runTool("write_file", { path: W.join(work, "new_bad.py"), content: "def g(:\n" }, ctx);
      check("python: write_file refuses a new .py file that does not compile (nothing created)", wb.ok === false && !existsSync(W.join(work, "new_bad.py")), wb.content);
      const eb = await runTool("edit_file", { path: "good.py", old_text: "x = 2", new_text: "x = (" }, ctx);
      check("python: edit_file rolls a .py edit back when it does not compile", eb.ok === false && readFileSync(W.join(work, "good.py"), "utf8") === "x = 2\n", eb.content);
      writeFileSync(W.join(work, "st.py"), "import sys\nif '--self-test' in sys.argv:\n    print('PASS  py self-test')\n    sys.exit(0)\nif '--list-devices' in sys.argv:\n    print('devices: none')\n    sys.exit(0)\nsys.exit(3)\n");
      writeFileSync(W.join(work, "test_one.py"), "import unittest\n\nclass T(unittest.TestCase):\n    def test_sum(self):\n        self.assertEqual(1 + 1, 2)\n");
      const r1 = await runPythonTest(W.join(work, "st.py"), "self-test", p, { timeoutMs: 30000 });
      const r2 = await runPythonTest("st.py", "list-devices", p, { timeoutMs: 30000 });
      const r3 = await runPythonTest("test_one.py", "unittest", p, { timeoutMs: 30000 });
      check("python: runPythonTest runs --self-test, --list-devices and -m unittest in the project's root", r1.code === 0 && /PASS {2}py self-test/.test(r1.out) && r2.code === 0 && /devices: none/.test(r2.out)
        && r3.code === 0 && /OK/.test(r3.out) && JSON.stringify(r1.args) === JSON.stringify([W.join(work, "st.py"), "--self-test"]), `${r1.code} ${r2.code} ${r3.code} ${r3.out.slice(-200)}`);
      writeFileSync(W.join(meta, "outside.py"), "print(1)\n");
      check("python: runPythonTest refuses another mode, a file outside the root, a Demo file, a non-.py file, and the Demo project",
        await rejects(() => runPythonTest("st.py", "shell", p), PythonTestError) && await rejects(() => runPythonTest(W.join(meta, "outside.py"), "self-test", p), FenceError)
        && await rejects(() => runPythonTest("D:\\Demo\\Program\\x.py", "self-test", p), FenceError) && await rejects(() => runPythonTest("notes.md", "self-test", p), Error)
        && await rejects(() => runPythonTest("st.py", "self-test", HOUSE_PROJECT), PythonTestError), "");
      const t1 = await runTool("run_test", { command_or_test_file: "python st.py --self-test" }, ctx);
      check("python: run_test runs one .py test in the project", t1.ok === true && t1.test?.sandboxed === false && /1\/1 passed/.test(t1.content), t1.content);
      const refusedCmds = ["python st.py --evil", "python st.py && del x", "python -c print(1)", "st.py --self-test extra", "cmd /c st.py", "node D:\\Demo\\Program\\tests\\request-tests.mjs"];
      const outs = [];
      for (const c of refusedCmds) outs.push((await runTool("run_test", { command_or_test_file: c }, ctx)).usageError === true);
      check("python: run_test refuses anything but the three forms", outs.every(Boolean) && parsePythonCommand("python -m unittest a.py").mode === "unittest" && !!parsePythonCommand("-m pip install x").error, JSON.stringify(outs));
    }
    switchProject(second.id);
    check("python: with testMode none, run_test runs no Python", (await runTool("run_test", { command_or_test_file: "python st.py --self-test" }, ctx)).usageError === true, "");

    // ---- the routes ----
    const got = [];
    const json = (code, body) => got.push([code, body]);
    let restarted = 0, probed = 0;
    const deps = (busy) => ({ busy: () => busy, restartKeeper: () => { restarted++; }, probe: async () => { probed++; }, readBody: async (req) => req.body });
    const U = (pth) => new URL(`http://127.0.0.1${pth}`);
    await projectsRoute({ method: "GET" }, U("/api/projects"), json, deps(false));
    await projectsRoute({ method: "POST", body: JSON.stringify({ id: "demo" }) }, U("/api/projects/switch"), json, deps(true));
    await projectsRoute({ method: "POST", body: JSON.stringify({ id: made.id }) }, U("/api/projects/switch"), json, deps(false));
    await projectsRoute({ method: "POST", body: JSON.stringify({ id: "broken" }) }, U("/api/projects/switch"), json, deps(false));
    await projectsRoute({ method: "POST", body: JSON.stringify({ name: "Via Route", root: "D:\\Demo\\Program" }) }, U("/api/projects/create"), json, deps(false));
    check("projects: GET /api/projects; switch is 409 while busy, then switches (keeper restarted, sandbox probed); a broken project or a bad root is a 400",
      got[0][0] === 200 && got[0][1].activeId === second.id && got[0][1].sessionsDir === W.join(meta, second.id, "Sessions") && got[1][0] === 409
      && got[2][0] === 200 && got[2][1].active.id === made.id && got[2][1].sessionsDir === W.join(dir, "Sessions") && restarted === 1 && probed === 1
      && got[3][0] === 400 && got[4][0] === 400 && activeProject().id === made.id, JSON.stringify(got.map((g) => g[0])));
    got.length = 0;
    await projectsRoute({ method: "POST", body: JSON.stringify({ id: "demo" }) }, U("/api/projects/switch"), json, deps(false));
    check("projects: switching back to the Demo over the route (its Sessions\\ path comes back)", got[0][0] === 200 && got[0][1].active.id === "demo" && got[0][1].sessionsDir === SESSIONS && restarted === 2, JSON.stringify(got));

    // ---- updateProject: a new display name and new rules; the id, the folder and the root stay; the live fence follows ----
    check("projects: update refuses the Demo, an unknown setting, and never-written paths outside the root", refused(() => updateProject("demo", { name: "x" }))
      && refused(() => updateProject(made.id, { root: "D:\\Elsewhere" })) && refused(() => updateProject(made.id, { noWrite: ["..\\outside"] }))
      && refused(() => updateProject(made.id, { protect: ["C:\\Windows\\x"] })) && refused(() => updateProject(made.id, { pythonExe: "cmd.exe" })), "");
    switchProject(made.id);
    const beforeWrite = !blockedBy(W.join(work, "a.py"), { write: true });
    const up = updateProject(made.id, { name: "Renamed Proj", writeExt: [".md", ".txt", ".bat"], testMode: "none", noWrite: ["locked"], protect: [W.join(work, "vendor")] });
    const pj2 = JSON.parse(readFileSync(W.join(dir, "project.json"), "utf8"));
    check("projects: update renames (same id and folder), strips .bat, backs up project.json, and rebuilds the live fence at once", beforeWrite && up.id === made.id && up.reloaded === true
      && activeProject().name === "Renamed Proj" && pj2.name === "Renamed Proj" && pj2.root === work && JSON.stringify(pj2.writeExt) === '[".md",".txt"]' && up.dropped.join() === ".bat"
      && JSON.stringify(pj2.noWrite) === '["locked"]' && JSON.stringify(pj2.protect) === '["vendor"]' && existsSync(W.join(dir, "project.bak.json")) && !existsSync(W.join(meta, "renamed-proj")), JSON.stringify(up));
    check("projects: the updated fence is live: .py no longer written, .md still is, noWrite and protect paths refused", !!blockedBy(W.join(work, "a.py"), { write: true })
      && !blockedBy(W.join(work, "notes.md"), { write: true }) && !!blockedBy(W.join(work, "locked", "x.md"), { write: true }) && !!blockedBy("vendor/y.md", { write: true })
      && !blockedBy(W.join(work, "locked", "x.md")), "");
    // ---- /api/rules follows the active project; the Demo's Workshop\AGENTS.md is not changed ----
    const houseRules = existsSync(W.join(WORKSHOP, "AGENTS.md")) ? readFileSync(W.join(WORKSHOP, "AGENTS.md")) : null;
    const gotR = [], jsonR = (c, b) => gotR.push([c, b]);
    await settingsRoute({ method: "GET" }, new URL("http://127.0.0.1/api/rules"), jsonR, async () => []);
    await settingsRoute(Object.assign(Readable.from([Buffer.from(JSON.stringify({ text: "# project rules\nbe careful\n" }))]), { method: "PUT" }), new URL("http://127.0.0.1/api/rules"), jsonR, async () => []);
    const houseAfter = existsSync(W.join(WORKSHOP, "AGENTS.md")) ? readFileSync(W.join(WORKSHOP, "AGENTS.md")) : null;
    check("projects: /api/rules reads and writes the active project's AGENTS.md (and says whose), never Workshop\\AGENTS.md", gotR[0][0] === 200 && gotR[0][1].projectId === made.id
      && gotR[0][1].projectName === "Renamed Proj" && /project rules/.test(gotR[0][1].text) && gotR[1][0] === 200 && gotR[1][1].projectId === made.id
      && readFileSync(W.join(dir, "AGENTS.md"), "utf8") === "# project rules\nbe careful\n" && existsSync(W.join(dir, "AGENTS.bak.md"))
      && (houseRules === null ? houseAfter === null : !!houseAfter && houseRules.equals(houseAfter)), JSON.stringify(gotR).slice(0, 300));
    // ---- removeProject: the records move into an archive (a throwaway one here); the code folder stays exactly as it was ----
    const codeBefore = JSON.stringify(readdirSync(work).sort()) + readFileSync(W.join(work, "good.py"), "utf8"), arch = W.join(tmp, "arch");
    const gotX = [], jsonX = (c, b) => gotX.push([c, b]);
    let restartedX = 0;
    const xDeps = (busy) => ({ busy: () => busy, restartKeeper: () => { restartedX++; }, probe: async () => {}, readBody: async (req) => req.body, archiveRoot: arch });
    const X = (body, busy) => projectsRoute({ method: "POST", body: JSON.stringify(body) }, new URL("http://127.0.0.1/api/projects/remove"), jsonX, xDeps(busy));
    await X({ id: made.id }, true);
    await X({ id: "demo" }, false);
    await X({ id: made.id }, false);
    const archivedTo = gotX[2] && gotX[2][1].archivedTo, dayStamp = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    check("projects: remove is 409 while a task runs, refuses the Demo, and the active project hands back to the Demo first", gotX[0][0] === 409 && gotX[1][0] === 400
      && gotX[2][0] === 200 && gotX[2][1].activeId === "demo" && activeProject().id === "demo" && restartedX === 1 && gotX[2][1].sessionsDir === SESSIONS, JSON.stringify(gotX).slice(0, 400));
    check("projects: remove moves Workshop\\Projects\\<id>\\ whole into <archive>\\<date>-removed-project-<id>\\ and leaves the code folder untouched",
      !!archivedTo && archivedTo === W.join(arch, `${dayStamp(new Date())}-removed-project-${made.id}`) && !existsSync(dir) && existsSync(W.join(archivedTo, "project.json"))
      && existsSync(W.join(archivedTo, "AGENTS.bak.md")) && existsSync(work) && JSON.stringify(readdirSync(work).sort()) + readFileSync(W.join(work, "good.py"), "utf8") === codeBefore
      && !listProjects().some((x) => x.id === made.id), archivedTo);
    const again = createProject({ name: "Self Test Proj", root: work }), r2 = removeProject(again.id, { archiveRoot: arch });
    const r3 = removeProject(fp.id);                                                // no archive given: beside the throwaway projects folder
    check("projects: a second removal of the same id gets -2; with no archive given, a test's projects folder never reaches the real Archive",
      again.id === made.id && r2.archivedTo === `${archivedTo}-2` && r3.archivedTo.toLowerCase().startsWith(W.join(tmp, "removed-projects").toLowerCase() + "\\") && existsSync(fresh)
      && !(existsSync(ARCHIVE) ? readdirSync(ARCHIVE) : []).some((n) => /removed-project-(self-test-proj|fresh-root)/.test(n)), JSON.stringify([r2, r3]));
    check("projects page: the Library has Rename and Remove…, Settings → Safety has the project's own panel, and the page calls update and remove",
      /id="libRenProj" disabled data-i18n="shelf\.rename">Rename<\/button><button type="button" id="libRemProj" disabled data-i18n="lib\.remProj">Remove…<\/button>/.test(PAGE) && /<div id="aProjSafety" hidden><\/div>/.test(PAGE)
      && /"\/api\/projects\/update"/.test(PAGE) && /"\/api\/projects\/remove"/.test(PAGE) && /t\("proj\.remDetail", \{ root: p\.root, house: projHouseName\(\) \}\)/.test(PAGE) && /Its code folder on disk is NOT touched/.test(EN["proj.remDetail"])
      && /t\("proj\.sBanner", \{ name: "\\u0001" \}\)/.test(PAGE) && EN["proj.sBanner"] === "Safety harness for: {name} — changes apply immediately without restarting" && /projRulesNote\(j\)/.test(PAGE) && /projSafetySave\(true\)/.test(PAGE), "");
    if (more) await more(check, { tmp, meta });                                     // more checks in this throwaway folder (cleared below)
  } finally {
    switchProject("demo");
    setProjectsDir(before);
    // the junction into Workshop goes first, as a link on its own (never followed); only once it is gone is the temp folder cleared
    const jx = W.join(tmp, "jx");
    let linkGone = true;
    try { lstatSync(jx); try { unlinkSync(jx); } catch {} try { lstatSync(jx); linkGone = false; } catch {} } catch {}
    if (linkGone) { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
  }
  // ---- back on the Demo: its fence and paths ----
  check("projects: back on the Demo, its fence and paths are restored", activeProject() === HOUSE_PROJECT && activeProject().sessionsDir === SESSIONS
    && !blockedBy("D:\\Demo\\Program\\home.mjs") && !blockedBy("D:\\Demo\\Program\\home.mjs", { write: true }) && !!blockedBy(W.join(tmp, "work", "a.py"))
    && !!blockedBy("D:\\Demo\\Program\\x.py", { write: true }) && summaryPath("t1") === "D:\\Demo\\Workshop\\Shelf\\20_session_t1.md", activeProject().id);
  check("projects: the throwaway folder is gone", !existsSync(tmp), tmp);
}

export { projectsTests };
