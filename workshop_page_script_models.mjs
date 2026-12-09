// workshop_page_script_models.mjs — Settings → General → Coder Models (Dec 7, 2026): the llama.cpp presets as a plain list
// with + Add Model…, Set Default, Tune and Remove. Part of the Workshop Lead page (workshop_page.mjs joins the parts).
// - Add: + Add Model… opens the panel only; Browse .gguf… opens the computer's own picker (POST /api/wizard/browse, kind
//   "gguf"; a typed path where there is none), and a picked file is read at once:
//   POST /api/wizard/model-file reads the file and says how it fits this PC; the name and a short key that never collides
//   are made for the person, the cards, context and memory settings come from that fit (safe defaults where it says nothing).
// - Every change here is saved at once with PUT /api/config { patch: { backend: { presets, preset } } }: only those two
//   fields (the Lead merges the rest of backend from the file), never the page's whole Save. Unsaved model edits in
//   Settings → Advanced go along only when the person says so; other unsaved Settings stay in the draft for Save.
// - Remove never touches the .gguf file; a model that is running keeps running until the brain is switched or stopped.
// Words: the language files (models.*) through t(). String.raw: no ${…} and no backticks inside.

const SCRIPT_MODELS = String.raw`// ---- Settings → General → Coder Models (Dec 7, 2026) ----
const MODELS_MAX = 20;
let modelsAdd = null;                                                              // the open Add panel: { path, info, label, key, busy, fit }
let modelsBusy = false;                                                            // a Remove question or save is under way
// ---- models: pure helpers (the self-test runs these as they are) ----
// a short key (1-8 letters and digits) from the name, never one already used (any case): "Qwen3 Coder 30B" -> "QC30"
function modelKeyFor(label, used) {
  const taken = (used || []).map((k) => String(k).toUpperCase());
  const words = String(label || "").toUpperCase().replace(/\.GGUF$/, "").split(/[^A-Z0-9]+/).filter(Boolean);
  let base = words.map((w) => (/^[0-9]/.test(w) ? w.replace(/[^0-9]/g, "").slice(0, 3) : w.charAt(0))).join("").slice(0, 6);
  if (!/^[A-Z0-9]{1,8}$/.test(base)) base = "M";
  if (taken.indexOf(base) < 0) return base;
  for (let n = 2; n < 1000000; n++) { const s = String(n), k = base.slice(0, 8 - s.length) + s; if (taken.indexOf(k) < 0) return k; }
  return "M";
}
// a readable name from the file: "Qwen3-Coder-30B-A3B-Q4_K_M-00001-of-00002.gguf" -> "Qwen3-Coder-30B-A3B-Q4 K M"
function modelLabelFrom(file) {
  const n = String(file || "").split(/[\\/]/).pop().replace(/\.gguf$/i, "").replace(/-\d{5}-of-\d{5}$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return (n || "My model").slice(0, 120);
}
// the list without one model; the default moves to the first one left (or none), so the settings check always accepts it
function presetsAfterRemove(presets, preset, key) {
  const K = String(key).toUpperCase(), list = (presets || []).filter((p) => String(p.key).toUpperCase() !== K);
  const keep = preset && list.some((p) => String(p.key).toUpperCase() === String(preset).toUpperCase()) ? preset : (list[0] ? list[0].key : "");
  return { presets: list, preset: keep };
}
// the soft guardrail: a model too big for this PC is added only with "Add anyway" ticked
function modelsCanSave(a) { return !!(a && a.info && !a.busy && (a.fit !== "too-big" || a.anyway === true)); }
// the list with one more model; it becomes the default when there is none, except a too-big one while other models exist
function presetsAfterAdd(presets, preset, p, fit) {
  const list = (presets || []).concat([p]);
  return { presets: list, preset: preset || (fit === "too-big" && (presets || []).length ? "" : p.key) };
}
// Thinking for a new model (Dec 8, 2026): Off for a small one (4B or less: those that think by default tend to loop on
// and on), the model's own default for the rest. The dropdown's "" | "off" | "on" -> the preset's null | false | true
function thinkingDefault(paramsB) { const b = Number(paramsB); return b > 0 && b <= 4 ? "off" : ""; }
function thinkingValue(v) { return v === "on" ? true : v === "off" ? false : null; }
// ---- end of the pure helpers ----
let modelsNoPicker = false;                                                        // set when /api/wizard/browse says this PC has no picker
const modelsSaved = () => (SET && SET.config && SET.config.backend) || { presets: [], preset: "" };
function modelSummary(p) {
  const f = String(p.model || "").split(/[\\/]/).pop() || t("models.noFile");
  const g = p.gpus ? t(p.gpus.indexOf(",") >= 0 ? "models.gpus" : "models.gpu", { gpus: p.gpus }) : t("models.allGpus");
  return f + " · " + (p.ctx ? t("models.ctxK", { k: Math.round(p.ctx / 1024) }) : t("models.ctxDefault")) + " · " + g;
}
function modelRunning(key) {
  if (!brainOk) return false;
  const K = String(key).toUpperCase(), a = (PROFILES || []).find((x) => x.id === activeProf);
  return activeProf.toUpperCase() === "PRESET:" + K || !!(a && String(a.preset || "").toUpperCase() === K);
}
function modelsAddHtml() {
  // the file box with Browse .gguf… right beside it (hidden only once /api/wizard/browse has said this PC has no picker)
  const a = modelsAdd;
  let h = "<div class='mpanel'><div class='frow mfile'><input class='mpath' spellcheck='false' aria-label='" + esc(t("models.fileAria")) + "' placeholder='" + esc(t("models.filePh")) + "' value='" + esc(a.path || "") + "'>"
    + "<button type='button' class='sbtn primary mbrowse' data-m='pick'" + (modelsNoPicker ? " hidden" : "") + ">" + esc(t("models.browse")) + "</button><button type='button' class='sbtn' data-m='check'>" + esc(t("models.check")) + "</button></div>";
  if (a.busy) h += "<p class='fnote'>" + esc(t("models.reading")) + "</p>";
  if (a.info) {
    h += "<p class='mfit " + esc(a.fit || "") + "'>" + esc(a.fitText || "") + "</p>"
      + (a.fit === "too-big" ? "<label class='manyway'><input type='checkbox' data-m='anyway'" + (a.anyway ? " checked" : "") + "> " + esc(t("models.anyway")) + "</label>" : "")
      + "<div class='frow'><label>" + esc(t("models.name")) + "</label><input class='mlabel' maxlength='120' spellcheck='false' aria-label='" + esc(t("models.name")) + "' value='" + esc(a.label || "") + "'></div>"
      + "<div class='frow'><label>" + esc(t("adv.think")) + "</label><select class='mthink' aria-label='" + esc(t("adv.think")) + "'>" + [["", t("models.thinkDefault")], ["off", t("models.off")], ["on", t("models.on")]].map((o) => "<option value='" + o[0] + "'" + ((a.think || "") === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>").join("")
      + "</select>" + (thinkingDefault(a.info.paramsB) === "off" ? "<span class='fnote'>" + esc(t("models.thinkNote")) + "</span>" : "") + "</div>"
      + "<p class='fnote'>" + esc(t("models.keyNote", { key: "\u0001" })).replace("\u0001", "<b>" + esc(a.key || "") + "</b>") + "</p>";
  }
  return h + "<div class='frow'><button type='button' class='sbtn primary' data-m='save'" + (modelsCanSave(a) ? "" : " disabled") + ">" + esc(t("models.addSave")) + "</button><button type='button' class='sbtn' data-m='cancel'>" + esc(t("set.cancel")) + "</button></div></div>";
}
function modelsRender(note, kind) {
  const box = $("sModelsBox"); if (!box || !SET) return;
  const on = $("sBackend").value === "llamacpp"; box.hidden = !on; if (!on) { box.innerHTML = ""; return; }
  const be = modelsSaved(), list = be.presets || [], full = list.length >= MODELS_MAX;
  box.innerHTML = "<div class='mhead'><h4>" + esc(t("models.title")) + "</h4><span class='grow2'></span><button type='button' class='sbtn primary madd' data-m='add'"
    + (full ? " disabled title='" + esc(t("models.full", { max: MODELS_MAX })) + "'" : " title='" + esc(t("models.addTip")) + "'") + ">" + esc(t("models.add")) + "</button></div>"
    + (modelsAdd ? modelsAddHtml() : "")
    + (list.length ? "<div class='mlist'>" + list.map((p) => {
      const def = !!be.preset && String(p.key).toUpperCase() === String(be.preset).toUpperCase();
      return "<div class='mrow' data-key='" + esc(p.key) + "'><div class='mtext'><div class='mname'>" + esc(p.label || p.key) + (def ? " <span class='mdef'>" + esc(t("models.default")) + "</span>" : "") + (modelRunning(p.key) ? " <span class='mrun'>" + esc(t("models.running")) + "</span>" : "")
        + "</div><div class='msum'>" + esc(modelSummary(p)) + "</div></div><div class='macts'>" + (def ? "" : "<button type='button' class='sbtn' data-m='default'>" + esc(t("models.setDefault")) + "</button>")
        + "<button type='button' class='sbtn' data-m='tune'>" + esc(t("models.tune")) + "</button><button type='button' class='sbtn mrm' data-m='remove'>" + esc(t("adv.remove")) + "</button></div></div>";
    }).join("") + "</div>" : "<p class='fnote'>" + esc(t("models.none")) + "</p>")
    + "<div class='mmsg" + (kind ? " " + kind : "") + "' role='status'>" + esc(note || "") + "</div>";
}
function modelsReset() { modelsAdd = null; modelsRender(); }                        // Settings opened, or the kind of brain changed
// the file -> how it fits, a name and a key (POST /api/wizard/model-file)
async function modelsCheck(path) {
  const a = modelsAdd; if (!a) return;
  a.path = String(path || "").trim(); a.info = null;
  if (!/\.gguf$/i.test(a.path)) { modelsRender(t("models.notGguf"), "err"); return; }
  if ((modelsSaved().presets || []).some((p) => String(p.model).toLowerCase() === a.path.toLowerCase())) { modelsRender(t("models.dup"), "err"); return; }
  a.busy = true; modelsRender();
  try {
    const j = await postJson("/api/wizard/model-file", { path: a.path });
    if (!j.ok) { a.busy = false; modelsRender(t("models.unreadable"), "err"); return; }
    const used = (modelsSaved().presets || []).concat((setDraft && setDraft.backend.presets) || []).map((p) => p.key);
    a.info = j; a.label = modelLabelFrom(a.path); a.key = modelKeyFor(a.label, used); a.fit = j.fit || ""; a.anyway = false; a.think = thinkingDefault(j.paramsB);
    const pb = Number(j.paramsB) || 0, pn = pb >= 1 ? t("models.billion", { n: Math.round(pb * 10) / 10 }) : pb > 0 ? t("models.million", { n: Math.round(pb * 1000) }) : "";
    a.fitText = t("models.size", { gb: j.sizeGB || "?" }) + (pn ? t("models.params", { n: pn }) + (j.paramsSource ? t("models.paramsFrom", { src: j.paramsSource }) : "") : "") + ". " + t(j.fit === "easy" ? "models.fitEasy" : j.fit === "tight" ? "models.fitTight"
      : j.fit === "too-big" ? "models.fitTooBig" : "models.fitUnknown")
      + (Array.isArray(j.summary) && j.summary.length ? t("models.setUpFor", { list: j.summary.join(", ") }) : "");
  } catch (e) { modelsRender(e.message, "err"); }
  finally { if (modelsAdd) { a.busy = false; modelsRender(); } }
}
// the new preset: the fit's settings where it gave them, safe ones where not (the Lead checks every value again)
function modelPresetFrom(a) {
  const r = (a.info && a.info.rec) || {}, cards = ((HW && HW.gpus) || []).map((g) => String(g.idx));
  return { key: a.key, label: String(a.label || modelLabelFrom(a.path)).trim().slice(0, 120) || "My model", model: a.path,
    gpus: typeof r.gpus === "string" ? r.gpus : (cards.length > 1 ? cards.join(",") : cards[0] || ""), ctx: Number.isInteger(r.ctx) && r.ctx > 0 ? r.ctx : 32768,
    tensorSplit: typeof r.tensorSplit === "string" ? r.tensorSplit : "", loras: [], kvQuant: typeof r.kvQuant === "string" ? r.kvQuant : "q8_0",
    nCpuMoe: Number.isInteger(r.nCpuMoe) ? r.nCpuMoe : 0, flashAttn: typeof r.flashAttn === "boolean" ? r.flashAttn : true, gpuLayers: Number.isInteger(r.gpuLayers) ? r.gpuLayers : 99,
    enableThinking: thinkingValue(a.think), sampling: {}, extraArgs: Array.isArray(r.extraArgs) ? r.extraArgs.filter((x) => typeof x === "string") : [], auto: true, minFreeMB: 0 };
}
// one immediate save of the models: change(base) -> { presets, preset }. base is the saved list, or the draft's when the person
// agrees to save their unsaved model edits from Settings → Advanced (and the General tab's preset choice) along with it
async function modelsSave(change, okNote) {
  advCommit();
  const saved = modelsSaved(), dirty = JSON.stringify(setDraft.backend.presets) !== JSON.stringify(saved.presets || []) || ($("sPreset").value || "") !== (saved.preset || "");
  if (dirty && !(await vConfirm({ title: t("models.unsavedTitle"), message: t("models.unsavedMsg"),
    detail: t("models.unsavedDetail"), confirmLabel: t("models.saveBoth"), cancelLabel: t("models.notYet") }))) return false;
  const base = dirty ? { presets: clone(setDraft.backend.presets), preset: $("sPreset").value || "" } : { presets: clone(saved.presets || []), preset: saved.preset || "" };
  const res = change(base);
  try {
    const j = await putJson("/api/config", { patch: { backend: { presets: res.presets, preset: res.preset } } });
    SET = j; setDraft.backend.presets = clone(j.config.backend.presets); setDraft.backend.preset = j.config.backend.preset;
    modelsSync(); modelsRender(okNote, "ok"); poll();
    return true;
  } catch (e) { modelsRender(t("models.notSaved", { error: e.message }), "err"); return false; }
}
// the rest of Settings follows: the General tab's preset choice and Settings → Advanced's list (from the draft)
function modelsSync() {
  const be = setDraft.backend, keepKey = (be.presets[advAt] || {}).key;
  $("sPreset").innerHTML = "<option value=''>" + esc(t("set.presetNone")) + "</option>" + be.presets.map((p) => "<option value='" + esc(p.key) + "'>" + esc(p.key + " · " + (p.label || p.model)) + "</option>").join("");
  $("sPreset").value = be.preset || "";
  advAt = be.presets.length ? Math.max(0, be.presets.findIndex((p) => p.key === keepKey)) : -1;
  advPresetList(); advFill();
}
$("sModelsBox").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-m]"); if (!b || b.disabled) return;
  const m = b.dataset.m, row = b.closest(".mrow"), key = row ? row.dataset.key : "";
  if (m === "add") {                                                               // only the panel: the picker opens on Browse .gguf…
    modelsAdd = { path: "" }; modelsRender();
    const f = $("sModelsBox").querySelector("[data-m=pick]:not([hidden])") || $("sModelsBox").querySelector(".mpath"); if (f) f.focus();
    return;
  }
  if (m === "cancel") { modelsAdd = null; modelsRender(); return; }
  if (m === "check") { const i = $("sModelsBox").querySelector(".mpath"); await modelsCheck(i ? i.value : ""); return; }
  if (m === "pick") {
    b.disabled = true;
    try {
      const j = await postJson("/api/wizard/browse", { kind: "gguf", initialDir: wizDirOf(modelsAdd && modelsAdd.path) || wizDirOf((modelsSaved().presets[0] || {}).model) });
      if (j.path) await modelsCheck(j.path);                                     // read at once: no Check click needed
      else if (j.error) modelsRender(j.error, "err");
      else if (j.supported === false) { modelsNoPicker = true; modelsRender(t("models.noPicker"), "err"); }
    } catch (er) { modelsRender(er.message, "err"); } finally { b.disabled = false; }
    return;
  }
  if (m === "save" && modelsAdd && modelsCanSave(modelsAdd)) {
    const a = modelsAdd, label = (($("sModelsBox").querySelector(".mlabel") || {}).value || a.label || "").trim(); a.label = label || modelLabelFrom(a.path);
    const ok = await modelsSave((base) => {
      const p = modelPresetFrom(a), used = base.presets.map((x) => x.key);       // the key made earlier, unless it was taken meanwhile
      if (used.some((k) => String(k).toUpperCase() === String(p.key).toUpperCase())) p.key = modelKeyFor(p.label, used);
      return presetsAfterAdd(base.presets, base.preset, p, a.fit);                // a too-big one never takes over the default
    }, t("models.added", { name: a.label }));
    if (ok) { modelsAdd = null; modelsRender(t("models.added", { name: a.label }), "ok"); }
    return;
  }
  const p = (modelsSaved().presets || []).find((x) => x.key === key); if (!p) return;
  if (m === "default") { await modelsSave((base) => ({ presets: base.presets, preset: p.key }), t("models.isDefault", { name: p.label })); return; }
  if (m === "tune") {
    advCommit(); setTab("adv");
    advAt = Math.max(0, setDraft.backend.presets.findIndex((x) => String(x.key).toUpperCase() === String(p.key).toUpperCase())); advPresetList(); advFill();
    return;
  }
  if (m === "remove") {
    const users = (PROFILES || []).filter((x) => !x.virtual && x.backend === "llamacpp" && String(x.preset || "").toUpperCase() === String(p.key).toUpperCase()).map((x) => x.name);
    const notes = [];
    if (modelRunning(p.key)) notes.push(t("models.rmRunning"));
    if (users.length) notes.push(t("models.rmProfiles", { list: users.join(", ") }));
    if (modelsBusy) return;                                                        // one Remove at a time (the question is a Promise now)
    modelsBusy = true;
    try {
      if (!(await vConfirm({ title: t("models.rmTitle"), message: t("models.rmMsg", { name: p.label || p.key }),
        detail: notes.join("\n\n"), confirmLabel: t("adv.remove"), danger: true }))) return;
      if (!(modelsSaved().presets || []).some((x) => x.key === p.key)) return;      // already gone meanwhile
      await modelsSave((base) => presetsAfterRemove(base.presets, base.preset, p.key), t("models.removed", { name: p.label || p.key }));
    } finally { modelsBusy = false; }
  }
});
$("sModelsBox").addEventListener("change", (e) => {                                 // "Add anyway" (too big): Add & Save follows the tick
  if (modelsAdd && e.target.closest(".mthink")) { modelsAdd.think = e.target.value; return; }   // the Thinking choice, kept for Add & Save
  if (!modelsAdd || !e.target.closest("[data-m=anyway]")) return;
  modelsAdd.anyway = e.target.checked; const s = $("sModelsBox").querySelector("[data-m=save]"); if (s) s.disabled = !modelsCanSave(modelsAdd);
});
$("sModelsBox").addEventListener("input", (e) => { if (!modelsAdd) return; if (e.target.closest(".mpath")) modelsAdd.path = e.target.value; else if (e.target.closest(".mlabel")) modelsAdd.label = e.target.value; });
$("sModelsBox").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest(".mpath")) { e.preventDefault(); modelsCheck(e.target.value); } });`;

export { SCRIPT_MODELS };
