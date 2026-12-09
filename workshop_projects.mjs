// workshop_projects.mjs — Multi-Project Workspaces, the backend (Dec 7, 2026). Part of the Workshop Lead.
// - "demo" is built in and always there: the Demo's own folders (Workshop\Shelf, Workshop\Sessions, Archive\,
//   Workshop\AGENTS.md, Logbooks\) and the fence from workshop_config.json, exactly as before. The Lead starts on it.
// - Every other project lives in Workshop\Projects\<slug>\ (project.json, Shelf\, Sessions\, Archive\, Logbooks\, AGENTS.md)
//   and works on one folder of the computer, its root. Its fence opens that root and nothing else: never Program\,
//   never Workshop\ (its own Projects\<slug>\ records included: the Lead reads and writes those itself), never a
//   companion's room, and never .bat/.ps1/.cmd/.exe/.dll/.vbs/.msi and the like.
// - project.json is written here only (POST /api/projects/create). The tools can't reach Workshop\Projects\ (the Demo
//   fence closes it), and every project file is checked again each time it is loaded, so an edit by hand that breaks
//   a rule leaves that project unusable instead of opening something.
// - Switching is in memory only (no restart; the Lead always starts on "demo"). The fence switches with it.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { ARCHIVE, DEMO, PROGRAM, SESSIONS, W, WORKSHOP, WORKSHOP_FWD, WORKSHOP_MEM } from "./workshop_consts.mjs";
import { CONFIG, DEFAULT_WRITE_EXT, FENCE } from "./workshop_config.mjs";
import { FenceError, HOUSE_FENCE, makeFence, setActiveFence } from "./workshop_fence.mjs";

class ProjectError extends Error {}
const bad = (why) => { throw new ProjectError(why); };
const low = (s) => String(s).toLowerCase();
const under = (p, pre) => { const a = low(p), b = low(pre); return a === b || a.startsWith(b + "\\"); };
const words = (seg) => low(seg).split(/[^a-z0-9]+/).filter(Boolean);

// extensions a project can never write, whatever its settings say (the Demo's own fence says the same for .bat/.ps1)
const BLOCKED_EXT = new Set([".bat", ".ps1", ".cmd", ".exe", ".dll", ".vbs", ".msi", ".com", ".scr", ".lnk", ".reg", ".psm1", ".psd1", ".wsf", ".hta", ".cpl", ".msc"]);
const TEST_MODES = ["none", "python"];
const PROJECT_WRITE_EXT = [...DEFAULT_WRITE_EXT, ".py"];
// where Python is on this PC, when a project turns Python tests on without naming one (Dec 7, 2026): workshop_python_test.mjs
// hands in detectPythonExe() when it loads; the self-test hands in a made-up one. "" = none found, then plain "python".
let PY_DETECTOR = () => "";
const setPythonDetector = (fn) => { const before = PY_DETECTOR; PY_DETECTOR = typeof fn === "function" ? fn : () => ""; return before; };
const detectedPython = () => { try { return String(PY_DETECTOR() || ""); } catch { return ""; } };
const withPython = (raw) => (raw.testMode === "python" && (raw.pythonExe === undefined || raw.pythonExe === null || raw.pythonExe === "") ? { ...raw, pythonExe: detectedPython() || "python" } : raw);
let PROJECTS_DIR = W.join(WORKSHOP, "Projects");

// ---- the built-in Demo project: the same paths and the same fence as before ----
const HOUSE_PROJECT = Object.freeze({
  id: "demo", name: CONFIG.workspaceName || "The Demo", isHouse: true, root: DEMO,
  roots: Object.freeze([...FENCE.allowedNames.map((n) => W.join(DEMO, n)), ...FENCE.extraRoots.map((x) => x.path)]),
  writeExt: Object.freeze([...FENCE.writeExt]), pythonExe: "python", testMode: "none",
  dataDir: WORKSHOP, shelfDir: W.join(WORKSHOP, "Shelf"), indexDir: W.join(WORKSHOP, "Index"), sessionsDir: SESSIONS, archiveDir: ARCHIVE,
  deletedDir: W.join(ARCHIVE, "deleted-threads"), logbooksDir: W.join(DEMO, "Logbooks"), agentsFile: W.join(WORKSHOP, "AGENTS.md"), codeDir: PROGRAM,
  fence: HOUSE_FENCE, memConfig: Object.freeze({ base: WORKSHOP_FWD, mem: WORKSHOP_MEM }),
});
let ACTIVE = HOUSE_PROJECT;
const activeProject = () => ACTIVE;

// ---- the checks ----
// where a project's root may never be: the workspace's code and app folders, the Archive, a companion's room, the
// workspace root itself or a folder holding it, the system's folders; and inside the workspace root no folder below it may
// be a private word or a companion's name. A root outside the workspace (another drive or folder) is judged by where it
// is, not by its name, so any ordinary folder can be a project; the fence still closes private words found inside it.
function forbiddenAreas() {
  const env = process.env;
  return [PROGRAM, WORKSHOP, ARCHIVE, ...[...FENCE.companions].map((c) => W.join(DEMO, c)),
    env.SystemRoot || env.windir, env.ProgramFiles, env["ProgramFiles(x86)"], env.ProgramData].filter(Boolean);
}
function rootProblem(p0) {
  const p = String(p0).replace(/\//g, "\\").replace(/\\+$/, "");
  if (/^[A-Za-z]:$/.test(p)) return "it is a whole drive";
  if (under(DEMO, p)) return `it holds ${DEMO} itself`;
  for (const f of forbiddenAreas()) if (under(p, f)) return `it is inside ${f}`;
  if (!under(p, DEMO)) return null;
  const segs = p.split("\\").slice(DEMO.split("\\").filter(Boolean).length);
  for (const s of segs) for (const w of words(s)) {
    if (FENCE.companions.has(w)) return `"${s}" is a companion's name`;
    if (FENCE.privateFolder.has(w)) return `"${s}" is a private folder word (${w})`;
  }
  return null;
}
function checkRoot(root, allowMissing = false) {
  if (typeof root !== "string" || root.length > 240) bad("root must be a full folder path, like D:\\Projects\\my-app");
  const s = root.trim().replace(/\//g, "\\").replace(/\\+$/, "");
  if (!/^[A-Za-z]:\\[^\\]/.test(s) || /[\u0000-\u001f*?"<>|]/.test(s) || s.indexOf(":", 2) >= 0 || s.split("\\").some((x) => x === "." || x === ".." || /[ .]$/.test(x) || /~\d/.test(x)))
    bad(`root must be a full folder path with at least one folder, like D:\\Projects\\my-app (got "${root}")`);
  const abs = W.normalize(s);
  let why = rootProblem(abs);
  if (why) bad(`root ${abs} can't be a project: ${why}.`);
  // a folder that is not there yet (allowMissing: New Project only): its nearest existing parent must be a folder, and the
  // path is checked again through that parent's real path (a junction or link there can't lead into a closed place)
  let base = abs; const rest = [];
  while (!existsSync(base)) { const up = W.dirname(base); if (up === base) bad(`root ${abs}: its drive does not exist.`); rest.unshift(W.basename(base)); base = up; }
  if (!statSync(base).isDirectory()) bad(`root ${abs}: ${base} exists but is a file, not a folder.`);
  if (rest.length && !allowMissing) bad(`root ${abs} is not an existing folder.`);
  let real;
  try { real = W.join(realpathSync.native(base), ...rest).replace(/\\+$/, ""); } catch { bad(`root ${abs} could not be resolved safely.`); }
  why = rootProblem(real);
  if (why) bad(`root ${abs} really points to ${real}, which can't be a project: ${why}.`);
  return rest.length ? { real, missing: true } : real;
}
function cleanExt(list) {
  const src = list === undefined || list === null ? PROJECT_WRITE_EXT : list;
  if (!Array.isArray(src) || src.length > 64) bad("writeExt must be a list of extensions, like [\".py\", \".md\"]");
  const keep = [], dropped = [];
  for (const e of src) {
    if (typeof e !== "string" || !/^\.[a-z0-9]{1,16}$/.test(e)) bad(`writeExt: ${JSON.stringify(e)} is not a lowercase extension like .py`);
    if (BLOCKED_EXT.has(e)) { if (!dropped.includes(e)) dropped.push(e); continue; }
    if (!keep.includes(e)) keep.push(e);
  }
  return { writeExt: keep, dropped };
}
function cleanPython(v) {
  if (v === undefined || v === null || v === "") return "python";
  if (typeof v !== "string" || v.length > 260) bad("pythonExe must be python, python3, py, or a full path to python.exe");
  if (/^(python|python3|py)(\.exe)?$/i.test(v)) return v;
  const s = v.replace(/\//g, "\\");
  if (!/^[A-Za-z]:\\[^\\]/.test(s) || /[\u0000-\u001f*?"<>|]/.test(s) || s.split("\\").some((x) => x === "..") || !/\\(python3?(\.\d+)?|py)\.exe$/i.test(s))
    bad(`pythonExe must be python, python3, py, or a full path ending in python.exe (got "${v}")`);
  if (!existsSync(s) || !statSync(s).isFile()) bad(`pythonExe ${s} does not exist.`);
  if (under(s, PROGRAM) || under(s, WORKSHOP)) bad("pythonExe can't live in the Demo's Program\\ or Workshop\\ folders.");
  return s;
}
function cleanName(v) {
  if (typeof v !== "string" || !v.trim() || v.length > 60 || /[\u0000-\u001f\u007f]/.test(v)) bad("name must be text of 1 to 60 characters");
  return v.trim();
}
// a project's own never-written paths (noWrite, protect; Dec 7, 2026): kept relative to its root, like data\raw; a full
// path is taken only when it is inside the root. Nothing outside the root can be named (the fence closes that anyway).
function cleanInside(list, root, where) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 64) bad(`${where} must be a list of at most 64 paths inside the project`);
  const out = [];
  for (const x of list) {
    if (typeof x !== "string" || !x.trim() || x.length > 240 || /[\u0000-\u001f*?"<>|]/.test(x)) bad(`${where}: ${JSON.stringify(x)} is not a path`);
    let s = x.trim().replace(/\//g, "\\").replace(/\\+$/, "");
    if (/^[A-Za-z]:\\/.test(s)) {
      const abs = W.normalize(s);
      if (!under(abs, root) || low(abs) === low(root)) bad(`${where}: ${abs} is not inside the project (${root})`);
      s = abs.slice(root.length + 1);
    }
    const parts = s.split("\\");
    if (parts.some((q) => !q || q === "." || q === ".." || q.includes(":") || /[ .]$/.test(q) || /~\d/.test(q))) bad(`${where}: "${x}" must be a path inside the project, like data\\raw`);
    if (!out.some((o) => low(o) === low(parts.join("\\")))) out.push(parts.join("\\"));
  }
  return out;
}
// raw settings -> one checked project (throws ProjectError)
function checkProject(raw, allowMissing = false) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("a project is one { … } object");
  const testMode = raw.testMode === undefined || raw.testMode === "" ? "none" : raw.testMode;
  if (!TEST_MODES.includes(testMode)) bad(`testMode must be one of ${TEST_MODES.join(", ")} (got ${JSON.stringify(raw.testMode)})`);
  const { writeExt, dropped } = cleanExt(raw.writeExt);
  const name = cleanName(raw.name), root = checkRoot(raw.root, allowMissing), R = typeof root === "string" ? root : root.real;
  return { name, root, writeExt, dropped, pythonExe: cleanPython(raw.pythonExe), testMode, noWrite: cleanInside(raw.noWrite, R, "noWrite"), protect: cleanInside(raw.protect, R, "protect") };
}

// ---- one project's fence: its root only, the Demo's private words and secret files still closed ----
function projectFence(root, writeExt, locked = []) {                             // locked: noWrite + protect, relative to root
  const rootLow = low(root), depth = rootLow.split("\\").filter(Boolean).length;
  const base = makeFence(Object.freeze({
    root, rootLow, rootDepth: depth, allowed: [], allowedNames: [], app: FENCE.app, appLow: FENCE.appLow, archiveLow: "\u0000",
    notes: [], rootMarkdown: false, noWrite: locked.map((r) => low(W.join(root, r))), noWriteNames: [...locked], secretFiles: FENCE.secretFiles,
    extraRoots: [Object.freeze({ path: root, low: rootLow, depth })], companions: FENCE.companions,
    writeExt: new Set(writeExt), privateFolder: FENCE.privateFolder, privateFile: FENCE.privateFile, owner: FENCE.owner,
  }));
  const no = (why) => { throw new FenceError(why); };
  const guard = (abs, opts = {}) => {                                             // the same rules once more, on every path
    if (!under(abs, root)) no(`${abs} is outside this project (${root}).`);
    for (const f of forbiddenAreas()) if (under(abs, f)) no(`${abs} is inside ${f}, which no project opens.`);
    if (opts.write && BLOCKED_EXT.has(W.extname(low(abs)))) no(`A project never writes ${W.extname(low(abs))} files.`);
  };
  const rules = (abs, opts) => { const r = base.rules(abs, opts); guard(abs, opts); return r; };
  const fence = (p, opts = {}) => { guard(base.lexical(p), opts); const real = base.fence(p, opts); guard(real, opts); return real; };
  const fenceOk = (p, opts) => { try { fence(p, opts); return true; } catch { return false; } };
  return Object.freeze({ lexical: base.lexical, rules, fence, fenceOk, rel: base.rel });
}

// ---- the projects on disk ----
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const metaFile = (id) => W.join(PROJECTS_DIR, id, "project.json");
function projectFrom(id, c) {
  const dir = W.join(PROJECTS_DIR, id), archiveDir = W.join(dir, "Archive");
  return Object.freeze({
    id, name: c.name, isHouse: false, root: c.root, roots: Object.freeze([c.root]), writeExt: Object.freeze([...c.writeExt]), pythonExe: c.pythonExe, testMode: c.testMode,
    noWrite: Object.freeze([...(c.noWrite || [])]), protect: Object.freeze([...(c.protect || [])]),
    dataDir: dir, shelfDir: W.join(dir, "Shelf"), indexDir: W.join(dir, "Index"), sessionsDir: W.join(dir, "Sessions"), archiveDir,
    deletedDir: W.join(archiveDir, "deleted-threads"), logbooksDir: W.join(dir, "Logbooks"), agentsFile: W.join(dir, "AGENTS.md"), codeDir: c.root,
    fence: projectFence(c.root, c.writeExt, [...(c.noWrite || []), ...(c.protect || [])]), memConfig: Object.freeze({ base: dir.replace(/\\/g, "/"), mem: WORKSHOP_MEM }),
  });
}
function loadProject(id) {
  if (typeof id !== "string" || !SLUG.test(id) || id === "demo") bad("That is not a project id.");
  const f = metaFile(id);
  if (!existsSync(f)) bad(`There is no project "${id}".`);
  let raw;
  try { raw = JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch (e) { bad(`${f} is not valid JSON: ${e.message}`); }
  const c = checkProject(raw);
  if (c.dropped.length) bad(`${f} lists extensions a project never writes (${c.dropped.join(" ")}); remove them by hand.`);
  return projectFrom(id, c);
}
const view = (p) => ({ id: p.id, name: p.name, isHouse: p.isHouse, root: p.root, roots: [...p.roots], writeExt: [...p.writeExt], pythonExe: p.pythonExe, testMode: p.testMode,
  shelfDir: p.shelfDir, sessionsDir: p.sessionsDir, archiveDir: p.archiveDir, logbooksDir: p.logbooksDir, agentsFile: p.agentsFile, noWrite: [...(p.noWrite || [])], protect: [...(p.protect || [])] });
function listProjects() {
  const out = [{ ...view(HOUSE_PROJECT), ok: true, active: ACTIVE.id === "demo" }];
  let names = [];
  try { names = readdirSync(PROJECTS_DIR).filter((n) => SLUG.test(n) && n !== "demo").sort(); } catch {}
  for (const id of names) {
    if (!existsSync(metaFile(id))) continue;
    try { out.push({ ...view(loadProject(id)), ok: true, active: ACTIVE.id === id }); }
    catch (e) { out.push({ id, name: id, isHouse: false, ok: false, problem: e.message, active: false }); }
  }
  return out;
}
function slugFor(name) {
  const s = low(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "project";
  const baseSlug = s === "demo" ? "demo-project" : s;
  let id = baseSlug, k = 2;
  while (existsSync(W.join(PROJECTS_DIR, id))) id = `${baseSlug}-${k++}`;
  return id;
}
const STARTER_AGENTS = (name, root) => `# ${name}: project rules\n\nThe Workshop's Coder reads this file at the start of every task in this project.\nThe project's folder: ${root}\n\n- Describe the project, how to run its tests, and anything the Coder must never change.\n`;
// a root that is not there yet is made only after every check passed (on its real path), then checked once more as it is;
// if that last check fails, the empty folder stays (nothing is deleted here) and the error says where it is
function makeRoot(planned) {
  let first;
  try { first = mkdirSync(planned, { recursive: true }); } catch (e) { bad(`root ${planned} could not be created: ${e.message}`); }
  try { return checkRoot(planned); }
  catch (e) { bad(`${e.message}${first ? ` (the empty folder ${first} was made before this showed; nothing was put in it)` : ""}`); }
}
function createProject(input = {}) {
  const c = checkProject(withPython(input && typeof input === "object" ? input : {}), true);
  if (c.root && typeof c.root === "object") c.root = makeRoot(c.root.real);   // { real, missing }: the New Project window's new folder
  const id = slugFor(c.name), dir = W.join(PROJECTS_DIR, id);
  for (const sub of ["Shelf", "Sessions", "Archive", "Logbooks"]) mkdirSync(W.join(dir, sub), { recursive: true });
  const meta = { v: 1, id, name: c.name, root: c.root, writeExt: c.writeExt, pythonExe: c.pythonExe, testMode: c.testMode, noWrite: c.noWrite, protect: c.protect, created: new Date().toISOString() };
  const f = metaFile(id), tmp = f + ".tmp";
  writeFileSync(tmp, JSON.stringify(meta, null, 2) + "\n", "utf8"); renameSync(tmp, f);
  const agents = W.join(dir, "AGENTS.md");
  if (!existsSync(agents)) writeFileSync(agents, STARTER_AGENTS(c.name, c.root), "utf8");
  return { ...view(projectFrom(id, c)), dropped: c.dropped };
}
function switchProject(id) {
  const next = id === "demo" ? HOUSE_PROJECT : loadProject(id);
  ACTIVE = next;
  setActiveFence(next.isHouse ? null : next.fence);
  return ACTIVE;
}
// ---- changing a project (Settings → Safety, the Library's Rename; Dec 7, 2026) ----
// Only these settings change; the id, the folder in Workshop\Projects\ and the root stay. Every rail is checked again
// (checkProject), blocked extensions are taken out, project.json is backed up (project.bak.json) and written .tmp ->
// rename, and the active project's fence is rebuilt at once (no restart).
const UPDATABLE = Object.freeze(["name", "writeExt", "testMode", "pythonExe", "noWrite", "protect"]);
function readMeta(id) {
  if (typeof id !== "string" || !SLUG.test(id) || id === "demo") bad("That is not a project id.");
  const f = metaFile(id);
  if (!existsSync(f)) bad(`There is no project "${id}".`);
  try { return JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch (e) { bad(`${f} is not valid JSON: ${e.message}`); }
}
function updateProject(id, patch = {}) {
  if (id === "demo") bad("The Demo's own safety settings live in Settings (workshop_config.json), not in a project.");
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) bad("a change is one { … } object");
  for (const k of Object.keys(patch)) if (!UPDATABLE.includes(k)) bad(`"${k}" can't be changed here (only ${UPDATABLE.join(", ")}); a project's id, folder and root stay as they are`);
  const raw = readMeta(id), next = { ...raw };
  for (const k of UPDATABLE) if (patch[k] !== undefined) next[k] = patch[k];
  const c = checkProject(withPython(next));
  const meta = { ...raw, name: c.name, root: c.root, writeExt: c.writeExt, pythonExe: c.pythonExe, testMode: c.testMode, noWrite: c.noWrite, protect: c.protect, updated: new Date().toISOString() };
  const f = metaFile(id), tmp = f + ".tmp";
  copyFileSync(f, W.join(PROJECTS_DIR, id, "project.bak.json"));
  writeFileSync(tmp, JSON.stringify(meta, null, 2) + "\n", "utf8"); renameSync(tmp, f);
  const reloaded = ACTIVE.id === id;
  if (reloaded) switchProject(id);                                                // the live fence follows at once
  return { ...view(reloaded ? ACTIVE : projectFrom(id, c)), dropped: c.dropped, reloaded };
}
// ---- removing a project: nothing is deleted. Its records (Workshop\Projects\<id>\: settings, threads, Shelf, backups) move
// into <Archive>\<date>-removed-project-<id>\ with one rename on the same drive (never a copy and a delete); its root
// folder, the code itself, is never touched. The active project goes back to the Demo first. A self-test pointing the
// projects folder elsewhere (setProjectsDir) never reaches the real Archive: its removals go beside that folder.
const REAL_PROJECTS_DIR = W.join(WORKSHOP, "Projects");
const removedArchiveDefault = () => (low(PROJECTS_DIR) === low(REAL_PROJECTS_DIR) ? ARCHIVE : W.join(W.dirname(PROJECTS_DIR), "removed-projects"));
const two = (n) => String(n).padStart(2, "0");
function removeProject(id, { archiveRoot = removedArchiveDefault(), now = new Date() } = {}) {
  if (id === "demo") bad("The Demo itself can't be removed.");
  if (typeof id !== "string" || !SLUG.test(id)) bad("That is not a project id.");
  const dir = W.join(PROJECTS_DIR, id);
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink() || !statSync(dir).isDirectory()) bad(`There is no project folder "${id}" to move.`);
  mkdirSync(archiveRoot, { recursive: true });
  const from = realpathSync.native(dir), into = realpathSync.native(archiveRoot);
  if (low(W.parse(from).root) !== low(W.parse(into).root)) bad(`${from} and ${into} are on different drives, so the project's records can't be moved there in one step; nothing was moved.`);
  const base = W.join(into, `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-removed-project-${id}`);
  let dest = base, k = 2;
  while (existsSync(dest)) dest = `${base}-${k++}`;
  const switched = ACTIVE.id === id;
  if (switched) switchProject("demo");
  try { renameSync(from, dest); }
  catch (e) { bad(`The project's records could not be moved (${e.code || e.message}); nothing was removed.${e.code === "EXDEV" ? " They are on another drive." : " Close anything using its files and try again."}`); }
  return { activeId: ACTIVE.id, archivedTo: dest, switched };
}
// the self-test points the projects folder at a throwaway one (and puts it back after)
function setProjectsDir(dir) { const before = PROJECTS_DIR; PROJECTS_DIR = dir; return before; }
const projectsDir = () => PROJECTS_DIR;

export { BLOCKED_EXT, HOUSE_PROJECT, ProjectError, TEST_MODES, UPDATABLE, activeProject, checkProject, createProject, detectedPython, listProjects, setPythonDetector, projectFence, projectsDir, removeProject, rootProblem, setProjectsDir, switchProject, updateProject, view as projectView };
