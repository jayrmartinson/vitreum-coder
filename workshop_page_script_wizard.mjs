// workshop_page_script_wizard.mjs — the page's own script, part 5: the setup wizard (Day 2; Day 3A made the backend and
// the models a beginner's step; Pass 4B made it four steps, each Next waiting until that step is really done).
// It opens by itself while setup is not done (no workshop_config.json, or setupComplete is not true); Settings → Run
// Setup Wizard opens it any time.
//   1 workspace & look   2 AI engine: hardware, backend, engine install (workshop_page_script_wizard_guide.mjs)
//   3 your model (workshop_page_script_wizard_models.mjs)   4 project folder, backups, recall, start, summary
// The gates and the Browse… buttons: workshop_page_script_wizard_steps.mjs
// Finish sends one patch (PUT /api/config, setupComplete: true) and, with "Start the brain right now" on, starts it. An existing Demo's presets
// and privacy are kept.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_WIZARD = String.raw`// ---- the setup wizard ----
let wiz = { step: 1, d: null, type: "llamacpp", pick: null, cat: null, engineOk: false, modelOk: false, busyId: "" };
const BACKEND_KEYS = { llamacpp: "be.llamacpp", ollama: "be.ollama", lmstudio: "be.lmstudio", "openai-compat": "be.openai" };
async function openWizard() {
  try { await loadSettings(); } catch (e) { state(e.message); return; }
  const d = wiz.d = clone(SET.config), be = d.backend, sel = be.presets.find((p) => p.key === be.preset) || be.presets[0];
  wiz.type = be.type; wiz.pick = null; wiz.engineOk = false; wiz.modelOk = false; wiz.busyId = "";
  $("wWs").value = d.workspaceName;
  $("wLang").innerHTML = SET.locales.map((l) => "<option value='" + esc(l.code) + "'>" + esc(l.name) + " (" + esc(l.code) + ")</option>").join("") || "<option value='en'>English (en)</option>";
  $("wLang").value = d.language;
  lookCards($("wThemes"), d.theme, (id) => { wiz.d.theme = id; palRow("w", id === "custom"); if (id === "custom") palPreview(wiz.d.customPalette); }, d.customPalette);
  palBuild($("wPal"), () => wiz.d.customPalette, (p) => { wiz.d.customPalette = p; }); palRow("w", d.theme === "custom");
  $("wBackends").innerHTML = SET.backends.map((b) => "<button type='button' class='lookcard' role='radio' data-id='" + esc(b) + "' aria-pressed='" + (b === be.type) + "' aria-checked='" + (b === be.type) + "'><b>" + esc(t(BACKEND_KEYS[b])) + "</b>" + (b === "llamacpp" ? "<span class='berec'>" + esc(t("be.llamacppRec")) + "</span>" : "") + "<small>" + esc(t(BACKEND_KEYS[b] + "Note")) + "</small></button>").join("");
  $("wUrl").value = be.baseUrl; $("wServer").value = be.llamaServer || ""; $("wGguf").value = sel ? sel.model : ""; $("wLora").value = sel && sel.loras[0] ? sel.loras[0].path : "";
  $("wModel").value = be.model; $("wKey").value = be.apiKeyFile; $("wCtx").value = wizCtxStart(be.type);
  $("wDest").value = $("wDest").value || (d.root.replace(/[\\/]+$/, "") + (d.root.indexOf("/") === 0 ? "/" : "\\") + "Models");   // the server's checked default replaces it
  const hasRecall = I18N.vars.recall === true;
  $("wRoot").value = d.root; $("wArchive").value = d.folders.archive; $("wRecallRow").hidden = !hasRecall; $("wRecall").checked = hasRecall && d.recall.enabled; $("wHarness").value = d.harness.type;
  msg("wProbeOut", ""); msg("wMsg", ""); msg("wAuto", ""); $("wPicked").textContent = ""; $("wHas").innerHTML = ""; wizShowType(); wizStep(1); wizCheckModel();
  $("wizard").hidden = false; $("wWs").focus();
  loadHardware().then(wizHardware); wizCatalog();
}
function closeWizard() { $("wizard").hidden = true; wizPollStop(); if (SET) { applyTheme(SET.config.theme); palPreview(SET.config.customPalette); switchLocale(SET.config.language); } }
function refreshLocaleUi() {
  if (!$("wizard").hidden && wiz && wiz.d) {
    lookCards($("wThemes"), wiz.d.theme, (id) => { wiz.d.theme = id; palRow("w", id === "custom"); if (id === "custom") palPreview(wiz.d.customPalette); }, wiz.d.customPalette);
    [...$("wBackends").querySelectorAll("button[data-id]")].forEach((el) => {
      const b = el.dataset.id;
      if (!BACKEND_KEYS[b]) return;
      el.innerHTML = "<b>" + esc(t(BACKEND_KEYS[b])) + "</b>" + (b === "llamacpp" ? "<span class='berec'>" + esc(t("be.llamacppRec")) + "</span>" : "") + "<small>" + esc(t(BACKEND_KEYS[b] + "Note")) + "</small>";
    });
    wizGuide();
    if (wiz.step === 3) { wizRenderCatalog(); wizCheckModel(); }
    if (wiz.step === 4) wizSummary();
  }
  if (typeof setThreadBar === "function") setThreadBar();
  if (typeof projLocaleRefresh === "function") projLocaleRefresh();               // Projects (v1.1)
  if (typeof modelsRender === "function") modelsRender();                         // Settings → General → Coder Models (v1.1)
  if (typeof setKeyPref === "function") setKeyPref();
  if (typeof renderList === "function") renderList();
  if (setOpen && setDraft) {
    lookCards($("sThemes"), setDraft.theme, (id) => { setDraft.theme = id; palRow("s", id === "custom"); if (id === "custom") palPreview(setDraft.customPalette); }, setDraft.customPalette);
    const be = setDraft.backend || {};
    $("sKeyNote").textContent = be.apiKeyFile ? (be.apiKeySet ? t("set.keySet") : t("set.keyMissing")) : "";
  }
}
$("wLang").onchange = () => { if (wiz && wiz.d) wiz.d.language = $("wLang").value; switchLocale($("wLang").value); };
function wizShowType() {
  const ty = wiz.type;
  $("wLlama").hidden = ty !== "llamacpp"; $("wOwn").hidden = ty !== "llamacpp"; $("wApi").hidden = ty !== "openai-compat";
  $("wOther").hidden = ty === "llamacpp"; $("wHas").hidden = ty !== "ollama" && ty !== "lmstudio"; $("wCatWrap").hidden = ty === "openai-compat";
  $("wLlamaSrv").hidden = ty !== "llamacpp";
  $("wConn").open = ty === "openai-compat" || wiz.connOpen === true;          // a Custom API needs its address; the rest only if opened
  wizRenderCatalog(); wizGuide(); wizGate();
}
// the hardware band: each card, the total graphics memory (what the models are matched to), free memory now, RAM
function wizHardware() {
  const h = HW || {}, chips = [];
  (h.gpus || []).forEach((g) => chips.push("<span class='chip'>" + esc(t("wiz.gpuChip", { idx: g.idx, name: g.name, total: (g.totalMB / 1024).toFixed(1) })) + "</span>"));
  if (h.nvidia) {
    chips.push("<span class='chip hl'>" + esc(t("wiz.vramTotal", { gb: h.vram ? h.vram.totalGB.toFixed(1) : "?" })) + "</span>");
    chips.push("<span class='chip'>" + esc(t("wiz.vramFree", { gb: h.vram ? h.vram.freeGB.toFixed(1) : "?" })) + "</span>");
  }
  chips.push("<span class='chip" + (h.nvidia ? "" : " hl") + "'>" + esc(t("wiz.ramChip", { ram: (h.ram && h.ram.totalGB) || "?", threads: (h.cpu && h.cpu.threads) || "?" })) + "</span>");
  $("wHw").innerHTML = "<div class='chips'>" + chips.join("") + "</div>" + (h.nvidia ? "" : "<div class='warnline'>" + esc(t("wiz.noGpu")) + "</div>");
}
$("wBackends").onclick = (e) => {
  const b = e.target.closest(".lookcard"); if (!b) return;
  [...$("wBackends").children].forEach((x) => { x.setAttribute("aria-pressed", String(x === b)); x.setAttribute("aria-checked", String(x === b)); });
  const defs = SET.defaultUrls, was = wiz.type; wiz.type = b.dataset.id; wiz.pick = null; wiz.engineOk = false; $("wHas").innerHTML = "";
  if (!$("wUrl").value.trim() || $("wUrl").value.trim() === defs[was]) $("wUrl").value = defs[wiz.type] || "";
  $("wCtx").value = wizCtxStart(wiz.type);                                     // no model is picked for this engine yet (step 3 fills it in)
  msg("wProbeOut", ""); msg("wAuto", ""); $("wPicked").textContent = ""; wizShowType();
};
function wizStep(n) {
  wiz.step = n;
  ["w1", "w2", "w3", "w4"].forEach((id, i) => { $(id).hidden = i + 1 !== n; });
  $("wHw").hidden = n !== 2 && n !== 3;                                         // the hardware stays in view on both

  [...$("wSteps").children].forEach((li, i) => { if (i + 1 === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
  $("wBack").disabled = n === 1; $("wNext").hidden = n === 4; $("wSave").hidden = n !== 4;
  if (n === 3) { wizRenderCatalog(); wizCheckModel(); }
  if (n === 4) { wizStartNowDefault(); wizSummary(); }
  wizGate();
}
$("wBack").onclick = () => wizStep(Math.max(1, wiz.step - 1));
$("wNext").onclick = () => { if (!$("wNext").disabled && wizStepReady(wiz.step)) wizStep(Math.min(4, wiz.step + 1)); };
$("wClose").onclick = closeWizard;
$("wTest").onclick = async () => {
  const out = $("wProbeOut"); out.className = "probeout"; out.textContent = t("probe.asking");
  try {
    const j = await postJson("/api/backend/probe", { type: wiz.type, baseUrl: $("wUrl").value.trim(), apiKeyFile: $("wKey").value.trim() });
    // the wizard's own words (Pass 4B.2): Settings' launch wording means nothing here, and before the engine is installed
    // the honest answer is to install it first; once it is, Finish on step 4 starts it
    if (wiz.type === "llamacpp") {
      out.className = "probeout " + (j.running || wiz.engineOk ? "ok" : "err");
      out.textContent = j.running ? t("probe.llamaRunning") : wiz.engineOk ? t("wiz.testReady") : t("wiz.testNoEngine");
      return;
    }
    out.className = "probeout " + (j.ok ? "ok" : "err");
    if (!j.ok || !(j.models || []).length) { out.textContent = probeText(j); return; }
    $("wModels").innerHTML = j.models.map((m) => "<option value='" + esc(m.id) + "'></option>").join("");
    probeList(out, j.models, (m) => { $("wModel").value = m.id; wizGate(); });
    out.insertAdjacentText("afterbegin", probeText(j) + "  ");
  } catch (e) { out.className = "probeout err"; out.textContent = e.message; }
};
// one patch for the whole wizard; an existing preset with the same model file is reused, otherwise one is added. A model
// picked from the list brings its settings for this PC (context, KV cache, cards and split, thinking, samplers).
// Extra arguments (Step 3A): the catalog's tuning first, then every flag of the preset's own that the tuning doesn't set
// (a flag that may repeat, like -ot, stays unless it is the very same one); the same rule as mergeArgs() in workshop_catalog.mjs.
const WIZ_ALIAS = { "--parallel": "-np", "--batch-size": "-b", "--ubatch-size": "-ub", "--override-tensor": "-ot", "--ctx-size": "-c" };
const WIZ_REPEAT = ["-ot", "--override-kv", "--lora", "--lora-scaled", "--control-vector"];
function wizArgs(base, user) {
  const groups = (list) => { const out = []; (Array.isArray(list) ? list : []).forEach((a0) => { const a = String(a0); if (/^--?[A-Za-z]/.test(a) || !out.length) out.push([a]); else out[out.length - 1].push(a); }); return out; };
  const flag = (g) => { const f = g[0].split("=")[0]; return WIZ_ALIAS[f] || f; }, key = (g) => JSON.stringify([flag(g)].concat(g.slice(1)));
  const b = groups(base), flags = b.map(flag), same = b.map(key);
  const keep = groups(user).filter((g) => same.indexOf(key(g)) < 0 && (flags.indexOf(flag(g)) < 0 || WIZ_REPEAT.indexOf(flag(g)) >= 0));
  return [].concat(...b, ...keep);
}
function wizPatch() {
  const d = wiz.d, be = clone(d.backend), pk = wiz.pick; delete be.apiKeySet;
  const archiveWas = d.folders.archive, archive = $("wArchive").value.trim() || archiveWas;
  const allowed = d.folders.allowed.map((x) => (x.toLowerCase() === archiveWas.toLowerCase() ? archive : x));
  be.type = wiz.type; be.baseUrl = $("wUrl").value.trim();
  const ctx = Math.max(0, parseInt($("wCtx").value, 10) || 0);
  if (wiz.type === "llamacpp") {
    be.llamaServer = $("wServer").value.trim();
    const model = $("wGguf").value.trim(), lora = $("wLora").value.trim();
    if (model) {
      let p = be.presets.find((x) => x.model.toLowerCase() === model.toLowerCase());
      const rec = pk && model.toLowerCase().slice(-pk.hf.file.length) === pk.hf.file.toLowerCase() ? pk.rec : null;
      const cr = !rec && wiz.customRec && wiz.customRec.path === model.toLowerCase() ? wiz.customRec.rec : null;
      if (!p) {
        const used = be.presets.map((x) => x.key.toUpperCase()), key = "WABCDEFGHJKMNPRSTUVXYZ".split("").find((k) => used.indexOf(k) < 0);
        const cards = ((HW && HW.gpus) || []).map((g) => String(g.idx));
        p = { key: key, label: rec ? pk.label : model.split(/[\\/]/).pop().replace(/\.gguf$/i, ""), model: model, gpus: cards.length > 1 ? cards.join(",") : cards[0] || "", ctx: ctx || 32768, tensorSplit: "", loras: [],
          kvQuant: "q8_0", nCpuMoe: 0, flashAttn: true, gpuLayers: 99, enableThinking: null, sampling: {}, extraArgs: [], auto: true, minFreeMB: 0 };
        be.presets.push(p);
      }
      if (rec) Object.assign(p, { gpus: rec.gpus, tensorSplit: rec.tensorSplit, kvQuant: rec.kvQuant, flashAttn: rec.flashAttn, gpuLayers: rec.gpuLayers, enableThinking: rec.enableThinking, sampling: clone(rec.sampling), extraArgs: wizArgs(rec.extraArgs, p.extraArgs) });
      else if (cr) Object.assign(p, { gpus: cr.gpus, tensorSplit: cr.tensorSplit, kvQuant: cr.kvQuant, flashAttn: cr.flashAttn, gpuLayers: cr.gpuLayers });
      if (ctx) p.ctx = ctx;
      if (lora && !p.loras.some((l) => l.path.toLowerCase() === lora.toLowerCase())) p.loras.push({ path: lora, scale: 1, enabled: true });
      be.preset = p.key;
    }
  } else { be.model = $("wModel").value.trim(); be.ctx = ctx; be.apiKeyFile = wiz.type === "openai-compat" ? $("wKey").value.trim() : be.apiKeyFile; }
  const patch = { setupComplete: true, harness: { type: $("wHarness").value || "builtin" }, workspaceName: $("wWs").value.trim() || d.workspaceName, language: $("wLang").value || d.language, theme: d.theme, backend: be,
    folders: { archive: archive, allowed: allowed }, recall: { enabled: $("wRecallRow").hidden ? d.recall.enabled : $("wRecall").checked } };
  if (!palSame(d.customPalette, SET.config.customPalette)) patch.customPalette = d.customPalette;
  const root = $("wRoot").value.trim(); if (root && root !== d.root) patch.root = root;
  return patch;
}
function wizSummary() {
  const p = wizPatch(), be = p.backend, pr = be.presets.find((x) => x.key === be.preset), lora = $("wLora").value.trim();
  const rows = [[t("set.ws"), p.workspaceName], [t("set.theme"), t((SET.themes.find((x) => x.id === p.theme) || {}).nameKey || "")], [t("set.backend"), t(BACKEND_KEYS[be.type])]];
  if (be.type !== "llamacpp" || (SET && be.baseUrl !== SET.defaultUrls.llamacpp)) rows.push([t("set.url"), be.baseUrl]);
  rows.push([t("set.model"), be.type === "llamacpp" ? (pr ? pr.model : t("wiz.noModel")) : be.model || t("wiz.noModel")]);
  if (be.type === "llamacpp" && lora) rows.push([t("wiz.lora"), lora]);
  rows.push([t("set.ctx"), be.type === "llamacpp" ? (pr ? String(pr.ctx) : "–") : String(be.ctx || t("wiz.ctxDefault"))]);
  if (p.harness.type !== "builtin") rows.push([t("set.harness"), t("hn." + p.harness.type)]);
  rows.push([t("wiz.root"), p.root || wiz.d.root], [t("wiz.archive"), p.folders.archive]);
  if (!$("wRecallRow").hidden) rows.push([t("wiz.recall"), p.recall.enabled ? t("wiz.on") : t("wiz.off")]);
  $("wSummary").innerHTML = rows.map(([k, v]) => "<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>").join("");
}
["wRoot", "wArchive"].forEach((id) => $(id).addEventListener("input", () => { if (wiz.step === 4) wizSummary(); }));
$("wRecall").addEventListener("change", () => { if (wiz.step === 4) wizSummary(); });
$("wSave").onclick = async () => {
  $("wSave").disabled = true; msg("wMsg", t("set.saving"));
  try {
    const j = await putJson("/api/config", { patch: wizPatch() });
    SET = j; applyNames(j.config); applyTheme(j.config.theme); applyHarness(j.config.harness.type); LS.del("wl.theme");
    let started = "";
    if ($("wStartNow").checked && (j.config.backend.type === "llamacpp" ? !!j.config.backend.preset : j.config.backend.type === "ollama")) {
      msg("wMsg", t("wiz.starting"));
      try {
        const s = await (await api("/api/start-brain", { method: "POST" })).json();
        if (s && s.started) {
          started = " " + t("wiz.starting");
          try {
            cutAt = 0; bootAt = Date.now();
            if ($("brkText")) $("brkText").textContent = t("brain.starting");
            if (typeof scene === "function") scene();
            setTimeout(poll, 2500); setTimeout(poll, 6000); setTimeout(poll, 12000);
          } catch (e) {}
        }
      } catch (e) {}
    }
    $("wizard").hidden = true; wizPollStop(); state(t("wiz.saved") + started + restartNote(j.restart)); poll();
    if (!LS.get("wl.guideSeen")) openGuide();
  } catch (e) { msg("wMsg", e.message, "err"); }
  finally { $("wSave").disabled = false; }
};
let guideStep = 0;
function guideShow(n) {
  const slides = $("guide").querySelectorAll(".gslide");
  guideStep = Math.max(0, Math.min(slides.length - 1, n));
  slides.forEach((s, i) => { s.hidden = i !== guideStep; });
  $("gStep").textContent = (guideStep + 1) + " / " + slides.length;
  $("gBack").hidden = guideStep === 0;
  $("gNext").hidden = guideStep === slides.length - 1;
  $("gDone").hidden = guideStep !== slides.length - 1;
}
function openGuide() { $("guide").hidden = false; guideShow(0); $("gNext").focus(); }
function closeGuide() { LS.set("wl.guideSeen", "1"); $("guide").hidden = true; }
$("gBack").onclick = () => guideShow(guideStep - 1);
$("gNext").onclick = () => guideShow(guideStep + 1);
$("gSkip").onclick = $("gClose").onclick = $("gDone").onclick = closeGuide;
$("guide").onclick = (e) => { if (e.target === $("guide")) closeGuide(); };
`;

export { SCRIPT_WIZARD };
