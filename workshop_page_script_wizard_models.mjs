// workshop_page_script_wizard_models.mjs — the page's own script, part 6 (Day 3A; Day 3B put the model chosen for this PC
// first): the wizard's model list, the in-page download (llama.cpp) and pull (Ollama), the quick-fill buttons of a custom
// API, and the live bar every download, pull or engine install shares. Everything it asks for goes through the wizard
// routes (workshop_wizard_api.mjs), which only take models from the catalog (workshop_catalog.mjs).
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_WIZARD_MODELS = String.raw`// ---- the wizard's models ----
// quick fill for a custom API: the addresses come with the catalog (the page holds no outside address)
let API_STARTERS = [];
function wizStarters() {
  API_STARTERS = (wiz.cat && wiz.cat.starters) || [];
  $("wStarters").innerHTML = API_STARTERS.map((s, i) => "<button type='button' class='sbtn' data-i='" + i + "' title='" + esc(s[1]) + "'>" + esc(s[0]) + "</button>").join("");
}
$("wStarters").onclick = (e) => { const b = e.target.closest("button[data-i]"); if (!b || !API_STARTERS[+b.dataset.i]) return; $("wUrl").value = API_STARTERS[+b.dataset.i][1]; $("wModel").focus(); msg("wProbeOut", t("wiz.starterNote", { name: API_STARTERS[+b.dataset.i][0] })); };
const FIT_KEYS = { recommended: "cat.fitRec", easy: "cat.fitEasy", tight: "cat.fitTight", more: "cat.fitMore" };
let wizHas = [];                                                                 // models Ollama has / LM Studio offers
async function wizCatalog() {
  try { wiz.cat = await (await api("/api/wizard/catalog")).json(); } catch (e) { wiz.cat = null; }
  // a download folder the server checked (Pass 4B), unless one is already typed; Browse… where the PC has a picker
  if (wiz.cat && wiz.cat.defaultDest && (!$("wDest").value.trim() || /[\\/]models$/i.test($("wDest").value.trim()))) $("wDest").value = wiz.cat.defaultDest;
  wizBrowseShow(); wizStarters(); wizRenderCatalog();
  // a first run starts with the model chosen for this PC already picked (nothing to decide unless they want to)
  const rec = wiz.cat && wiz.cat.models.find((m) => m.badge === "recommended");
  if (rec && !wiz.pick && I18N.vars.firstRun === true && wiz.type !== "openai-compat") wizUse(rec);
}
function wizGB(x) { return (Math.round(x * 10) / 10).toFixed(1); }
// where it runs on this PC (Pass 4B): split across the cards, one card, the one GPU, or the processor
function wizPlace(m) {
  const p = m.placement, n = wiz.cat ? wiz.cat.machine.gpuCount : 0;
  return p === "split" ? t(n > 2 ? "cat.placeSplitN" : "cat.placeSplit2", { cards: n }) : p === "one" ? t("cat.placeOne") : p === "single" ? t("cat.placeSingle") : p === "cpu" ? t("cat.placeCpu") : t("cat.placeNone");
}
// is the chosen model really there? llama.cpp: its .gguf (checked on the server); Ollama: pulled; LM Studio: offered
function wizPickReady(m) {
  if (!m || !wiz.pick || wiz.pick.id !== m.id) return false;
  if (wiz.type === "llamacpp") return wiz.modelOk === true;
  return wizHas.some((h) => wizKey(h) === wizKey(wiz.type === "ollama" ? m.ollama : m.lmstudio));
}
// the line above the models (Pass 4B.2): green "Ready ✓ …" only when the chosen model is there; until then a plain
// "Preview: …" saying what to click
function wizSelLine() {
  const m = wiz.pick; if (!m || !wiz.cat) return;
  const ready = wizPickReady(m), args = { name: m.label, what: m.summary.join(", ") + (wiz.autoExtra || "") };
  msg("wAuto", t(ready ? "cat.readyLine" : wiz.type === "llamacpp" ? "cat.previewLine" : wiz.type === "ollama" ? "cat.previewPull" : "cat.previewLm", args), ready ? "ok big" : "info");
}
// one model card; the whole card picks it, and its one button follows the backend: Download (llama.cpp), Pull (Ollama)
function wizCard(m) {
  const ty = wiz.type, has = ty !== "llamacpp" && wizHas.some((h) => wizKey(h) === wizKey(ty === "ollama" ? m.ollama : m.lmstudio)), big = m.badge === "more", busy = wiz.busyId === m.id, on = !!(wiz.pick && wiz.pick.id === m.id);
  const act = (ty === "llamacpp" && !wizPickReady(m) ? "<button type='button' class='sbtn primary' data-a='dl' data-id='" + esc(m.id) + "'" + (big || busy ? " disabled" : "") + ">" + esc(busy ? t("cat.downloading") : t("cat.download", { gb: wizGB(m.sizeGB) })) + "</button>" : "")
    + (ty === "ollama" ? (has ? "<span class='okmark'>" + esc(t("cat.installed")) + "</span>" : "<button type='button' class='sbtn primary' data-a='pull' data-id='" + esc(m.id) + "'" + (big || busy ? " disabled" : "") + ">" + esc(busy ? t("cat.pulling") : t(m.badge === "recommended" ? "cat.pullRec" : "cat.pull")) + "</button>") : "")
    + (ty === "lmstudio" ? (has ? "<span class='okmark'>" + esc(t("cat.loaded")) + "</span>" : "<span class='lmid' title='" + esc(t("cat.lmSearch")) + "'>" + esc(t("cat.lmFind", { id: m.lmstudio })) + "</span>") : "");
  const id = ty === "llamacpp" ? m.hf.file : ty === "ollama" ? m.ollama : m.lmstudio;
  const sel = on ? (wizPickReady(m) ? "<span class='msel'>" + esc(t(ty === "llamacpp" ? "cat.downloaded" : "cat.ready")) + "</span>"     // a tick only when it is really there
    : "<span class='msel pending'>" + esc(t(ty === "llamacpp" ? "cat.notDownloaded" : ty === "ollama" ? "cat.notPulled" : "cat.notLoaded")) + "</span>") : "";
  return "<div class='mcard fit-" + esc(m.badge) + (on ? " on" : "") + "' data-id='" + esc(m.id) + "' tabindex='0' role='button' aria-pressed='" + on + "'><div class='mtop'><b>" + esc(m.label) + "</b><span class='fit'>" + esc(t(FIT_KEYS[m.badge])) + "</span></div>"
    + "<small>" + esc(t(m.noteKey)) + "</small><div class='mplace place-" + esc(m.placement || "none") + "'>" + esc(wizPlace(m)) + "</div><div class='mmeta'>" + esc(t("cat.meta", { size: wizGB(m.sizeGB), need: wizGB(m.needGB), ctx: Math.round(m.rec.ctx / 1024) })) + "</div>"
    + "<div class='mid' title='" + esc(id) + "'>" + esc(id) + "</div><div class='mact'>" + act + sel + "</div></div>";
}
// the model chosen for this PC comes first, with why and what it sets; every other model waits under "Other compatible models"
function wizRenderCatalog() {
  const box = $("wCat"), c = wiz.cat, ty = wiz.type;
  if (!c || ty === "openai-compat") { box.innerHTML = c ? "" : "<p class='fnote'>" + esc(t("cat.none")) + "</p>"; return; }
  const rec = c.models.find((m) => m.badge === "recommended"), mc = c.machine;
  const why = !rec ? t("cat.noRec") : mc.cpu ? t("cat.whyCpu", { ram: wizGB(mc.ramGB) }) : t("cat.whyGpu", { vram: wizGB(mc.vramGB), cards: mc.gpuCount });
  const prev = box.querySelector(".others"), open = !!(prev && prev.open);
  let html = "<div class='recbox'><div class='rechead'>" + esc(t("cat.recTitle")) + "</div>" + (rec ? wizCard(rec) + "<p class='why'>" + esc(why) + "</p>" : "<p class='why'>" + esc(why) + "</p>") + "</div>";
  html += "<details class='others'" + (open || !rec ? " open" : "") + "><summary>" + esc(t("cat.others", { n: c.models.length - (rec ? 1 : 0) })) + "</summary>" + c.tiers.map((tier) => {
    const ms = c.models.filter((m) => m.tier === tier.id && m !== rec); if (!ms.length) return "";
    return "<div class='tier'><h4>" + esc(t(tier.nameKey)) + "</h4><div class='mgrid'>" + ms.map(wizCard).join("") + "</div></div>";
  }).join("") + "</details>";
  box.innerHTML = html;
}
function wizModel(id) { return wiz.cat && wiz.cat.models.find((m) => m.id === id); }
function wizJoin(dir, file) { const d = dir.replace(/[\\/]+$/, ""); return d + (d.indexOf("/") === 0 ? "/" : "\\") + file; }
// picking a model fills the model and the context and keeps its settings for Finish; the line says what was set
function wizUse(m) {
  wiz.pick = m;
  // a split quant (Step 3A) is downloaded into its own folder; the model is its first shard
  if (wiz.type === "llamacpp") { const dest = $("wDest").value.trim() || ""; $("wGguf").value = wizJoin(m.hf.folder ? wizJoin(dest, m.hf.folder) : dest, m.hf.file); }
  else $("wModel").value = wiz.type === "ollama" ? m.ollama : m.lmstudio;
  $("wCtx").value = m.rec.ctx;
  const extra = wiz.type === "ollama" ? " " + t("cat.autoOllama", { ctx: m.rec.ctx }) : wiz.type === "lmstudio" ? " " + t("cat.autoLm", { ctx: m.rec.ctx }) : "";
  wiz.autoExtra = extra; wizSelLine();                                          // the model's own name, always
  $("wPicked").textContent = "";
  wizRenderCatalog(); wizCheckModel(); wizGate();
}
// a click anywhere on a card picks that model; its Download / Pull button also starts that
$("wCat").onclick = async (e) => {
  const b = e.target.closest("button[data-a]"), card = e.target.closest(".mcard");
  if (b && b.disabled) return;
  const m = wizModel((b || card || {}).dataset ? (b || card).dataset.id : ""); if (!m) return;
  wizUse(m);
  if (b && b.dataset.a === "dl") { wiz.busyId = m.id; wizStart("/api/wizard/download", { url: m.hf.url, destDir: $("wDest").value.trim(), filename: m.hf.file }); }
  if (b && b.dataset.a === "pull") { wiz.busyId = m.id; wizStart("/api/wizard/ollama-pull", { tag: m.ollama, baseUrl: $("wUrl").value.trim() }); }
  if (b) wizRenderCatalog();
};
$("wCat").onkeydown = (e) => { const c = e.target.closest && e.target.classList.contains("mcard") ? e.target : null; if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const m = wizModel(c.dataset.id); if (m) wizUse(m); } };
// ---- one download, pull or engine install at a time, with a live bar ----
let wizPollT = null;
function wizPollStop() { clearInterval(wizPollT); wizPollT = null; }
async function wizStart(route, body) {
  try {
    const r = await api(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && j.exists) { wiz.busyId = ""; $("wGguf").value = j.path; msg("wAuto", t("cat.already", { path: j.path }), "ok big"); wizRenderCatalog(); wizCheckModel(); return; }
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    msg("wAuto", ""); wizShowJob(j); wizPollStop(); wizPollT = setInterval(wizPoll, 700);
    if (j.kind === "file" || j.kind === "ollama") $("wDl").scrollIntoView({ behavior: "smooth", block: "nearest" });   // where they are looking
  } catch (e) { wiz.busyId = ""; wizRenderCatalog(); msg("wAuto", e.message, "err"); }
}
async function wizPoll() { try { wizShowJob(await (await api("/api/wizard/download/status")).json()); } catch (e) { wizPollStop(); } }
function wizShowJob(j) {
  const here = !!j && (j.kind === "engine" || j.kind === "service");           // installs show in the guide, by the button
  $("wDl").hidden = !j || j.state === "idle" || here;
  if (!j || j.state === "idle") return;
  if (here) return wizGuideJob(j);
  const gb = (x) => wizGB((x || 0) / 1e9), name = j.kind === "engine" ? t("guide.engineName", { build: j.build || "" }) : j.label;
  $("wDlFill").style.width = (j.pct || 0) + "%";
  $("wDlText").textContent = j.state === "running" ? t("cat.progress", { what: name, done: gb(j.bytes), total: j.total ? gb(j.total) : "?", pct: j.pct == null ? "…" : j.pct, speed: j.mbps || 0 }) + (j.status ? " · " + j.status : "")
    : j.state === "done" ? t(j.kind === "engine" ? "guide.installed" : j.kind === "file" ? (j.verified ? "cat.doneChecked" : "cat.done") : "cat.pulled", { what: j.label, path: j.path || "" })
    : j.state === "cancelled" ? t("cat.cancelled") : t("cat.failed", { error: j.error || "?" });
  $("wDl").className = "dlbar " + j.state; $("wDlCancel").hidden = j.state !== "running";
  if (j.state === "running") return;
  wizPollStop(); wiz.busyId = ""; wizRenderCatalog();
  // done: a plain green "Success!" right above the models, and Next opens; not done: why, in red
  if (j.state === "done" && j.kind === "file") { $("wGguf").value = j.file; wiz.modelOk = true; msg("wAuto", t(j.verified ? "cat.successChecked" : "cat.success", { what: j.label }), "ok big"); wizGate(); wizCheckModel(); }
  if (j.state === "done" && j.kind === "ollama") { $("wModel").value = j.id; msg("wAuto", t("cat.successPull", { what: j.label }), "ok big"); wizGuide(); }
  if (j.state === "error") msg("wAuto", t("cat.failed", { error: j.error || "?" }), "err");
}
$("wDlCancel").onclick = async () => { try { wizShowJob(await postJson("/api/wizard/download/cancel", {})); } catch (e) { msg("wAuto", e.message, "err"); } };
`;

export { SCRIPT_WIZARD_MODELS };
