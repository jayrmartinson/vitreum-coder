// workshop_page_script_settings.mjs — the page's own script, part 3 (Day 2): Settings → General (the look is picked here),
// plus what the Advanced tab and the wizard share (reading and saving the settings, the look cards, probing a brain).
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_SETTINGS = String.raw`// ---- Day 2: looks, Settings, the setup wizard (the look is picked in Settings; Day 3A took the palette button away). Saved through PUT /api/config; nothing here holds an API key ----
let SET = null, setDraft = null, setOpen = false, HW = null;
const clone = (o) => JSON.parse(JSON.stringify(o));
async function putJson(p, body) {
  const r = await api(p, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
async function postJson(p, body) {
  const r = await api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
async function loadSettings() { SET = await (await api("/api/config")).json(); return SET; }
async function loadHardware() { try { HW = await (await api("/api/hardware")).json(); } catch (e) { HW = { gpus: [], nvidia: false, cpu: {}, ram: {} }; } return HW; }
async function loadBenchLedger() {
  const el = $("sOptHistory"); if (!el) return;
  try {
    const j = await (await api("/api/bench-ledger")).json();
    const rows = (j && Array.isArray(j.entries) ? j.entries : []).slice(0, 5);
    if (!rows.length) { el.textContent = t("opt.histNone"); return; }
    el.innerHTML = "<b>" + esc(t("opt.histTitle", { n: rows.length })) + "</b><br>" + rows.map(function (e) {
      let when = String(e.timestamp || "");
      try { if (e.timestamp) when = new Date(e.timestamp).toLocaleString(); } catch {}
      const pp = (e.pp != null ? e.pp : e.benchPp), tg = (e.tg != null ? e.tg : e.benchTg);
      const vram = (e.vramUsedMiB != null) ? " · " + esc(Math.round(e.vramUsedMiB) + " MiB VRAM") : "";
      const spill = e.spillWarning ? " · <b>" + esc(t("opt.histSpill")) + "</b>" : "";
      return esc(when + " · " + (e.preset || "?") + " · " + (e.flags || "") + " · " + (pp != null ? pp + " pp" : "?") + " / " + (tg != null ? tg + " tg" : "?") + " tok/s") + vram + spill;
    }).join("<br>");
  } catch { el.textContent = ""; }
}
function msg(id, text, kind) { const el = $(id); el.textContent = text || ""; el.className = kind || ""; }
// ---- the five looks (Pass 5A: "custom", the user's own six colours; its builder is workshop_page_script_palette.mjs) ----
const LOOKS = ["lab", "clean-dark", "clean-light", "terminal", "custom"];
function applyTheme(id) { if (LOOKS.indexOf(id) >= 0) document.documentElement.dataset.theme = id; }
function swatch(th, pal) { if (th.id === "custom") return palSwatch(pal || PAL.PRESETS["clean-dark"]); return "<span class='sw'>" + th.swatch.map((c) => "<i style='background:" + esc(c) + "'></i>").join("") + "</span>"; }
function lookCards(box, current, onPick, pal) {
  box.innerHTML = SET.themes.map((th) => "<button type='button' class='lookcard' data-id='" + esc(th.id) + "' aria-pressed='" + (th.id === current) + "'>" + swatch(th, pal) + "<b>" + esc(t(th.nameKey)) + "</b><small>" + esc(t(th.noteKey)) + "</small></button>").join("");
  box.onclick = (e) => { const b = e.target.closest(".lookcard"); if (!b) return; [...box.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b))); applyTheme(b.dataset.id); onPick(b.dataset.id); };
}
// ---- skin packs (Dec 5, 2026): drop-in folders in <app>\skins\, checked on the server (workshop_skins.mjs). Picking one moves
// the look to the pack's base look; Save applies it at once (<html data-skin> and <style id=skinCss>), no reload needed ----
const skinLine = (s) => [s.author ? t("skin.by", { author: s.author }) : "", s.description || ""].filter(Boolean).join(" · ");
function skinOptions(list, current) {
  const have = list.some((s) => s.id === current);
  $("sSkin").innerHTML = "<option value=''>" + esc(t("skin.none")) + "</option>" + list.map((s) => "<option value='" + esc(s.id) + "' title='" + esc(skinLine(s)) + "'>" + esc(s.name) + "</option>").join("")
    + (current && !have ? "<option value='" + esc(current) + "'>" + esc(t("skin.missing", { id: current })) + "</option>" : "");
  $("sSkin").value = current || ""; skinInfo();
}
function skinInfo() { const s = ((SET && SET.skins) || []).find((x) => x.id === $("sSkin").value); $("sSkinInfo").textContent = s ? skinLine(s) : ""; }
$("sSkin").onchange = () => {
  setDraft.skin = $("sSkin").value; skinInfo();
  const s = (SET.skins || []).find((x) => x.id === setDraft.skin);
  if (s && s.baseTheme && LOOKS.indexOf(s.baseTheme) >= 0 && s.baseTheme !== setDraft.theme) {
    setDraft.theme = s.baseTheme; applyTheme(s.baseTheme); palRow("s", s.baseTheme === "custom");
    [...$("sThemes").children].forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.id === s.baseTheme)));
  }
};
$("sSkinRefresh").onclick = async () => {
  try { const j = await (await api("/api/skins")).json(); SET.skins = j.skins || []; skinOptions(SET.skins, $("sSkin").value); msg("sMsg", t("skin.found", { n: SET.skins.length })); }
  catch (e) { msg("sMsg", e.message, "err"); }
};
// ---- shareable setup bundles (Dec 5, 2026; workshop_bundles.mjs): Export downloads the bundle; Import sends a .json file to
// the server, which checks it, saves it (with a backup) and answers with what changed; the look follows at once ----
$("sBundleExport").onclick = async () => {
  try {
    const r = await api("/api/bundle/export"), j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    const url = URL.createObjectURL(new Blob([JSON.stringify(j.bundle, null, 2) + "\n"], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = j.filename || "vitreum-setup-bundle.json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    msg("sBundleMsg", t("bundle.exported", { file: a.download }) + ((j.notes || []).length ? "\n" + j.notes.join("\n") : ""), "ok");
  } catch (e) { msg("sBundleMsg", t("bundle.failed", { error: e.message }), "err"); }
};
$("sBundleImport").onclick = () => { $("sBundleFile").value = ""; $("sBundleFile").click(); };
function bundleSummary(j) {
  const s = j.summary || {}, n = (k) => (s[k] || []).length;
  return t("bundle.imported", { look: n("look"), sampling: n("sampling"), profiles: n("profilesAdded") + n("profilesUpdated"), presets: n("presetsAdded") + n("presetsUpdated"), skipped: n("presetsSkipped") })
    + ((j.warnings || []).length ? "\n" + t("bundle.warnings", { list: j.warnings.join("\n") }) : "");
}
$("sBundleFile").onchange = async () => {
  const f = $("sBundleFile").files && $("sBundleFile").files[0]; if (!f) return;
  if (f.size > 131072) { msg("sBundleMsg", t("bundle.tooBig"), "err"); return; }
  let bundle; try { bundle = JSON.parse(await f.text()); } catch (e) { msg("sBundleMsg", t("bundle.badJson"), "err"); return; }
  msg("sBundleMsg", t("bundle.importing"));
  try {
    const j = await postJson("/api/bundle/import", { bundle }), c = j.config;
    applyTheme(c.theme); palPreview(c.customPalette); document.documentElement.dataset.vdiff = c.visualDiffs === false ? "0" : "1";
    document.documentElement.dataset.skin = j.skinCss ? c.skin : ""; $("skinCss").textContent = j.skinCss || ""; LS.del("wl.theme");
    await loadSettings(); setDraft = clone(SET.config); fillGeneral(); advRender(); harnessFill();
    msg("sBundleMsg", bundleSummary(j), (j.warnings || []).length ? "" : "ok"); poll();
  } catch (e) { msg("sBundleMsg", t("bundle.failed", { error: e.message }), "err"); }
};
async function applySkin() {
  try { const j = await (await api("/api/skins")).json(); document.documentElement.dataset.skin = j.css ? j.active : ""; $("skinCss").textContent = j.css || ""; } catch (e) {}
}
// ---- probing a brain: the models a server offers, or the .gguf files in a folder ----
function probeList(out, list, onPick) {
  out.innerHTML = list.map((m, i) => "<button type='button' class='pick' data-i='" + i + "' title='" + esc(m.note || m.path || "") + "'>" + esc(m.id || m.name) + "</button>").join("");
  out.onclick = (e) => { const b = e.target.closest(".pick"); if (b) onPick(list[+b.dataset.i]); };
}
function probeText(j) {
  if (!j.ok) return t("probe.failed", { error: j.error || "?" });
  return t("probe.found", { n: (j.models || []).length });
}
// ---- Settings → General ----
const DEF_URL = () => (SET && SET.defaultUrls) || {};
function showBackendRows(type) {
  $("sPresetRow").hidden = type !== "llamacpp";
  $("sModelRow").hidden = type === "llamacpp"; $("sCtxRow").hidden = type === "llamacpp";
  $("sKeyRow").hidden = type !== "openai-compat";
  modelsReset();                                                               // Coder Models (workshop_page_script_models.mjs)
}
function fillGeneral() {
  const c = setDraft, be = c.backend;
  $("sWs").value = c.workspaceName;
  lookCards($("sThemes"), c.theme, (id) => { setDraft.theme = id; palRow("s", id === "custom"); if (id === "custom") palPreview(setDraft.customPalette); }, c.customPalette);
  palBuild($("sPal"), () => setDraft.customPalette, (p) => { setDraft.customPalette = p; }); palRow("s", c.theme === "custom");
  skinOptions(SET.skins || [], c.skin || "");
  $("sVisualDiffs").checked = c.visualDiffs !== false;                       // visual diff cards (Pass B)
  $("sLang").innerHTML = SET.locales.map((l) => "<option value='" + esc(l.code) + "'>" + esc(l.name) + " (" + esc(l.code) + ")</option>").join("") || "<option value='en'>English (en)</option>";
  $("sLang").value = c.language;
  $("sBackend").value = be.type; $("sUrl").value = be.baseUrl; $("sModel").value = be.model; $("sCtx").value = be.ctx || 0; $("sKey").value = be.apiKeyFile;
  $("sKeyNote").textContent = be.apiKeyFile ? (be.apiKeySet ? t("set.keySet") : t("set.keyMissing")) : "";
  $("sPreset").innerHTML = "<option value=''>" + esc(t("set.presetNone")) + "</option>" + be.presets.map((p) => "<option value='" + esc(p.key) + "'>" + esc(p.key + " · " + (p.label || p.model)) + "</option>").join("");
  $("sPreset").value = be.preset || "";
  showBackendRows(be.type); msg("sProbeOut", ""); msg("sMsg", "");
  $("sHarness").value = c.harness.type; harnessNote();
}
// ---- Day 3B: the coding harness, the rules file, and what an external harness changes on the bench ----
function harnessNote() {
  const v = $("sHarness").value, n = $("sHarnessNote"), cx = v === "codex";
  n.hidden = v === "builtin"; n.textContent = v === "builtin" ? "" : t("hn.warn", { name: t("hn." + v) }) + (cx ? " " + t("hn.codexNote") : "");
  // Pi and Codex CLI share the one command box (harness.externalCmd): its label and hint follow the chosen harness (Dec 5, 2026)
  const l = $("aHnCmdL"), c = $("aHnCmd"); l.dataset.i18n = cx ? "adv.hnCodexCmd" : "adv.hnCmd"; c.dataset.i18nPh = cx ? "adv.hnCodexCmdPh" : "adv.hnCmdPh";
  l.textContent = t(l.dataset.i18n); c.placeholder = t(c.dataset.i18nPh); $("aHnCodexNote").hidden = !cx;
  harnessProbe();
}
$("sHarness").onchange = harnessNote;
// ---- one-click install (Dec 6, 2026): Codex CLI and Pi from npm into <app>\bin\harnesses\<type>; the Install buttons
// show only when one of those is chosen and the probe can't find it ----
const HN_INSTALLABLE = ["codex", "pi"];
let hnProbeN = 0;
function hnInstallShow(on) { $("sHarnessInstallRow").hidden = !on; $("aHnInstall").hidden = !on; }
async function harnessProbe() {
  const type = $("sHarness").value, n = ++hnProbeN;
  if (HN_INSTALLABLE.indexOf(type) < 0) { hnInstallShow(false); return null; }
  try { const j = await postJson("/api/harness/probe", { type: type, url: $("aHnUrl").value.trim(), cmd: $("aHnCmd").value.trim() }); if (n === hnProbeN) hnInstallShow(!j.ok); return j; }
  catch (e) { return null; }
}
async function harnessInstall() {
  const type = $("sHarness").value, out = $("aHnOut"), name = t("hn." + type), btns = [$("sHarnessInstall"), $("aHnInstall")];
  if (HN_INSTALLABLE.indexOf(type) < 0) return;
  const say = (text, kind) => { out.className = "probeout" + (kind ? " " + kind : ""); out.textContent = text; msg("sMsg", text, kind); };
  btns.forEach((b) => { b.disabled = true; }); say(t("hn.installing", { name: name }));
  try {
    await postJson("/api/harness/install", { type: type });
    say(t("hn.installed", { name: name }), "ok");
    const p = await harnessProbe();
    if (p) say(p.ok ? (p.note || t("hn.ok")) : (p.hint || t("hn.missing")), p.ok ? "ok" : "err");
  } catch (e) { say(e.message, "err"); }
  finally { btns.forEach((b) => { b.disabled = false; }); }
}
$("sHarnessInstall").onclick = harnessInstall; $("aHnInstall").onclick = harnessInstall;
function harnessFill() {
  projSafetyFill();                                                             // a project's own Safety (workshop_page_script_projects.mjs)
  $("aHnUrl").value = setDraft.harness.externalUrl || ""; $("aHnCmd").value = setDraft.harness.externalCmd || ""; msg("aHnOut", ""); msg("aRulesMsg", "");
  api("/api/rules").then((r) => r.json()).then((j) => { $("aRules").value = j.text || ""; projRulesNote(j); }).catch((e) => msg("aRulesMsg", e.message, "err"));
}
$("aHnTest").onclick = async () => {
  const out = $("aHnOut"), type = $("sHarness").value; out.className = "probeout"; out.textContent = t("probe.asking");
  try { const j = await postJson("/api/harness/probe", { type: type, url: $("aHnUrl").value.trim(), cmd: $("aHnCmd").value.trim() }); out.className = "probeout " + (j.ok ? "ok" : "err"); out.textContent = j.ok ? (j.note || t("hn.ok")) : (j.hint || t("hn.missing")); hnInstallShow(!j.ok && HN_INSTALLABLE.indexOf(type) >= 0); }
  catch (e) { out.className = "probeout err"; out.textContent = e.message; }
};
$("aRulesSave").onclick = async () => {
  msg("aRulesMsg", t("set.saving"));
  try { await putJson("/api/rules", { text: $("aRules").value }); msg("aRulesMsg", t("adv.rulesSaved"), "ok"); } catch (e) { msg("aRulesMsg", e.message, "err"); }
};
// an external harness works with its own permissions: say so on the bench, and close the Desk toggle
function applyHarness(type) {
  const ext = type && type !== "builtin", b = $("hBadge");
  b.hidden = !ext; b.textContent = ext ? t("hn.badge", { name: t("hn." + type) }) : ""; b.title = ext ? t("hn.warn", { name: t("hn." + type) }) : "";
  $("desk").disabled = !!ext; if (ext) $("desk").checked = false;
  $("deskL").title = ext ? t("hn.deskOff") : $("deskL").dataset.tip || $("deskL").title;
}
// the Desk toggle only exists where there are companions' folders (a fresh install has none)
$("deskL").dataset.tip = $("deskL").title;
if (I18N.vars.desk === false) { $("deskL").style.display = "none"; $("desk").checked = false; }
if (I18N.vars.harness) applyHarness(I18N.vars.harness.type);
$("sLang").onchange = () => { if (setDraft) setDraft.language = $("sLang").value; switchLocale($("sLang").value); };
$("sBackend").onchange = () => {
  const type = $("sBackend").value, was = setDraft.backend.type, defs = DEF_URL();
  if (!$("sUrl").value.trim() || $("sUrl").value.trim() === defs[was]) $("sUrl").value = defs[type] || "";
  setDraft.backend.type = type; showBackendRows(type);
};
$("sProbe").onclick = async () => {
  const out = $("sProbeOut"); out.className = "probeout"; out.textContent = t("probe.asking");
  try {
    const j = await postJson("/api/backend/probe", { type: $("sBackend").value, baseUrl: $("sUrl").value.trim(), apiKeyFile: $("sKey").value.trim() });
    const note = probeText(j); out.className = "probeout " + (j.ok ? "ok" : "err");
    if (!j.ok || !(j.models || []).length) { out.textContent = note; return; }
    $("sModels").innerHTML = j.models.map((m) => "<option value='" + esc(m.id) + "'></option>").join("");
    probeList(out, j.models, (m) => { $("sModel").value = m.id; });
    out.insertAdjacentText("afterbegin", note + "  ");
  } catch (e) { out.className = "probeout err"; out.textContent = e.message; }
};
function genCollect() {
  const be = setDraft.backend;
  setDraft.workspaceName = $("sWs").value.trim() || setDraft.workspaceName;
  setDraft.language = $("sLang").value || setDraft.language;
  setDraft.skin = $("sSkin").value; setDraft.visualDiffs = $("sVisualDiffs").checked;
  be.type = $("sBackend").value; be.baseUrl = $("sUrl").value.trim(); be.model = $("sModel").value.trim();
  be.ctx = Math.max(0, parseInt($("sCtx").value, 10) || 0); be.apiKeyFile = $("sKey").value.trim(); be.preset = $("sPreset").value;
  setDraft.harness.type = $("sHarness").value; setDraft.harness.externalUrl = $("aHnUrl").value.trim(); setDraft.harness.externalCmd = $("aHnCmd").value.trim();
}
async function openSettings(tab) {
  try { await loadSettings(); } catch (e) { state(e.message); return; }
  setDraft = clone(SET.config); setOpen = true;
  fillGeneral(); advRender(); harnessFill(); setTab(tab || "gen"); loadBenchLedger();
  $("settings").hidden = false; $("sWs").focus();
}
function closeSettings(revert) {
  if (revert && SET) { applyTheme(SET.config.theme); palPreview(SET.config.customPalette); }
  if (revert && SET) switchLocale(SET.config.language);
  setOpen = false; $("settings").hidden = true; $("setBtn").focus();
}
function setTab(tab) {
  $("paneGen").hidden = tab !== "gen"; $("paneAdv").hidden = tab !== "adv";
  $("tabGen").setAttribute("aria-pressed", String(tab === "gen")); $("tabAdv").setAttribute("aria-pressed", String(tab === "adv"));
}
$("tabGen").onclick = () => setTab("gen"); $("tabAdv").onclick = () => setTab("adv");
$("setBtn").onclick = () => openSettings("gen");
$("setClose").onclick = () => closeSettings(true); $("sCancel").onclick = () => closeSettings(true);
$("sWizard").onclick = () => { closeSettings(true); openWizard(); };
$("sGuide").onclick = () => { closeSettings(true); openGuide(); };
$("sOptimize").onclick = async () => {
  if (running) { msg("sMsg", t("opt.busy"), "err"); return; }
  const btn = $("sOptimize");
  const c = SET && SET.config ? SET.config : null;
  const be = c && c.backend ? c.backend : {};
  const base = (s) => String(s || "").split(/[\\/]/).pop().toLowerCase();
  const presets = be.type === "llamacpp" && Array.isArray(be.presets) ? be.presets : [];
  const savedPr = presets.find((x) => x.key === be.preset) || null;
  const liveBase = brainOk && brainModel ? base(brainModel) : "";
  const livePr = liveBase ? ((savedPr && base(savedPr.model) === liveBase) ? savedPr : presets.find((x) => base(x.model) === liveBase) || null) : null;
  const pr = livePr || savedPr;
  const target = pr ? (pr.label + " (preset " + pr.key + ", model: " + pr.model + ", ctx: " + pr.ctx + ")") : (brainModel || be.model || "current local model");
  const presetKey = pr && pr.key ? pr.key : "";
  const presetFlag = presetKey ? " --preset " + presetKey : "";
  const appDir = (c && c.folders && c.folders.app) ? c.folders.app : "Workshop";
  btn.disabled = true;
  msg("sMsg", t("opt.running"), "ok");
  let benchOut = "", winner = null, benchOk = false, restartErr = "";
  try {
    const r = await post("/api/run-bench", { preset: presetKey });
    benchOk = !!(r && r.ok);
    benchOut = String((r && r.output) || "").trim();
    winner = (r && r.winner) || null;
    if (r && r.restarted === false) restartErr = String(r.restartError || "restart failed");
  } catch (e) {
    msg("sMsg", t("opt.failed", { err: e.message }), "err");
    btn.disabled = false;
    return;
  }
  let appliedNote = "", didRestart = false;
  if (benchOk && winner && pr && be.type === "llamacpp") {
    const summary = "Flash Attention: " + (winner.fa ? "ON" : "OFF") + ", KV: " + winner.kv + ", Batch/uBatch: -b " + winner.b + " -ub " + winner.ub;
    const ask = t("opt.confirm", {
      label: pr.label, key: pr.key, summary: summary,
      pp: winner.pp != null ? winner.pp + " tok/s" : "n/a",
      tg: winner.tg != null ? winner.tg + " tok/s" : "n/a"
    });
    if (await vConfirm({ title: t("opt.applyTitle"), message: ask, confirmLabel: t("opt.apply") })) {
      msg("sMsg", t("opt.saving", { key: pr.key }), "ok");
      let saved = false;
      try {
        const beNext = clone(be); delete beNext.apiKeySet;
        const pEdit = (beNext.presets || []).find((x) => x.key === pr.key);
        if (pEdit) {
          pEdit.flashAttn = !!winner.fa;
          pEdit.kvQuant = String(winner.kv || pEdit.kvQuant || "q8_0");
          const cleaned = [];
          const rawArgs = Array.isArray(pEdit.extraArgs) ? pEdit.extraArgs : [];
          for (let i = 0; i < rawArgs.length; i++) {
            const a = String(rawArgs[i]);
            if (a === "-b" || a === "--batch-size" || a === "-ub" || a === "--ubatch-size") { i++; continue; }
            if (/^(--batch-size|-b|--ubatch-size|-ub)=/.test(a)) continue;
            cleaned.push(a);
          }
          cleaned.push("-b", String(winner.b), "-ub", String(winner.ub));
          pEdit.extraArgs = cleaned;
          await putJson("/api/config", { patch: { backend: beNext } });
          SET.config.backend = beNext;
          saved = true;
          await api("/api/stop-brain", { method: "POST" });
          await new Promise((res) => setTimeout(res, 2000));
          try { await post("/api/start-brain", { preset: pr.key }); }
          catch { await new Promise((res) => setTimeout(res, 2000)); await post("/api/start-brain", { preset: pr.key }); }
          let healthy = false;
          const endAt = Date.now() + 60000;
          while (Date.now() < endAt) {
            await new Promise((res) => setTimeout(res, 1500));
            try { const st = await (await api("/api/status")).json(); if (st && st.brain && st.brain.ok) { healthy = true; break; } } catch {}
          }
          if (!healthy) throw new Error("Brain did not answer /health within 60s.");
          didRestart = true;
          appliedNote = "The user already auto-applied the winning settings (" + summary + ") to preset " + pr.key + " and restarted the brain. Summarize the benchmark wins, confirm what is now active, and note any optional next levers.\n\n";
        }
      } catch (e) {
        if (saved) msg("sMsg", t("opt.restartFailed", { key: pr.key, err: e.message }), "err");
        else msg("sMsg", t("opt.applyFailed", { err: e.message }), "err");
      }
    }
  }
  if (!didRestart && restartErr) msg("sMsg", t("opt.restartFailed", { key: presetKey || "default", err: restartErr }), "err");
  btn.disabled = false;
  poll();
  loadBenchLedger();
  const langNames = { de: "German", en: "English", es: "Spanish", fr: "French", it: "Italian", ja: "Japanese", ko: "Korean", nl: "Dutch", "pt-BR": "Brazilian Portuguese", ru: "Russian", tl: "Tagalog", "zh-CN": "Simplified Chinese", "zh-HK": "Traditional Chinese (Hong Kong)" };
  const uiLang = (I18N && I18N.lang) ? String(I18N.lang) : "en";
  const langNote = uiLang !== "en" ? ("Write your entire Lead Report in " + (langNames[uiLang] || uiLang) + " (" + uiLang + ").\n\n") : "";
  const prompt = langNote + "Use the bundled 0xSero inference-optimisation skill at " + appDir + "\\skills\\inference-optimisation\\SKILL.md to analyze the benchmark below and optimize my local AI server for this PC.\n\n" +
    "Active backend: " + (be.type || "llamacpp") + " at " + (be.baseUrl || (SET && SET.defaultUrls && SET.defaultUrls.llamacpp) || "local server") + "\n" +
    "Active target: " + target + "\n\n" +
    appliedNote +
    "The Workshop already ran node " + appDir + "\\skills\\inference-optimisation\\scripts\\bench.mjs" + presetFlag + " outside the sandbox and captured the output below. Do NOT try to run bench.mjs or llama-bench inside the sandbox. Read SKILL.md and use the measured output below: summarize the measured results and any remaining recommendations. Do not edit workshop_config.json directly.\n\n" +
    "--- BEGIN BENCHMARK OUTPUT ---\n" + (benchOut || "(no output)") + "\n--- END BENCHMARK OUTPUT ---";
  closeSettings(true);
  newTask();
  $("task").value = prompt;
  fitBox();
  send();
};
// what the page shows from the settings, at once (the language needs a reload)
function applyNames(c) {
  document.querySelectorAll(".brand").forEach((b) => { b.textContent = c.workspaceName; b.title = c.workspaceName; });
  document.title = c.workspaceName + " · " + c.appName;
}
const RESTART_KEYS = { root: "restart.root", leadPort: "restart.leadPort", folders: "restart.folders", privacy: "restart.privacy", "backend.apiKeyFile": "restart.apiKeyFile" };
function restartNote(list) { return list && list.length ? " " + t("set.restart", { what: list.map((k) => (RESTART_KEYS[k] ? t(RESTART_KEYS[k]) : k)).join(", ") }) : ""; }
// the whole change goes as one patch; the privacy lists are never sent from here (they can only grow, by hand)
function settingsPatch(d) {
  const be = clone(d.backend); delete be.apiKeySet;
  if (be.preset && !be.presets.some((p) => p.key.toUpperCase() === be.preset.toUpperCase())) be.preset = "";
  return { workspaceName: d.workspaceName, theme: d.theme, language: d.language, skin: d.skin || "", visualDiffs: d.visualDiffs !== false, backend: be, harness: { type: d.harness.type, externalUrl: d.harness.externalUrl, externalCmd: d.harness.externalCmd },
    profiles: (d.profiles || []).map((p) => ({ id: p.id, name: p.name, group: p.group || "", backend: p.backend, preset: p.preset || "", model: p.model || "", baseUrl: p.baseUrl || "", sampling: p.sampling || {} })), activeProfile: d.activeProfile || "",   // Brain Profiles
    folders: { noWrite: d.folders.noWrite, protect: d.folders.protect, writeExt: d.folders.writeExt }, privacy: { basePrivate: d.privacy.basePrivate, companions: d.privacy.companions, extraPrivateWords: d.privacy.extraPrivateWords, extraPrivateFolderWords: d.privacy.extraPrivateFolderWords, customPrivateFolders: d.privacy.customPrivateFolders },
    ...(palSame(d.customPalette, SET.config.customPalette) ? {} : { customPalette: d.customPalette }) };   // only sent when it changed
}
$("sSave").onclick = async () => {
  genCollect(); advCollect();
  if (!(await projSafetySave(true))) return;                                    // a project's own Safety first (POST /api/projects/update)
  const langWas = SET.config.language, skinWas = SET.config.skin || "";
  $("sSave").disabled = true; msg("sMsg", t("set.saving"));
  try {
    const j = await putJson("/api/config", { patch: settingsPatch(setDraft), allowSafetyEdit: true });
    SET = j; applyNames(j.config); applyTheme(j.config.theme); applyHarness(j.config.harness.type); LS.del("wl.theme");
    if ((j.config.skin || "") !== skinWas) applySkin();
    document.documentElement.dataset.vdiff = j.config.visualDiffs === false ? "0" : "1";   // the next diffs follow at once, no reload
    const lang = j.config.language !== langWas ? " " + t("set.langReload") : "";
    closeSettings(false); state(t("set.saved") + lang + restartNote(j.restart)); poll();
  } catch (e) {
    msg("sMsg", e.message, "err");
    // the look still changes: this browser keeps it and saves it again on the next load
    if (setDraft.theme !== SET.config.theme) { LS.set("wl.theme", setDraft.theme); applyTheme(setDraft.theme); state(t("theme.savedBrowser", { error: e.message })); }
  }
  finally { $("sSave").disabled = false; }
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (setOpen) closeSettings(true);
  else if (!$("wizard").hidden) closeWizard();
  else if ($("guide") && !$("guide").hidden) closeGuide();
});
// the clean looks show the switch's words as plain button text
$("brkText").dataset.plainArmed = t("brain.armedPlain"); $("brkText").dataset.plainOff = t("brain.offPlain");
// a look that could not be saved last time (kept in this browser) is shown and saved again
(function () {
  const want = LS.get("wl.theme", "");
  if (want && LOOKS.indexOf(want) >= 0 && want !== document.documentElement.dataset.theme) { applyTheme(want); putJson("/api/config", { patch: { theme: want } }).then(() => LS.del("wl.theme"), () => {}); }
})();
`;

export { SCRIPT_SETTINGS };
