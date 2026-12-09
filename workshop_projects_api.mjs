// workshop_projects_api.mjs — the page's routes for Multi-Project Workspaces (Dec 7, 2026). Part of the Workshop Lead.
//   GET  /api/projects          { activeId, projects: [...] } (the Demo first; a project whose file breaks a rule shows ok: false)
//   POST /api/projects/switch   { id } -> { ok, active }. 409 while a task (or a benchmark, swap or engine update) runs.
//                               Switches the fence and every path, lets go of the librarian, restarts the memory keeper on
//                               the project's folders and checks the test sandbox again. llama-server is never restarted.
//   POST /api/projects/create   { name, root, writeExt, pythonExe, testMode } -> { ok, project }: Workshop\Projects\<slug>\
//                               with project.json, Shelf\, Sessions\, Archive\, Logbooks\ and a starter AGENTS.md; a root
//                               folder that is not there yet is made, after every check passed (Dec 7, 2026)
//   POST /api/projects/pick-folder  { initialDir? } -> the computer's folder picker: { ok, path } | { ok: false, canceled }
//   POST /api/projects/pick-python  { initialDir? } -> its file picker for python*.exe: { ok, path } | { ok: false, canceled }
//   POST /api/projects/update   { id, name?, writeExt?, testMode?, pythonExe?, noWrite?, protect? } -> { ok, project, activeId }:
//                               checked like a new project; the active one's fence changes at once (no restart)
//   POST /api/projects/remove   { id } -> { ok, activeId, archivedTo }: 409 while a task runs; the active one hands back to
//                               the Demo first; Workshop\Projects\<id>\ moves into the Archive; the code folder is not touched
// GET also says suggestedBaseDir (where new project folders are suggested) and canBrowse (a picker exists on this PC).
// Every route sits behind the server's page-token check, like every /api/ route.
import { ProjectError, activeProject, createProject, listProjects, projectView, removeProject, switchProject, updateProject } from "./workshop_projects.mjs";
import { resetLib } from "./workshop_helpers.mjs";
import { detectedPython } from "./workshop_projects.mjs";
import { probeSandbox } from "./workshop_tools.mjs";
import { syncHouseDomainLogs } from "./workshop_memory_keeper.mjs";
import { CONFIG, FENCE } from "./workshop_config.mjs";
import { isHouse } from "./workshop_prompt_generic.mjs";
import { BrowseError, browse, browsePython, canBrowse } from "./workshop_wizard_browse.mjs";
import { DEMO, W } from "./workshop_consts.mjs";
import { existsSync, statSync } from "node:fs";
import os from "node:os";

// the memory keeper's folders for a project ({} for the Demo: its defaults, exactly as before)
function keeperOptsFor(p = activeProject()) {
  if (p.isHouse) return {};
  return { workshopDir: p.dataDir, workshopFwd: p.memConfig.base, shelfDir: p.shelfDir, archiveRoot: p.archiveDir, syncLogs: () => syncHouseDomainLogs(p.dataDir, p.shelfDir) };
}
// the New Project window says whose programs stay off-limits: the owner's name from the settings, when one is set. No
// example names or paths are written in the code; the page's placeholders are neutral ("My App", <suggested folder>\my-app),
// and its Python box is filled from detectedPython
const NP_HINTS = CONFIG.ownerName ? Object.freeze({ owner: CONFIG.ownerName }) : null;
// the page's words that change with the project (the Demo: only the owner's name above, its other words as before)
function projectPageVars(p = activeProject()) {
  const hints = NP_HINTS ? { npHints: NP_HINTS } : {};
  if (p.isHouse) return hints;
  return { ...hints, desk: false, houseDesk: FENCE.companions.size > 0, deletedThreads: p.deletedDir, project: { id: p.id, name: p.name, root: p.root } };
}

// where the New Project window suggests new folders: beside the Demo's own root (A:\ for D:\Demo), or Documents\VitreumProjects
// on any other install. Only a suggestion: the folder is checked like any root when the project is created.
const suggestedBaseDir = () => (isHouse(CONFIG) ? W.dirname(DEMO) : W.join(os.homedir(), "Documents", "VitreumProjects"));
// the nearest folder that exists on the way up from a typed path (where a picker opens), or ""
function nearestDir(p) {
  if (typeof p !== "string" || !/^[A-Za-z]:\\/.test(p.trim().replace(/\//g, "\\")) || /[\u0000-\u001f"]/.test(p) || p.length > 400) return "";
  let d = W.normalize(p.trim().replace(/\//g, "\\"));
  for (let i = 0; i < 40; i++) { try { if (existsSync(d) && statSync(d).isDirectory()) return d; } catch {} const up = W.dirname(d); if (up === d) return ""; d = up; }
  return "";
}
// a picker's answer as the page wants it: { ok: true, path } | { ok: false, canceled: true } | { ok: false, supported: false } | { ok: false, error }
const pickReply = (r) => (!r.supported ? { ok: false, supported: false } : r.error ? { ok: false, error: r.error } : r.cancelled || !r.path ? { ok: false, canceled: true } : { ok: true, path: r.path });

// deps: { busy(), restartKeeper(), readBody(req, max), probe(), browse(kind, dir), browsePython(dir), archiveRoot } — the self-test passes
// made-up ones (it never opens a real picker window)
async function projectsRoute(req, u, json, deps) {
  if (!u.pathname.startsWith("/api/projects")) return false;
  const probe = deps.probe || probeSandbox;
  if (req.method === "GET" && u.pathname === "/api/projects") {
    json(200, { activeId: activeProject().id, sessionsDir: activeProject().sessionsDir, suggestedBaseDir: suggestedBaseDir(), canBrowse: canBrowse(), detectedPython: detectedPython(), projects: listProjects() }); return true;
  }
  // New Project → Browse…: the computer's own picker (workshop_wizard_browse.mjs, one at a time); the page only gets a path back,
  // which is checked like any typed one when the project is created
  if (req.method === "POST" && (u.pathname === "/api/projects/pick-folder" || u.pathname === "/api/projects/pick-python")) {
    let b = {};
    try { b = JSON.parse((await deps.readBody(req, 4096)) || "{}") || {}; } catch { json(400, { error: "bad request" }); return true; }
    try {
      if (u.pathname.endsWith("/pick-folder")) json(200, pickReply(await (deps.browse || browse)("folder", nearestDir(b.initialDir) || nearestDir(suggestedBaseDir()))));
      else json(200, pickReply(await (deps.browsePython || browsePython)(nearestDir(typeof b.initialDir === "string" ? W.dirname(b.initialDir) : ""))));
    } catch (e) { json(e instanceof BrowseError ? e.status : 500, { ok: false, error: e.message }); }
    return true;
  }
  // Rename / Settings → Safety for a project (update), and Remove (its records move into the Archive; its code folder stays)
  if (req.method === "POST" && (u.pathname === "/api/projects/update" || u.pathname === "/api/projects/remove")) {
    const isRemove = u.pathname.endsWith("/remove");
    let b;
    try { b = JSON.parse(await deps.readBody(req, 65536)); } catch { json(400, { error: "bad request" }); return true; }
    if (!b || typeof b !== "object" || Array.isArray(b)) { json(400, { error: "bad request" }); return true; }
    const id = String(b.id || "");
    if (deps.busy() && (isRemove || id === activeProject().id)) { json(409, { error: `A task is running right now; ${isRemove ? "remove" : "change"} the project when it is done.` }); return true; }
    try {
      if (!isRemove) {
        const { id: _id, ...patch } = b, r = updateProject(id, patch);
        if (r.reloaded) { resetLib(); await probe(); }                            // same folders: the memory keeper keeps going
        json(200, { ok: true, project: r, activeId: activeProject().id });
      } else {
        if (id !== "demo" && activeProject().id === id) { switchProject("demo"); resetLib(); try { deps.restartKeeper(); } catch {} await probe(); }
        const r = removeProject(id, deps.archiveRoot ? { archiveRoot: deps.archiveRoot } : {});
        json(200, { ok: true, activeId: r.activeId, archivedTo: r.archivedTo, sessionsDir: activeProject().sessionsDir });
      }
    } catch (e) { json(e instanceof ProjectError ? 400 : 500, { error: e.message }); }
    return true;
  }
  if (req.method === "POST" && (u.pathname === "/api/projects/switch" || u.pathname === "/api/projects/create")) {
    const isSwitch = u.pathname.endsWith("/switch");
    if (isSwitch && deps.busy()) { json(409, { error: "A task is running right now; stop it (or wait for it to finish) before switching projects." }); return true; }
    let b;
    try { b = JSON.parse(await deps.readBody(req, 65536)); } catch { json(400, { error: "bad request" }); return true; }
    if (!b || typeof b !== "object" || Array.isArray(b)) { json(400, { error: "bad request" }); return true; }
    try {
      if (!isSwitch) { json(200, { ok: true, project: createProject(b) }); return true; }
      if (deps.busy()) { json(409, { error: "A task started meanwhile; switch again when it is done." }); return true; }
      const before = activeProject().id, now = switchProject(String(b.id || ""));
      if (now.id !== before) {
        resetLib();
        try { deps.restartKeeper(); } catch {}
        await probe();
      }
      json(200, { ok: true, active: projectView(now), sessionsDir: now.sessionsDir });
    } catch (e) { json(e instanceof ProjectError ? 400 : 500, { error: e.message }); }
    return true;
  }
  json(404, { error: "not found" });
  return true;
}

export { keeperOptsFor, projectPageVars, projectsRoute };
