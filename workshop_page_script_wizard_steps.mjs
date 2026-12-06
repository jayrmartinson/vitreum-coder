// workshop_page_script_wizard_steps.mjs — the page's own script, part 8 (Pass 4B, Nov 20, 2026): what each wizard step
// needs before Next lets the person on, and the Browse… buttons.
//   step 2 (AI engine): llama.cpp's engine found or running; Ollama / LM Studio answering; a Custom API with a proper
//     http(s) address. Step 3 (your model): llama.cpp: a .gguf that is really there (downloaded here, picked with
//     Browse… or a scan, or typed and checked); Ollama: a model Ollama has; LM Studio / Custom API: a model name.
//   Until then Next stays off and a short line beside it says what is missing.
//   Browse…: the computer's own folder / file picker (POST /api/wizard/browse); the buttons only show where there is one.
//   Nov 28, 2026: step 2's API key file has one too (kind "file"); the context window moved to step 3 (#wCtxRow), filled
//   in from the model picked, with a short note under it (wizCtxNote).
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_WIZARD_STEPS = String.raw`// ---- the wizard's steps: what each one needs ----
function wizUrlOk() { try { const u = new URL($("wUrl").value.trim()); return (u.protocol === "http:" || u.protocol === "https:") && !!u.hostname; } catch (e) { return false; } }
const wizKey = (x) => String(x || "").toLowerCase().replace(/:latest$/, "");
function wizHasModel(m) { return wizHas.some((h) => wizKey(h) === wizKey(m)); }
function wizStepReady(n) {
  const ty = wiz.type, m = $("wModel").value.trim();
  if (n === 2) return ty === "openai-compat" ? wizUrlOk() : wiz.engineOk === true;
  if (n === 3) return ty === "llamacpp" ? wiz.modelOk === true : ty === "ollama" ? !!m && wizHasModel(m) : !!m;
  return true;
}
const WIZ_HINTS = { 2: { llamacpp: "wiz.hint2", ollama: "wiz.hint2", lmstudio: "wiz.hint2", "openai-compat": "wiz.hint2api" },
  3: { llamacpp: "wiz.hint3", ollama: "wiz.hint3ollama", lmstudio: "wiz.hint3name", "openai-compat": "wiz.hint3name" } };
function wizGate() {
  const n = wiz.step, ok = wizStepReady(n); wizCtxNote();
  $("wNext").disabled = !ok;
  $("wHint").textContent = ok || !WIZ_HINTS[n] ? "" : t(WIZ_HINTS[n][wiz.type] || "wiz.hint2");
}
// llama.cpp's model: is the .gguf in the box really there? (a quick look on the server; the latest answer wins)
let wizCheckN = 0, wizCheckT = null;
async function wizCheckModel() {
  const n = ++wizCheckN, p = $("wGguf").value.trim();
  if (wiz.type !== "llamacpp" || !p) { wiz.modelOk = false; wiz.customRec = null; wizGate(); wizSelLine(); return; }
  let j = null; try { j = await postJson("/api/wizard/model-file", { path: p }); } catch (e) {}
  if (n !== wizCheckN) return;
  const ok = !!(j && j.ok === true);
  if (ok && !wiz.pick && j.rec && j.rec.ctx) {
    wiz.customRec = { label: p.split(/[\\/]/).pop().replace(/\.gguf$/i, ""), path: p.toLowerCase(), rec: j.rec };
    if (wiz.ctxAuto) { $("wCtx").value = j.rec.ctx; wiz.ctxAuto = false; }
  } else if (!ok) wiz.customRec = null;
  wiz.modelOk = ok; wizGate(); wizRenderCatalog(); wizSelLine();               // the card's tick and the line follow the file
}
$("wGguf").addEventListener("input", () => { wiz.pick = null; wiz.customRec = null; wiz.ctxAuto = true; wiz.modelOk = false; wizGate(); clearTimeout(wizCheckT); wizCheckT = setTimeout(wizCheckModel, 400); });
["wUrl", "wModel"].forEach((id) => $(id).addEventListener("input", wizGate));
// a .gguf picked with Browse… or a scan: it is the model now; a catalog file brings its settings for this PC
function wizPickGguf(p) {
  $("wGguf").value = p;
  const name = p.split(/[\\/]/).pop().toLowerCase(), m = wiz.cat && wiz.cat.models.find((x) => x.hf.file.toLowerCase() === name);
  wiz.pick = m || null; $("wCtx").value = m ? m.rec.ctx : 32768;              // a model the catalog doesn't know starts at 32k
  wiz.customRec = null; wiz.ctxAuto = !m;
  wiz.modelOk = true; msg("wAuto", t("wiz.picked", { name: p.split(/[\\/]/).pop() }), "ok big");
  $("wPicked").textContent = p.split(/[\\/]/).pop();                          // the chosen file, by its button
  wizRenderCatalog(); wizGate(); wizCheckModel();
}
// ---- Browse… ----
function wizBrowseShow() { document.querySelectorAll("#wizard [data-browse]").forEach((b) => { b.hidden = !(wiz.cat && wiz.cat.canBrowse); }); }
function wizDirOf(v) { const s = String(v || "").trim(); return /\.[a-z0-9]{1,6}$/i.test(s) ? s.replace(/[\\/][^\\/]*$/, "") : s; }
$("wizard").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-browse]"); if (!b || b.disabled) return;
  const box = $(b.dataset.for), label = b.textContent;
  b.disabled = true; b.textContent = t("wiz.browsing");
  // where a picker error is said: step 4's footer line; step 2's connection line (the API key file's Browse…: that panel is
  // open by itself for a Custom API, the only engine with a key file); step 3's selection line
  const errOut = (wiz.step === 1 || wiz.step === 4) ? "wMsg" : wiz.step === 2 ? "wProbeOut" : "wAuto", errCls = errOut === "wProbeOut" ? "probeout err" : "err";
  try {
    const j = await postJson("/api/wizard/browse", { kind: b.dataset.browse, initialDir: wizDirOf(box.value) || wizDirOf($("wDest").value) });
    if (j.error) { msg(errOut, j.error, errCls); if (errOut === "wProbeOut") wiz.browseErr = j.error; }
    // a good pick clears an old picker error (on step 2 only its own, never a Test connection result)
    else if (j.path) { if (wiz.step === 1 || wiz.step === 4) msg("wMsg", ""); if (wiz.step === 2 && wiz.browseErr && $("wProbeOut").textContent === wiz.browseErr) msg("wProbeOut", ""); if (b.dataset.for === "wGguf") wizPickGguf(j.path); else { box.value = j.path; box.dispatchEvent(new Event("input")); if (b.dataset.for === "wServer" && typeof wizCheckServer === "function") wizCheckServer(); } }
  } catch (err) { msg(errOut, err.message, errCls); if (errOut === "wProbeOut") wiz.browseErr = err.message; }
  finally { b.disabled = false; b.textContent = label; }
});
// ---- the context window (step 3, Nov 28, 2026) ----
// before a model is picked: what was saved for this engine, else 32k for llama.cpp and 0 (the engine's own default) for
// the others; picking a model then fills in its recommended setting for this PC (wizUse, wizPickGguf); it stays editable
function wizCtxStart(type) {
  const be = wiz.d.backend, sel = be.presets.find((p) => p.key === be.preset) || be.presets[0];
  if (type === "llamacpp") return be.type === "llamacpp" && sel ? sel.ctx : 32768;
  return be.type === type ? be.ctx || 0 : 0;
}
// the note under it: "recommended for <model>" while it holds the picked model's setting, else that it can be changed
function wizCtxNote() {
  const p = wiz.pick, c = !p && wiz.type === "llamacpp" ? wiz.customRec : null, val = String($("wCtx").value).trim();
  const isRec = p && wiz.type !== "openai-compat" && val === String(p.rec.ctx);
  const isCustom = !isRec && c && val === String(c.rec.ctx);
  const el = $("wCtxNote");
  if (el.style) el.style.color = isCustom ? "#d4881c" : "";
  el.textContent = isRec ? t("wiz.ctxRec", { name: p.label }) : isCustom ? t("wiz.ctxCustom", { name: c.label }) : t(wiz.type === "openai-compat" ? "wiz.ctxApi" : "wiz.ctxOwn");
}
$("wCtx").addEventListener("input", wizCtxNote);
$("wCtx").addEventListener("input", () => { wiz.ctxAuto = false; });
`;

export { SCRIPT_WIZARD_STEPS };
