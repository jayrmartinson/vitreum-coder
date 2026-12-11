// workshop_page_script_projects.mjs — the page's own script and markup for Multi-Project Workspaces (Dec 7, 2026).
// - #projBadge (under SANDBOX in the plate) names the active project; a click opens #projPop: every project, the active one
//   marked, and "+ New Project…" at the foot. The Library's header has the same choice (#libProjSelect) and button.
// - Switching: POST /api/projects/switch. 409 (a task is running): a short notice, nothing changes. Done: the pill and the
//   Library's choice follow, the threads are listed again (GET /api/sessions), the Library's "Kept in" path and the
//   "saved in" tips name the project's own Sessions\, and the bench starts clean. The brain is never touched.
// - #newProjModal: POST /api/projects/create, then the switch to it; the server's refusal is shown in the window.
// Words: the language files (proj.*), through data-i18n in the markup and t() in the script. String.raw: no ${…} and no backticks inside.

// the list and the New Project window (they go in with the other windows, before the script)
const PROJECTS_MARKUP = String.raw`<div class="brainpop projpop" id="projPop" role="listbox" tabindex="-1" aria-label="Projects" data-i18n-aria="proj.listAria" hidden></div>
<div class="lib setwin" id="newProjModal" role="dialog" aria-modal="true" aria-labelledby="npTitle" hidden>
  <div class="libpanel setpanel nppanel">
    <header class="libhead"><h2 id="npTitle" data-i18n="proj.newTitle">New project</h2><span class="grow2"></span><button type="button" class="libx" id="npClose" aria-label="Close" data-i18n-aria="set.close">×</button></header>
    <div class="setbody">
      <p class="fnote" data-i18n="proj.npLead">The Coder works only inside this folder.</p>
      <div class="frow"><label for="npName" data-i18n="proj.name">Project name</label><input id="npName" maxlength="60" spellcheck="false" placeholder="My App" data-i18n-ph="proj.namePh"></div>
      <div class="frow"><label for="npRoot" data-i18n="proj.folder">Folder</label><span class="npin"><input id="npRoot" maxlength="240" spellcheck="false" placeholder="Documents\VitreumProjects\my-app"><button type="button" class="sbtn npbrowse" id="npRootB" data-i18n="wiz.browse">Browse…</button></span><span class="fnote" data-i18n="proj.folderNote">Created automatically if it doesn't exist yet.</span></div>
      <details class="npadv" id="npAdv"><summary data-i18n="proj.advanced">Advanced options</summary>
        <div class="frow"><label for="npExt" data-i18n="proj.ext">Allowed file types</label><input id="npExt" spellcheck="false" value=".py, .js, .mjs, .json, .md, .txt, .html, .css"><span class="fnote">Programs and scripts (.bat, .ps1, .cmd, .exe…) always stay with <span id="npOwner">you</span>; they are left out if listed.</span></div>
        <div class="frow"><label for="npMode" data-i18n="proj.check">Let the Coder check its own work</label><select id="npMode"><option value="none" selected data-i18n="proj.modeOff">Off (default — safest)</option><option value="python" data-i18n="proj.modeOn">On — run project checks with Python (for your own code)</option></select><span class="fnote" data-i18n="proj.modeNote">When on, the Coder can run your project's own checks to catch mistakes before finishing. Leave off for code from strangers.</span></div>
        <div class="frow"><label for="npPy" data-i18n="proj.py">Python location (auto-detected)</label><span class="npin"><input id="npPy" maxlength="260" spellcheck="false" placeholder="C:\…\python.exe"><button type="button" class="sbtn npbrowse" id="npPyB" data-i18n="wiz.browse">Browse…</button></span><span class="fnote" data-i18n="proj.pyNote">Only change this if you want a specific Python install.</span></div>
      </details>
    </div>
    <footer class="libfoot setfoot"><span id="npMsg" role="status"></span><span class="grow2"></span><button type="button" id="npCancel" data-i18n="set.cancel">Cancel</button><button type="button" id="npCreate" class="primary" data-i18n="proj.create">Create &amp; switch</button></footer>
  </div>
</div>`;

const SCRIPT_PROJECTS = String.raw`// ---- Multi-Project Workspaces (Dec 7, 2026): the project pill, its list, the Library's choice and New Project ----
let PROJECTS = [], projActive = "demo", projBusy = false, PROJ_BASE = "", PROJ_PY = "", npRootTouched = false;
const PROJ_DESK = I18N.vars.houseDesk !== undefined ? I18N.vars.houseDesk !== false : I18N.vars.desk !== false;
function projOf(id) { return PROJECTS.find((p) => p.id === id) || null; }
function projSessions(dir) {                                                        // the Library's "Kept in" and the "saved in" tips
  if (!dir) return;
  I18N.vars.sessions = String(dir).replace(/\\+$/, "") + "\\";
  $("libPath").textContent = I18N.vars.sessions;
}
function projPaint() {
  const p = projOf(projActive), name = p ? p.name : projActive, b = $("projBadge");
  $("projName").textContent = name; b.hidden = false; b.classList.toggle("demo", !!(p && p.isHouse));
  b.title = t("proj.badgeTip", { name: name, root: p && p.root ? " (" + p.root + ")" : "" });
  const sel = $("libProjSelect");
  sel.innerHTML = PROJECTS.filter((x) => x.ok).map((x) => "<option value='" + esc(x.id) + "'" + (x.id === projActive ? " selected" : "") + ">" + esc(x.name) + "</option>").join("");
  sel.value = projActive;
  const desk = PROJ_DESK && !!(p && p.isHouse);                                      // the companions' Desk exists only in the main workspace
  $("deskL").style.display = desk ? "" : "none"; if (!desk) $("desk").checked = false;
  $("libRenProj").disabled = $("libRemProj").disabled = !p || !!p.isHouse;            // Rename / Remove…: projects only
}
async function projLoad() {
  try { const r = await api("/api/projects"); if (!r.ok) return; const j = await r.json(); PROJECTS = j.projects || []; projActive = j.activeId || "demo"; projSessions(j.sessionsDir); projPaint();
    PROJ_BASE = j.suggestedBaseDir || ""; $("npRootB").hidden = $("npPyB").hidden = j.canBrowse === false;
    if (PROJ_BASE) $("npRoot").placeholder = PROJ_BASE.replace(/[\\\/]+$/, "") + "\\my-app";
    PROJ_PY = j.detectedPython || ""; if (PROJ_PY && !$("npPy").value) $("npPy").value = PROJ_PY; }   // Python found by the Lead (Advanced options)
  catch (e) {}
}
function projNote(msg) { $("libProjMsg").textContent = msg || ""; if (msg) state(msg); if (!$("projPop").hidden) projPopRender(msg); }
function projPopRender(note) {
  const pop = $("projPop"), busy = !!running;
  pop.innerHTML = (note ? "<div class='bpnote err' role='alert'>" + esc(note) + "</div>" : busy ? "<div class='bpnote'>" + esc(t("proj.busyNote")) + "</div>" : "")
    + PROJECTS.map((p) => "<div class='bpopt" + (p.id === projActive ? " on" : "") + "' role='option' tabindex='-1' aria-selected='" + (p.id === projActive) + "' aria-disabled='" + (busy || !p.ok) + "' data-id='" + esc(p.id) + "' title='" + esc(p.ok ? (p.root || "") : (p.problem || "")) + "'><i class='bpdot' aria-hidden='true'></i><span class='bpname'>" + esc(p.name) + "</span><span class='bpsub'>" + esc(p.ok ? (p.isHouse ? t("proj.houseSub") : p.root) : t("proj.cantOpen", { problem: p.problem || "" })) + "</span></div>").join("")
    + "<button type='button' class='projnew' id='projNewBtn'>" + esc(t("proj.newBtn")) + "</button>";
}
function projPopPlace() {
  const r = $("projBadge").getBoundingClientRect(), pop = $("projPop");
  pop.style.minWidth = Math.max(240, Math.round(r.width)) + "px"; pop.style.top = Math.round(r.bottom + 6) + "px";
  pop.style.left = Math.max(8, Math.min(Math.round(r.left), innerWidth - pop.offsetWidth - 8)) + "px";
}
function projPopOpen() { brainPopClose(false); projPopRender(); const pop = $("projPop"); pop.hidden = false; projPopPlace(); $("projBadge").setAttribute("aria-expanded", "true"); (pop.querySelector(".bpopt.on") || pop).focus(); }
function projPopClose(back) { const pop = $("projPop"); if (pop.hidden) return; pop.hidden = true; $("projBadge").setAttribute("aria-expanded", "false"); if (back) $("projBadge").focus(); }
// the switch: 409 = a task is running (nothing changes); done = new paths, the threads again, a clean bench
async function projSwitch(id) {
  if (!id || id === projActive || projBusy) { projPaint(); return false; }
  if (running) { projNote(t("proj.busySwitch")); projPaint(); return false; }
  projBusy = true; projNote("");
  try {
    const r = await api("/api/projects/switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) { projNote(j.error || t("proj.notSwitched")); projPaint(); return false; }
    if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
    projActive = j.active.id; projSessions(j.sessionsDir || j.active.sessionsDir);
    await projLoad(); projPopClose(false);
    newTask(); await loadThreads(); if (libOpen) renderLib();
    state(t("proj.stateNow", { name: j.active.name }));
    return true;
  } catch (e) { projNote(t("proj.switchFail", { error: e.message })); projPaint(); return false; }
  finally { projBusy = false; }
}
$("projBadge").onclick = (e) => { e.stopPropagation(); if ($("projPop").hidden) projPopOpen(); else projPopClose(true); };
$("projBadge").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") { e.preventDefault(); if ($("projPop").hidden) projPopOpen(); } });
// the owner's name from the settings (I18N.vars.npHints.owner, when one is set) says whose programs stay off-limits; the
// placeholders stay neutral (the folder one follows the suggested base folder once GET /api/projects answers)
const NP_HINTS = I18N.vars.npHints || {}, npOwnerName = () => NP_HINTS.owner || t("proj.ownerYou");
function npOwnerNote() {                                                             // proj.extNote, with the #npOwner name kept in place
  const o = $("npOwner"), parts = t("proj.extNote", { owner: "\u0001" }).split("\u0001");
  o.textContent = npOwnerName(); o.parentNode.replaceChildren(document.createTextNode(parts[0]), o, document.createTextNode(parts.slice(1).join("")));
}
npOwnerNote();
// a new language (Settings → language): the words this script wrote itself are written again (refreshLocaleUi calls it)
function projLocaleRefresh() { npOwnerNote(); projPaint(); if (projSafeDraft) projSafetyRender(); if (!$("projPop").hidden) projPopRender(); }
$("projPop").addEventListener("click", (e) => {
  e.stopPropagation();
  if (e.target.closest("#projNewBtn")) { projPopClose(false); npOpen(); return; }
  const o = e.target.closest(".bpopt"); if (!o || o.getAttribute("aria-disabled") === "true") return;
  if (o.dataset.id === projActive) projPopClose(true); else projSwitch(o.dataset.id);
});
$("projPop").addEventListener("keydown", (e) => {
  const opts = [...$("projPop").querySelectorAll(".bpopt,.projnew")], i = opts.indexOf(document.activeElement);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = opts[(i + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length]; if (n) n.focus(); }
  else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (document.activeElement) document.activeElement.click(); }
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#projPop,#projBadge")) projPopClose(false); });
$("libProjSelect").onchange = () => projSwitch($("libProjSelect").value);
$("libNewProj").onclick = (e) => { e.stopPropagation(); npOpen(); };
// ---- New Project ----
function npMsg(text, kind) { const m = $("npMsg"); m.textContent = text || ""; m.className = kind || ""; }
function npOpen() { projPopClose(false); npMsg(""); if (!$("npRoot").value.trim()) { npRootTouched = false; npSuggest(); } $("newProjModal").hidden = false; $("npName").focus(); }
function npClose() { $("newProjModal").hidden = true; }
$("npClose").onclick = npClose; $("npCancel").onclick = npClose;
// the Root folder follows the name (<suggestedBaseDir>\<name as a folder name>) until it is typed or picked by hand
const npSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
function npSuggest() { if (npRootTouched || !PROJ_BASE) return; const s = npSlug($("npName").value); $("npRoot").value = s ? PROJ_BASE.replace(/[\\/]+$/, "") + "\\" + s : ""; }
$("npName").addEventListener("input", npSuggest);
$("npRoot").addEventListener("input", () => { npRootTouched = true; });
// Browse…: the computer's own picker, opened by the Lead (POST /api/projects/pick-folder | pick-python); only a path comes back
async function npPick(folder) {
  const btn = $(folder ? "npRootB" : "npPyB"), inp = $(folder ? "npRoot" : "npPy");
  btn.disabled = true; npMsg(t("proj.picking"));
  try {
    const r = await api(folder ? "/api/projects/pick-folder" : "/api/projects/pick-python", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initialDir: inp.value.trim() }) });
    const j = await r.json().catch(() => ({}));
    if (j.ok && j.path) { inp.value = j.path; if (folder) npRootTouched = true; npMsg(""); }
    else if (j.canceled) npMsg("");
    else if (j.supported === false) npMsg(t("proj.noPicker"), "err");
    else npMsg(j.error || ("HTTP " + r.status), "err");
  } catch (e) { npMsg(e.message, "err"); }
  finally { btn.disabled = false; }
}
$("npRootB").onclick = () => npPick(true); $("npPyB").onclick = () => npPick(false);
$("newProjModal").addEventListener("click", (e) => { e.stopPropagation(); if (e.target === $("newProjModal")) npClose(); });
$("npCreate").onclick = async () => {
  const ext = $("npExt").value.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean).map((s) => (s.charAt(0) === "." ? s : "." + s));
  const body = { name: $("npName").value.trim(), root: $("npRoot").value.trim(), writeExt: ext, testMode: $("npMode").value, pythonExe: $("npPy").value.trim() };
  if (!body.name || !body.root) { npMsg(t("proj.needName"), "err"); return; }
  $("npCreate").disabled = true; npMsg(t("proj.creating"));
  try {
    const r = await api("/api/projects/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { npMsg(j.error || ("HTTP " + r.status), "err"); return; }
    await projLoad();
    const p = j.project, dropped = p.dropped && p.dropped.length ? t("proj.droppedOwner", { list: p.dropped.join(" "), owner: npOwnerName() }) : "";
    if (await projSwitch(p.id)) { npClose(); state(t("proj.created", { name: p.name, dropped: dropped })); }
    else npMsg(t("proj.createdNotSwitched", { name: p.name, dropped: dropped, why: $("libProjMsg").textContent || t("proj.tryList") }), "err");
  } catch (e) { npMsg(e.message, "err"); }
  finally { $("npCreate").disabled = false; }
};
document.addEventListener("keydown", (e) => {                                      // before the Library's own Escape (capture)
  if (e.key !== "Escape" || document.querySelector("dialog.v-modal[open]")) return;   // a vConfirm / vPrompt answers its own Esc
  if (!$("newProjModal").hidden) { e.preventDefault(); e.stopPropagation(); npClose(); }
  else if (!$("projPop").hidden) { e.preventDefault(); e.stopPropagation(); projPopClose(true); }
}, true);
// ---- Rename and Remove… (the Library's project bar; Dec 7, 2026): both act on the active project, never on the main workspace ----
async function projPost(url, body) {
  const r = await api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || ("HTTP " + r.status)); e.status = r.status; throw e; }
  return j;
}
const projHouseName = () => { const h = projOf("demo"); return h ? h.name : t("proj.mainWorkspace"); };
// both ask with the page's own dialog (vPrompt / vConfirm), so the handlers wait for the answer: projBusy keeps a second click
// out while one is asked or saved, and the active project is checked again after the answer
$("libRenProj").onclick = async () => {
  const p = projOf(projActive); if (!p || p.isHouse || projBusy) return;
  projBusy = true;
  try {
    const name = await vPrompt({ title: t("proj.renTitle"), message: t("proj.renMsg", { name: p.name }), value: p.name, placeholder: t("proj.name"), confirmLabel: t("shelf.rename") });
    if (name === null || !name || name === p.name || projActive !== p.id) return;
    await projPost("/api/projects/update", { id: p.id, name: name }); await projLoad(); projNote(""); state(t("proj.renamed", { name: name })); if (libOpen) renderLib();
  } catch (e) { projNote(t("proj.renFail", { error: e.message })); }
  finally { projBusy = false; }
};
$("libRemProj").onclick = async () => {
  const p = projOf(projActive); if (!p || p.isHouse || projBusy) return;
  if (running) { projNote(t("proj.busyRemove")); return; }
  projBusy = true;
  try {
    const yes = await vConfirm({ title: t("proj.remTitle"), message: t("proj.remMsg", { name: p.name }),
      detail: t("proj.remDetail", { root: p.root, house: projHouseName() }),
      confirmLabel: t("adv.remove"), danger: true });
    if (!yes || projActive !== p.id) return;
    if (running) { projNote(t("proj.busyRemove")); return; }
    const j = await projPost("/api/projects/remove", { id: p.id });
    projActive = j.activeId || "demo"; projSessions(j.sessionsDir); await projLoad();
    newTask(); await loadThreads(); if (libOpen) renderLib();
    projNote(""); state(t("proj.removed", { name: p.name, path: j.archivedTo }));
  } catch (e) { projNote(e.status === 409 ? t("proj.notRemoved") : t("proj.remFail", { error: e.message })); }
  finally { projBusy = false; }
};
// ---- Settings → Safety & Rules while a project is active: its own harness, saved with POST /api/projects/update (no
// restart); the main workspace's own controls (PUT /api/config) are hidden then, and come back on the main workspace ----
let projSafeDraft = null, projSafeDirty = false;
function projSafetyFill() {
  const p = projOf(projActive), box = $("aProjSafety"), on = !!(p && !p.isHouse);
  $("settings").classList.toggle("projmode", on); box.hidden = !on;
  if (!on) { projSafeDraft = null; projSafeDirty = false; box.innerHTML = ""; return; }
  projSafeDraft = { writeExt: (p.writeExt || []).slice(), testMode: p.testMode || "none", pythonExe: p.pythonExe === "python" ? "" : (p.pythonExe || ""), noWrite: (p.noWrite || []).slice(), protect: (p.protect || []).slice() };
  projSafeDirty = false; projSafetyRender();
}
function projSafetyRender(note, kind) {
  const p = projOf(projActive), d = projSafeDraft, box = $("aProjSafety"); if (!p || !d) return;
  const list = (k, title, ph) => "<h4>" + esc(title) + "</h4><div class='chips' data-list='" + k + "'></div><div class='frow'><input class='psIn' data-k='" + k + "' spellcheck='false' placeholder='" + ph + "' aria-label='" + esc(title) + "'><button type='button' class='sbtn' data-add='" + k + "'>" + esc(t("adv.add")) + "</button></div>";
  box.innerHTML = "<div class='projbanner' role='note'>" + esc(t("proj.sBanner", { name: "\u0001" })).replace("\u0001", "<b>" + esc(p.name) + "</b>") + "</div>"
    + "<div class='frow'><span class='flabel'>" + esc(t("proj.sRoot")) + "</span><input class='psRoot' readonly value='" + esc(p.root) + "' aria-label='" + esc(t("proj.sRoot")) + "'></div>"
    + list("writeExt", t("proj.sWriteExt"), ".py") + "<p class='fnote'>" + esc(t("proj.sProgNote")) + "</p>"
    + "<div class='frow'><span class='flabel'>" + esc(t("proj.check")) + "</span><select class='psMode' aria-label='" + esc(t("proj.check")) + "'><option value='none'>" + esc(t("proj.modeOff")) + "</option><option value='python'>" + esc(t("proj.modeOn")) + "</option></select><span class='fnote'>" + esc(t("proj.modeNote")) + "</span></div>"
    + "<div class='frow'><span class='flabel'>" + esc(t("proj.py")) + "</span><span class='npin'><input class='psPy' spellcheck='false' placeholder='" + esc(t("proj.pyPh")) + "' aria-label='" + esc(t("proj.py")) + "' value='" + esc(d.pythonExe) + "'><button type='button' class='sbtn npbrowse psPyB'>" + esc(t("wiz.browse")) + "</button></span></div>"
    + list("noWrite", t("proj.sNoWrite"), "data\\raw") + list("protect", t("proj.sProtect"), "src\\vendor")
    + "<div class='frow'><button type='button' class='sbtn primary psSave'>" + esc(t("proj.sSave")) + "</button><span class='psMsg" + (kind ? " " + kind : "") + "' role='status'>" + esc(note || (projSafeDirty ? t("proj.sDirty") : "")) + "</span></div>";
  box.querySelector(".psMode").value = d.testMode;
  box.querySelectorAll("[data-list]").forEach((el) => { const k = el.dataset.list; chips(el, d[k], (i) => { d[k].splice(i, 1); projSafeDirty = true; projSafetyRender(); }); });
}
$("aProjSafety").addEventListener("click", async (e) => {
  const d = projSafeDraft, box = $("aProjSafety"); if (!d) return;
  const add = e.target.closest("[data-add]");
  if (add) {
    const k = add.dataset.add, inp = box.querySelector(".psIn[data-k='" + k + "']");
    let v = inp.value.trim(); if (!v) return;
    if (k === "writeExt") { v = v.toLowerCase(); if (v.charAt(0) !== ".") v = "." + v; if (!/^\.[a-z0-9]{1,16}$/.test(v)) { projSafetyRender(t("proj.sBadExt"), "err"); return; } }
    else v = v.replace(/\//g, "\\").replace(/^\\+|\\+$/g, "");
    if (v && d[k].indexOf(v) < 0) d[k].push(v);
    projSafeDirty = true; projSafetyRender(); return;
  }
  if (e.target.closest(".psPyB")) {
    const btn = e.target.closest(".psPyB"); btn.disabled = true;
    try { const j = await projPost("/api/projects/pick-python", { initialDir: d.pythonExe }); if (j.ok && j.path) { d.pythonExe = j.path; projSafeDirty = true; projSafetyRender(); } else if (j.error) projSafetyRender(j.error, "err"); }
    catch (er) { projSafetyRender(er.message, "err"); } finally { btn.disabled = false; }
    return;
  }
  if (e.target.closest(".psSave")) { projSafeDirty = true; await projSafetySave(false); }
});
$("aProjSafety").addEventListener("change", (e) => { if (projSafeDraft && e.target.closest(".psMode")) { projSafeDraft.testMode = e.target.value; if (e.target.value === "python" && !projSafeDraft.pythonExe && PROJ_PY) projSafeDraft.pythonExe = PROJ_PY; projSafeDirty = true; projSafetyRender(); } });
$("aProjSafety").addEventListener("input", (e) => { if (projSafeDraft && e.target.closest(".psPy")) { projSafeDraft.pythonExe = e.target.value.trim(); projSafeDirty = true; } });
// true when there was nothing to save or it was saved; quiet: called from Settings' own Save (its message line says it)
async function projSafetySave(quiet) {
  const d = projSafeDraft, p = projOf(projActive);
  if (!d || !p || p.isHouse || !projSafeDirty) return true;
  try {
    const j = await projPost("/api/projects/update", { id: p.id, writeExt: d.writeExt, testMode: d.testMode, pythonExe: d.pythonExe, noWrite: d.noWrite, protect: d.protect });
    await projLoad(); projSafetyFill();
    const left = j.project && j.project.dropped && j.project.dropped.length ? t("proj.sDropped", { list: j.project.dropped.join(" ") }) : "";
    projSafetyRender(t("proj.sSaved", { dropped: left }), "ok");
    return true;
  } catch (e) { projSafetyRender(e.message, "err"); if (quiet) msg("sMsg", e.message, "err"); return false; }
}
// the Rules (AGENTS.md) editor says whose rules these are while a project is active
function projRulesNote(j) {
  const ta = $("aRules"); let n = ta.previousElementSibling;
  if (!n || !n.classList.contains("projrules")) { n = document.createElement("p"); n.className = "fnote projrules"; ta.parentNode.insertBefore(n, ta); }
  const demo = !j || !j.projectId || j.projectId === "demo";
  n.hidden = demo; n.textContent = demo ? "" : t("proj.rulesNote", { name: j.projectName || j.projectId, house: projHouseName() });
}
projLoad();`;

export { PROJECTS_MARKUP, SCRIPT_PROJECTS };
