// workshop_page_script_advanced.mjs — the page's own script, part 4 (Day 2): Settings → Advanced. The llama.cpp presets
// (model, LoRA adapters, cards, memory, sampling and thinking, extra arguments, the automatic pick) and Safety (what the
// code protects, the Demo's privacy, extra protected paths and private folders). It edits setDraft only; Save (General)
// sends it, and the Lead checks every value again.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_ADVANCED = String.raw`// ---- Settings → Advanced ----
let advAt = -1, advDelArmed = false;
const advBe = () => setDraft.backend;
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
function blankPreset() {
  const used = advBe().presets.map((p) => p.key.toUpperCase());
  const key = "ABCDEFGHJKMNPRSTUVWXYZ".split("").find((k) => used.indexOf(k) < 0) || "P" + (used.length + 1);
  return { key: key, label: t("adv.newLabel"), model: "", gpus: "", ctx: 32768, tensorSplit: "", loras: [], kvQuant: "q8_0", nCpuMoe: 0, flashAttn: true, gpuLayers: 99, enableThinking: null, sampling: {}, extraArgs: [], auto: true, minFreeMB: 0 };
}
function advRender() {
  const be = advBe();
  $("aServer").value = be.llamaServer || "";
  $("aKv").innerHTML = SET.kvQuants.map((k) => "<option value='" + esc(k) + "'>" + esc(k || t("adv.kvDefault")) + "</option>").join("");
  advAt = Math.max(0, be.presets.findIndex((p) => p.key === be.preset));
  if (!be.presets.length) advAt = -1;
  advPresetList(); advFill(); advSafety(); profReset();
  loadHardware().then(advGpuOptions);
}
function advPresetList() {
  $("aPreset").innerHTML = advBe().presets.map((p, i) => "<option value='" + i + "'>" + esc(p.key + " · " + (p.label || p.model || "?")) + "</option>").join("") || "<option value='-1'>" + esc(t("adv.noPresets")) + "</option>";
  $("aPreset").value = String(advAt);
}
function advGpuOptions() {
  const p = advBe().presets[advAt], cur = p ? p.gpus : "", ids = ((HW && HW.gpus) || []).map((g) => String(g.idx));
  const opts = [""].concat(ids); if (ids.length > 1) opts.push(ids.join(","));
  if (cur && opts.indexOf(cur) < 0) opts.push(cur);
  $("aGpus").innerHTML = opts.map((o) => "<option value='" + esc(o) + "'>" + esc(o === "" ? t("adv.gpusAll") : t("adv.gpusSome", { cards: o })) + "</option>").join("");
  $("aGpus").value = cur;
}
const ADV_FIELDS = ["aKey", "aLabel", "aModel", "aGpus", "aSplit", "aCtx", "aKv", "aMoe", "aNgl", "aFa", "aAuto", "aMinFree", "aThink", "aTemp", "aTopP", "aTopK", "aMinP", "aPresPen", "aSampReset", "aExtra", "aLoraPath", "aLoraB", "aLoraAdd", "aDel"];
function advFill() {
  const p = advBe().presets[advAt], none = !p;
  ADV_FIELDS.forEach((id) => { $(id).disabled = none; }); setBrowseShow();
  advDelArmed = false; $("aDel").textContent = t("adv.delete"); $("aLoraB").hidden = !(SET && SET.canBrowse); msg("aLoraOut", "", "probeout");
  if (none) { $("aLoras").innerHTML = ""; return; }
  $("aKey").value = p.key; $("aLabel").value = p.label; $("aModel").value = p.model; $("aSplit").value = p.tensorSplit; $("aCtx").value = p.ctx;
  $("aKv").value = p.kvQuant; $("aMoe").value = p.nCpuMoe; $("aNgl").value = p.gpuLayers; $("aFa").checked = p.flashAttn !== false; $("aAuto").checked = p.auto !== false;
  $("aMinFree").value = Array.isArray(p.minFreeMB) ? p.minFreeMB.join(",") : (p.minFreeMB || "");
  $("aThink").value = p.enableThinking === true ? "on" : p.enableThinking === false ? "off" : "";
  const s = p.sampling || {};
  $("aTemp").value = s.temp ?? ""; $("aTopP").value = s.top_p ?? ""; $("aTopK").value = s.top_k ?? ""; $("aMinP").value = s.min_p ?? ""; $("aPresPen").value = s.presence_penalty ?? "";
  $("aExtra").value = (p.extraArgs || []).join("\n");
  advGpuOptions(); advLoras();
}
// the fields -> the preset (the Lead checks it again on Save)
function advCommit() {
  const p = advBe().presets[advAt]; if (!p) return;
  p.key = $("aKey").value.trim(); p.label = $("aLabel").value.trim(); p.model = $("aModel").value.trim(); p.gpus = $("aGpus").value; p.tensorSplit = $("aSplit").value.trim();
  p.ctx = Math.max(0, parseInt($("aCtx").value, 10) || 0); p.kvQuant = $("aKv").value; p.nCpuMoe = Math.max(0, parseInt($("aMoe").value, 10) || 0);
  p.gpuLayers = Math.max(0, parseInt($("aNgl").value, 10) || 0); p.flashAttn = $("aFa").checked; p.auto = $("aAuto").checked;
  const mf = $("aMinFree").value.split(",").map((x) => parseInt(x, 10)).filter((x) => isFinite(x) && x >= 0);
  p.minFreeMB = mf.length > 1 ? mf : mf[0] || 0;
  p.enableThinking = $("aThink").value === "on" ? true : $("aThink").value === "off" ? false : null;
  const s = {}; if (p.sampling && typeof p.sampling.repeat_penalty === "number") s.repeat_penalty = p.sampling.repeat_penalty;   // kept (no field for it); blank = unset
  [["temp", "aTemp"], ["top_p", "aTopP"], ["top_k", "aTopK"], ["min_p", "aMinP"], ["presence_penalty", "aPresPen"]].forEach(([k, id]) => { const v = $(id).value.trim(); if (v !== "") s[k] = k === "top_k" ? parseInt(v, 10) : num(v, 0); });
  p.sampling = s;
  p.extraArgs = $("aExtra").value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}
function advLoras() {
  const p = advBe().presets[advAt]; if (!p) return;
  $("aLoras").innerHTML = p.loras.map((l, i) => "<div class='lorarow' data-i='" + i + "'><input type='checkbox' data-a='on' " + (l.enabled !== false ? "checked" : "") + " aria-label='" + esc(t("adv.loraOn")) + "'><span class='lp' title='" + esc(l.path) + "'>" + esc(l.path) + "</span><input type='number' min='0' max='4' step='0.05' data-a='scale' value='" + esc(String(l.scale ?? 1)) + "' aria-label='" + esc(t("adv.loraScale")) + "'><button type='button' class='sbtn' data-a='rm'>" + esc(t("adv.remove")) + "</button></div>").join("");
}
$("aLoras").addEventListener("change", (e) => {
  const row = e.target.closest(".lorarow"), p = advBe().presets[advAt]; if (!row || !p) return;
  const l = p.loras[+row.dataset.i];
  if (e.target.dataset.a === "on") l.enabled = e.target.checked;
  if (e.target.dataset.a === "scale") l.scale = Math.min(4, Math.max(0, num(e.target.value, 1)));
});
$("aLoras").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a=rm]"), p = advBe().presets[advAt]; if (!b || !p) return;
  p.loras.splice(+b.closest(".lorarow").dataset.i, 1); advLoras();
});
// Nov 23, 2026: what goes wrong with a LoRA is said on its own line under the LoRA row (aLoraOut); an empty box gets a
// quiet hint and the cursor rather than nothing at all
function addLora(path) {
  const p = advBe().presets[advAt]; path = String(path || "").trim(); if (!p) return;
  if (!path) { msg("aLoraOut", t(SET && SET.canBrowse ? "adv.loraEmptyBrowse" : "adv.loraEmpty"), "probeout hint"); $("aLoraPath").focus(); return; }
  if (!/\.gguf$/i.test(path)) { msg("aLoraOut", t("adv.loraNotGguf"), "probeout err"); return; }
  if (p.loras.length >= 8) { msg("aLoraOut", t("adv.loraMax"), "probeout err"); return; }
  if (!p.loras.some((l) => l.path.toLowerCase() === path.toLowerCase())) p.loras.push({ path: path, scale: 1, enabled: true });
  $("aLoraPath").value = ""; msg("aLoraOut", "", "probeout"); advLoras();
}
$("aLoraAdd").onclick = () => addLora($("aLoraPath").value);
$("aLoraPath").addEventListener("input", () => { if ($("aLoraOut").textContent) msg("aLoraOut", "", "probeout"); });
// Browse…: the wizard's own picker (POST /api/wizard/browse, kind "lora": .gguf files only), opened in the folder of the
// path in the box, else of the first LoRA already listed, else of the model; the file picked is added straight away
$("aLoraB").onclick = async () => {
  const b = $("aLoraB"), p = advBe().presets[advAt], label = b.textContent; if (!p || b.disabled) return;
  b.disabled = true; b.textContent = t("wiz.browsing"); msg("aLoraOut", "", "probeout");
  try {
    const j = await postJson("/api/wizard/browse", { kind: "lora", initialDir: wizDirOf($("aLoraPath").value) || wizDirOf((p.loras[0] || {}).path) || wizDirOf($("aModel").value) });
    if (j.error) msg("aLoraOut", j.error, "probeout err"); else if (j.path) addLora(j.path);
  } catch (err) { msg("aLoraOut", err.message, "probeout err"); }
  finally { b.disabled = !advBe().presets[advAt]; b.textContent = label; }
};
$("aPreset").onchange = () => { advCommit(); advAt = +$("aPreset").value; advFill(); };
$("aNew").onclick = () => { advCommit(); advBe().presets.push(blankPreset()); advAt = advBe().presets.length - 1; advPresetList(); advFill(); $("aKey").focus(); };
// two clicks, like Stop: the first asks, the second deletes the preset from the draft (nothing is saved until Save)
$("aDel").onclick = () => {
  if (!advDelArmed) { advDelArmed = true; $("aDel").textContent = t("adv.deleteSure"); return; }
  advBe().presets.splice(advAt, 1); advAt = advBe().presets.length ? 0 : -1; advPresetList(); advFill();
};
// ---- Browse… in Settings (Nov 30, 2026): the API key file, the model, llama-server and the folder to scan ----
// the wizard's picker (POST /api/wizard/browse { kind, initialDir: the folder of what is in the box }); shown together
// where the PC has one (SET.canBrowse, as for the LoRA's Browse…), each disabled while its box is; a pick fills the box
// and fires "input"; Cancel or an error leaves the box as it was; an error is said on the status line under it
const SET_BROWSE_OUT = { sKey: "sProbeOut", aModel: "aScanOut", aServer: "aScanOut", aScanDir: "aScanOut" };
let setBrowseErr = "";
function setBrowseShow() { document.querySelectorAll("#settings [data-browse]").forEach((b) => { b.hidden = !(SET && SET.canBrowse); b.disabled = $(b.dataset.for).disabled; }); }
$("settings").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-browse]"); if (!b || b.disabled) return;
  const box = $(b.dataset.for), out = SET_BROWSE_OUT[b.dataset.for], label = b.textContent; if (box.disabled) return;
  b.disabled = true; b.textContent = t("wiz.browsing");
  try {
    const j = await postJson("/api/wizard/browse", { kind: b.dataset.browse, initialDir: wizDirOf(box.value) });
    if (j.error) { msg(out, j.error, "probeout err"); setBrowseErr = j.error; }
    else if (j.path) { if (setBrowseErr && $(out).textContent === setBrowseErr) msg(out, "", "probeout"); box.value = j.path; box.dispatchEvent(new Event("input", { bubbles: true })); }
  } catch (err) { msg(out, err.message, "probeout err"); setBrowseErr = err.message; }
  finally { b.disabled = box.disabled; b.textContent = label; }
});
$("aScan").onclick = async () => {
  const out = $("aScanOut"); out.className = "probeout"; out.textContent = t("probe.scanning");
  try {
    const j = await postJson("/api/backend/probe", { type: "llamacpp", folder: $("aScanDir").value.trim() });
    if (!j.ok) { out.className = "probeout err"; out.textContent = t("probe.failed", { error: j.error || "?" }); return; }
    const items = (j.models || []).map((m) => ({ id: m.name + (m.parts > 1 ? " (" + m.parts + " parts)" : "") + " · " + m.sizeGB + " GB", path: m.path, kind: "model" }))
      .concat((j.loras || []).map((m) => ({ id: "LoRA · " + m.name, path: m.path, kind: "lora" })));
    out.className = "probeout ok";
    if (!items.length) { out.textContent = t("probe.noGguf"); return; }
    probeList(out, items, (m) => { if (m.kind === "lora") addLora(m.path); else if (advBe().presets[advAt]) $("aModel").value = m.path; });
    out.insertAdjacentText("afterbegin", t("probe.gguf", { models: (j.models || []).length, loras: (j.loras || []).length }) + (j.truncated ? " " + t("probe.truncated") : "") + "  ");
  } catch (e) { out.className = "probeout err"; out.textContent = e.message; }
};
// ---- llama.cpp update (Dec 5, 2026; POST /api/engine/check, /api/engine/update): only when clicked, never on its own ----
// Check asks GitHub's official release list and shows installed vs newest; Update (shown only when there is a newer build
// and the engine folder may be replaced) asks first, saying so when the brain runs and will be stopped, then waits for the
// Lead to archive, swap and verify. A changed llama-server path goes into the box and the draft, so Save keeps it.
let engineCheck = null;
const engineMB = (b) => Math.max(1, Math.round((Number(b) || 0) / 1048576));
function engineShowCheck(j) {
  const inst = (j.installed && (j.installed.build || j.installed.version)) || t("adv.engineUnknown"), u = $("aEngineUpdate");
  const words = t(j.upToDate ? "adv.engineUpToDate" : "adv.engineAvailable", { installed: inst, latest: j.latestTag, asset: j.assetName, size: engineMB(j.assetSize) });
  msg("aEngineOut", words + " " + t("adv.engineFolder", { dir: j.targetDir }) + (j.targetError ? " " + t("adv.engineBlocked", { error: j.targetError }) : ""), j.targetError ? "probeout err" : j.upToDate ? "probeout ok" : "probeout");
  u.hidden = !!(j.upToDate || j.targetError); u.disabled = u.hidden;
}
$("aEngineCheck").onclick = async () => {
  const c = $("aEngineCheck"), u = $("aEngineUpdate"); if (c.disabled) return;
  c.disabled = true; u.hidden = true; u.disabled = true; engineCheck = null;
  msg("aEngineOut", t("adv.engineChecking"), "probeout");
  try { engineCheck = await postJson("/api/engine/check", {}); engineShowCheck(engineCheck); }
  catch (e) { msg("aEngineOut", t("adv.engineFailed", { error: e.message }), "probeout err"); }
  finally { c.disabled = false; }
};
$("aEngineUpdate").onclick = async () => {
  const c = $("aEngineCheck"), u = $("aEngineUpdate"), j = engineCheck; if (u.disabled || !j) return;
  if (!(await vConfirm({ title: t("adv.engineUpdate"), message: j.brainRunning ? t("adv.engineConfirmBrain") : t("adv.engineConfirm", { latest: j.latestTag }), confirmLabel: t("adv.engineGo") }))) return;
  if (u.disabled || engineCheck !== j) return;                                    // checked again or started meanwhile
  c.disabled = true; u.disabled = true;
  msg("aEngineOut", t(j.brainRunning ? "adv.engineUpdatingBrain" : "adv.engineUpdating"), "probeout");
  try {
    const r = await postJson("/api/engine/update", {});
    if (r.serverPath && r.serverPath !== $("aServer").value.trim()) {
      $("aServer").value = r.serverPath;
      if (setDraft && setDraft.backend) setDraft.backend.llamaServer = r.serverPath;
      if (SET && SET.config && SET.config.backend) SET.config.backend.llamaServer = r.serverPath;
    }
    const done = r.archivedTo ? t("adv.engineDone", { version: r.installedVersion, archive: r.archivedTo }) : t("adv.engineDoneFresh", { version: r.installedVersion, path: r.serverPath });
    msg("aEngineOut", done + (r.stoppedBrain ? " " + t("adv.engineBrainStopped") : "") + (r.hasBench ? "" : " " + t("adv.engineNoBench")), "probeout ok");
    engineCheck = null; u.hidden = true;
  } catch (e) { msg("aEngineOut", t("adv.engineUpdateFailed", { error: e.message }), "probeout err"); u.disabled = false; }
  finally { c.disabled = false; }
};
// ---- Safety ----
function chips(box, list, onRemove) {
  box.innerHTML = list.map((x, i) => "<span class='chip'>" + esc(x) + "<button type='button' data-i='" + i + "' aria-label='" + esc(t("adv.remove")) + "'>×</button></span>").join("");
  box.onclick = (e) => { const b = e.target.closest("button[data-i]"); if (b) { onRemove(+b.dataset.i); } };
}
$("aSampReset").onclick = () => {
  const p = advBe().presets[advAt]; if (!p) return;
  p.enableThinking = null; p.sampling = {};
  $("aThink").value = ""; $("aTemp").value = ""; $("aTopP").value = ""; $("aTopK").value = ""; $("aMinP").value = ""; $("aPresPen").value = "";
};
function advSafety() {
  const pr = SET.protections, d = setDraft, pv = d.privacy;
  $("aCode").innerHTML = pr.files.concat(pr.folders).map((x) => "<li>" + esc(x) + "</li>").join("") + "<li>" + esc(pr.note) + "</li>";
  $("aBasePriv").checked = pv.basePrivate !== false;
  chips($("aWriteExt"), d.folders.writeExt || [], (i) => { d.folders.writeExt.splice(i, 1); advSafety(); });
  const protAll = (d.folders.noWrite || []).concat(d.folders.protect || []);
  chips($("aProtect"), protAll, (i) => {
    const nLen = (d.folders.noWrite || []).length;
    if (i < nLen) d.folders.noWrite.splice(i, 1); else d.folders.protect.splice(i - nLen, 1);
    advSafety();
  });
  chips($("aPrivWords"), pv.extraPrivateWords || [], (i) => { pv.extraPrivateWords.splice(i, 1); advSafety(); });
  const pfAll = (pv.extraPrivateFolderWords || []).concat(pv.customPrivateFolders || []);
  chips($("aPriv"), pfAll, (i) => {
    const eLen = (pv.extraPrivateFolderWords || []).length;
    if (i < eLen) pv.extraPrivateFolderWords.splice(i, 1); else pv.customPrivateFolders.splice(i - eLen, 1);
    advSafety();
  });
  chips($("aComp"), pv.companions || [], (i) => { pv.companions.splice(i, 1); advSafety(); });
}
$("aBasePriv").onchange = () => { setDraft.privacy.basePrivate = $("aBasePriv").checked; };
$("aWriteExtAdd").onclick = () => {
  let v = $("aWriteExtIn").value.trim().toLowerCase(); if (!v) return;
  if (v[0] !== ".") v = "." + v;
  if (!/^\.[a-z0-9]{1,16}$/.test(v)) { msg("sMsg", t("adv.writeExtBad"), "err"); return; }
  if (setDraft.folders.writeExt.indexOf(v) < 0) setDraft.folders.writeExt.push(v);
  $("aWriteExtIn").value = ""; advSafety();
};
$("aProtectAdd").onclick = () => { const v = $("aProtectIn").value.trim().replace(/\//g, "\\").replace(/^\\+|\\+$/g, ""); if (!v) return; if (setDraft.folders.noWrite.indexOf(v) < 0 && setDraft.folders.protect.indexOf(v) < 0) setDraft.folders.protect.push(v); $("aProtectIn").value = ""; advSafety(); };
$("aPrivWordsAdd").onclick = () => { const v = $("aPrivWordsIn").value.trim().toLowerCase(); if (!/^[a-z0-9]{2,40}$/.test(v)) { msg("sMsg", t("adv.privBad"), "err"); return; } if (setDraft.privacy.extraPrivateWords.indexOf(v) < 0) setDraft.privacy.extraPrivateWords.push(v); $("aPrivWordsIn").value = ""; advSafety(); };
$("aPrivAdd").onclick = () => { const v = $("aPrivIn").value.trim().toLowerCase(); if (!/^[a-z0-9]{2,40}$/.test(v)) { msg("sMsg", t("adv.privBad"), "err"); return; } if (setDraft.privacy.extraPrivateFolderWords.indexOf(v) < 0 && setDraft.privacy.customPrivateFolders.indexOf(v) < 0) setDraft.privacy.customPrivateFolders.push(v); $("aPrivIn").value = ""; advSafety(); };
$("aCompAdd").onclick = () => { const v = $("aCompIn").value.trim().toLowerCase(); if (!/^[a-z0-9_-]{1,40}$/.test(v)) { msg("sMsg", t("adv.privBad"), "err"); return; } if (setDraft.privacy.companions.indexOf(v) < 0) setDraft.privacy.companions.push(v); $("aCompIn").value = ""; advSafety(); };
$("aSafetyReset").onclick = () => {
  const def = (SET.protections && SET.protections.defaults) || { writeExt: [".mjs", ".js", ".cjs", ".json", ".md", ".txt", ".html", ".css"], noWrite: ["Program\\node_modules"] };
  setDraft.folders.writeExt = def.writeExt.slice();
  setDraft.folders.noWrite = def.noWrite.slice();
  setDraft.folders.protect = [];
  setDraft.privacy.basePrivate = true;
  setDraft.privacy.companions = [];
  setDraft.privacy.extraPrivateWords = [];
  setDraft.privacy.extraPrivateFolderWords = [];
  setDraft.privacy.customPrivateFolders = [];
  advSafety();
};
function advCollect() { advCommit(); advBe().llamaServer = $("aServer").value.trim(); }
// ---- Brain Profiles (Dec 5, 2026; workshop_brain_profiles.mjs): the brain set up in General saved under a name (and an
// optional group); the LCD at the top switches between them. Like the presets this edits setDraft only: Save sends it and the
// Lead checks every profile again, refusing one that holds a key. A profile never takes the API key file, only the kind of
// brain, its preset (with that preset's sampling) or model, and an address that isn't the default ----
let profEdit = -1, profDelArmed = -1;
function profList() { if (!Array.isArray(setDraft.profiles)) setDraft.profiles = []; return setDraft.profiles; }
function profSlug(name) {
  const base = String(name || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "profile";
  const ids = profList().map((p) => p.id); let id = base, n = 2;
  while (ids.indexOf(id) >= 0) id = base + "-" + n++;
  return id;
}
function profDesc(p) { return (PROF_BE[p.backend] || p.backend) + (p.backend === "llamacpp" ? (p.preset ? " · " + p.preset : "") : (p.model ? " · " + p.model : "")); }
function profRender() {
  const list = profList();
  $("pList").innerHTML = list.length ? list.map((p, i) => "<div class='profrow" + (i === profEdit ? " editing" : "") + "' data-i='" + i + "'><span class='pn'>" + esc(p.name) + "</span>" + (p.group ? "<span class='pg'>" + esc(p.group) + "</span>" : "") + "<span class='pd'>" + esc(profDesc(p)) + "</span><button type='button' class='sbtn' data-a='edit'>" + esc(t("prof.edit")) + "</button><button type='button' class='sbtn danger' data-a='del'>" + esc(t(i === profDelArmed ? "prof.deleteSure" : "prof.delete")) + "</button></div>").join("") : "<p class='fnote'>" + esc(t("prof.empty")) + "</p>";
  $("pSave").textContent = t(profEdit >= 0 ? "prof.update" : "prof.saveCurrent"); $("pCancel").hidden = profEdit < 0;
}
function profReset() { profEdit = -1; profDelArmed = -1; $("pName").value = ""; $("pGroup").value = ""; msg("pMsg", ""); profRender(); }
// the brain set up in General right now: its kind, its preset and that preset's sampling (llama.cpp) or its model, and its address when it isn't the default
function profCapture() {
  genCollect(); advCommit();
  const be = setDraft.backend, out = { backend: be.type };
  if (be.type === "llamacpp") {
    const pr = be.presets.find((x) => x.key === be.preset) || null;
    if (pr) { out.preset = pr.key; const s = {}; Object.keys(pr.sampling || {}).forEach((k) => { if (typeof pr.sampling[k] === "number") s[k] = pr.sampling[k]; }); if (Object.keys(s).length) out.sampling = s; }
  } else if (be.model) out.model = be.model;
  if (be.baseUrl && be.baseUrl !== (DEF_URL()[be.type] || "")) out.baseUrl = be.baseUrl;
  return out;
}
$("pSave").onclick = () => {
  const name = $("pName").value.trim(), group = $("pGroup").value.trim(), list = profList();
  if (!name) { msg("pMsg", t("prof.nameNeeded"), "err"); $("pName").focus(); return; }
  if (profEdit >= 0 && list[profEdit]) { list[profEdit].name = name; list[profEdit].group = group; msg("pMsg", t("prof.updated", { name: name }), "ok"); }
  else {
    if (list.length >= 32) { msg("pMsg", t("prof.max", { max: 32 }), "err"); return; }
    list.push(Object.assign({ id: profSlug(name), name: name, group: group }, profCapture()));
    msg("pMsg", t("prof.added", { name: name }), "ok");
  }
  profEdit = -1; profDelArmed = -1; $("pName").value = ""; $("pGroup").value = ""; profRender();
};
$("pCancel").onclick = profReset;
// Edit puts the name and group back in the boxes (Save changes keeps the brain it was saved with); Delete takes two clicks
$("pList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a]"); if (!b) return;
  const list = profList(), i = +b.closest(".profrow").dataset.i, p = list[i]; if (!p) return;
  if (b.dataset.a === "edit") { profEdit = i; profDelArmed = -1; $("pName").value = p.name; $("pGroup").value = p.group || ""; msg("pMsg", t("prof.editing", { name: p.name })); profRender(); $("pName").focus(); return; }
  if (profDelArmed !== i) { profDelArmed = i; profRender(); return; }
  list.splice(i, 1); profDelArmed = -1;
  if (setDraft.activeProfile === p.id) setDraft.activeProfile = "";
  if (profEdit === i) { profEdit = -1; $("pName").value = ""; $("pGroup").value = ""; } else if (profEdit > i) profEdit--;
  msg("pMsg", t("prof.deleted", { name: p.name })); profRender();
});
`;

export { SCRIPT_ADVANCED };
