// workshop_page_script_wizard_guide.mjs — the page's own script, part 7 (Day 3B): the wizard's walkthrough for each
// backend, in plain words. llama.cpp: the engine is there, or one button installs the official build for this PC.
// Ollama / LM Studio: not installed ("Install …" through winget / Homebrew when the PC has it, else three steps and
// "Check again"), installed but stopped ("Start" and "Check again"), running (what it has). A refused connection is a
// state here, never an error message. Then Finish can start the brain. Pass 4A: an install shows its progress right
// here in the guide (the button turns to "Installing…", a bar with what it is doing, MB, speed and Cancel), and when it
// is done the guide looks again by itself.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file and one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_WIZARD_GUIDE = String.raw`// ---- the wizard's walkthrough ----
let wizGuideN = 0;
// links from the server (the official download pages) are set as properties after the HTML is in place
function wizLink(href, key) { return "<a data-link='" + esc(href) + "' target='_blank' rel='noopener noreferrer'>" + esc(t(key)) + "</a>"; }
function wizLinks(box) { box.querySelectorAll("a[data-link]").forEach((a) => { if (/^https:\/\//.test(a.dataset.link)) a.href = a.dataset.link; }); }
function wizSteps(list) { return "<ol class='gsteps'>" + list.map((x) => "<li>" + x + "</li>").join("") + "</ol>"; }
const CHECK = "<button type='button' class='sbtn' data-g='check'>" + "__CHECK__" + "</button>";
// opts.quiet: keep the box as it is while asking (Check again); opts.minMs: take at least this long; opts.stamp: say when
async function wizGuide(opts) {
  const o = opts || {}, box = $("wGuide"), ty = wiz.type, n = ++wizGuideN, t0 = Date.now();
  wizHas = []; wiz.engineOk = false; wizGate();
  if (ty === "openai-compat") { box.innerHTML = ""; box.className = "guide"; return null; }
  if (!o.quiet) { box.className = "guide"; box.textContent = t("guide.checking"); }
  let s; try { s = await postJson("/api/wizard/backend-status", { type: ty, baseUrl: $("wUrl").value.trim() }); } catch (e) { s = { state: "unknown", error: e.message }; }
  if (o.minMs && Date.now() - t0 < o.minMs) await new Promise((r) => setTimeout(r, o.minMs - (Date.now() - t0)));
  if (n !== wizGuideN || wiz.type !== ty) return null;                         // a newer check (or another backend) won
  const check = CHECK.replace("__CHECK__", esc(t("guide.checkAgain")));
  let html = "", kind = "todo";
  if (ty === "llamacpp") {
    if (s.state === "missing") html = "<b>" + esc(t("guide.engineTitle")) + "</b><p>" + esc(t("guide.engineText")) + "</p><div class='gact'><button type='button' class='sbtn primary' data-g='install' data-label='" + esc(t("guide.engineInstall")) + "'>" + esc(t("guide.engineInstall")) + "</button>" + check + "<span class='gsmall'>" + wizLink(s.link, "guide.engineManual") + "</span></div>";
    else {                                                                    // Pass 4B: a plain "Success!", then where it is
      kind = "ok"; wiz.engineOk = true;
      html = "<b>" + esc(t("guide.okLlama")) + "</b><span class='gsmall'>" + esc(t(s.state === "running" ? "guide.engineRunning" : "guide.engineReady", { path: s.engine })) + "</span>";
      if (!$("wServer").value.trim()) $("wServer").value = s.engine;
    }
  } else if (s.state === "running") {
    kind = "ok"; wizHas = s.models || []; wiz.engineOk = true;
    html = "<b>" + esc(t(ty === "ollama" ? "guide.okOllama" : "guide.okLm")) + "</b><span class='gsmall'>" + esc(t(ty === "ollama" ? "guide.ollamaRunning" : "guide.lmRunning", { n: wizHas.length })) + "</span>";
    // what it already has waits on step 3, as buttons that pick it
    $("wHas").innerHTML = wizHas.length ? "<span class='flabel'>" + esc(t(ty === "ollama" ? "wiz.hasOllama" : "wiz.hasLm")) + "</span><span class='gmodels'>" + wizHas.slice(0, 16).map((m) => "<button type='button' class='pick' data-m='" + esc(m) + "'>" + esc(m) + "</button>").join("") + "</span>"
      : "<span class='fnote'>" + esc(t(ty === "ollama" ? "guide.ollamaEmpty" : "guide.lmEmpty")) + "</span>";
  } else if (s.state === "stopped") {
    html = "<b>" + esc(t(ty === "ollama" ? "guide.ollamaStopped" : "guide.lmStopped")) + "</b>"
      + (ty === "lmstudio" ? wizSteps([esc(t("guide.lmStep3"))]) : "")
      + "<div class='gact'>" + (s.canStart ? "<button type='button' class='sbtn primary' data-g='start'>" + esc(t(ty === "ollama" ? "guide.ollamaStart" : "guide.lmStart")) + "</button>" : "") + check + "</div>";
  } else if (s.state === "missing" && s.canInstall) {                        // one click, through winget / Homebrew
    const lbl = t(ty === "ollama" ? "guide.ollamaInstall" : "guide.lmInstall");
    html = "<b>" + esc(t(ty === "ollama" ? "guide.ollamaNotYet" : "guide.lmNotYet")) + "</b><p>" + esc(t("guide.svcInstallText", { tool: s.installer })) + "</p>"
      + "<div class='gact'><button type='button' class='sbtn primary' data-g='installSvc' data-label='" + esc(lbl) + "'>" + esc(lbl) + "</button>" + check
      + "<span class='gsmall'>" + wizLink(s.link, "guide.orWebsite") + "</span></div>";
  } else if (s.state === "missing") {
    html = "<b>" + esc(t(ty === "ollama" ? "guide.ollamaMissing" : "guide.lmMissing")) + "</b>"
      + (ty === "ollama" ? wizSteps([wizLink(s.link, "guide.ollamaStep1"), esc(t("guide.ollamaStep2")), esc(t("guide.ollamaStep3"))])
        : wizSteps([wizLink(s.link, "guide.lmStep1"), esc(t("guide.lmStep2")), esc(t("guide.lmStep3"))]))
      + "<div class='gact'>" + check + "</div>";
  } else html = esc(t("guide.unknown")) + " <div class='gact'>" + check + "</div>";
  box.className = "guide " + kind; box.innerHTML = html; wizLinks(box);
  if (wizGJob && wizGJob.state === "running") wizGuideJob(wizGJob);            // an install still going keeps its bar
  if (o.stamp) {                                                                // "Checked at 8:54 PM — Ollama still isn't installed."
    const p = document.createElement("p"); p.className = "gchecked";
    p.textContent = t("guide.checkedAt", { time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), what: t(wizStateKey(ty, s.state)) });
    box.appendChild(p);
  }
  wizRenderCatalog(); wizGate(); wizSelLine();
  return s;
}
// what a check found, in one plain sentence
function wizStateKey(ty, st) {
  const who = ty === "llamacpp" ? "Llama" : ty === "ollama" ? "Ollama" : "Lm";
  return st === "missing" ? "guide.st" + who + "Missing" : st === "stopped" ? "guide.st" + who + "Stopped" : st === "running" || st === "ready" ? "guide.st" + who + "Ready" : "guide.stUnknown";
}
// Check again answers visibly: the button says "Checking…" and is off for at least 350 ms, then a timestamped line says what it found
async function wizCheckAgain(b) {
  b.disabled = true; b.textContent = t("guide.checking");
  await wizGuide({ quiet: true, minMs: 350, stamp: true });
}
// ---- an install shown right inside the guide (the engine, Ollama or LM Studio) ----
let wizGJob = null;
function wizGuideBar() {
  const box = $("wGuide"); let bar = box.querySelector(".ginst");
  if (!bar) {
    bar = document.createElement("div"); bar.className = "dlbar ginst"; bar.setAttribute("role", "status");
    bar.innerHTML = "<div class='dlmeter'><i></i></div><span class='dltext'></span><button type='button' class='sbtn' data-g='cancel'>" + esc(t("wiz.cancelDl")) + "</button>";
    box.appendChild(bar); bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  return bar;
}
function wizGuideBusy(on) {
  $("wGuide").querySelectorAll("button[data-g=install],button[data-g=installSvc]").forEach((b) => { b.disabled = on; b.textContent = on ? t("guide.installing") : b.dataset.label || b.textContent; });
}
function wizGuideJob(j) {
  wizGJob = j;
  const bar = wizGuideBar(), mb = (x) => Math.round((x || 0) / 1048576), run = j.state === "running";
  wizGuideBusy(run);
  bar.className = "dlbar ginst " + j.state + (run && j.pct == null ? " indet" : "");
  bar.querySelector(".dlmeter i").style.width = (j.pct == null ? (run ? 35 : 100) : j.pct) + "%";
  bar.querySelector("[data-g=cancel]").hidden = !run;
  const what = j.kind === "engine" ? (j.build ? t("guide.engineName", { build: j.build }) : "llama.cpp") : j.label;
  bar.querySelector(".dltext").textContent = run
    ? (j.total ? t("guide.instProgress", { what: what, phase: j.status || "", done: mb(j.bytes), total: mb(j.total), speed: j.mbps || 0 }) : t("guide.instPhase", { what: what, phase: j.status || t("guide.installing") }))
    : j.state === "done" ? t("guide.instDone", { what: what })
    : j.state === "cancelled" ? t("cat.cancelled") : t("cat.failed", { error: j.error || "?" });
  if (run) return;
  wizPollStop(); wizGJob = null;
  if (j.state === "done") { if (j.kind === "engine" && j.path) $("wServer").value = j.path; setTimeout(wizGuide, 600); }   // look again: the box turns green
}
// the click itself answers at once: the button says "Installing…" and the bar is there before the server replies
async function wizGuideInstall(route, body) {
  wizGuideJob({ state: "running", kind: route.indexOf("engine") >= 0 ? "engine" : "service", label: wiz.type === "ollama" ? "Ollama" : "LM Studio", status: t("guide.instStarting") });
  try {
    const r = await api(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    wizShowJob(j); wizPollStop(); wizPollT = setInterval(wizPoll, 700);
  } catch (e) { wizGuideJob({ state: "error", kind: "service", label: "", error: e.message }); }
}
// start a backend's own server, then look again every 1.5 s for up to 20 s
async function wizStartService() {
  const ty = wiz.type, box = $("wGuide");
  try { await postJson("/api/wizard/start-service", { service: ty }); } catch (e) { box.className = "guide todo"; box.textContent = e.message; return; }
  box.className = "guide"; box.textContent = t("guide.starting");
  for (let i = 0; i < 13; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    if (wiz.type !== ty) return;
    try { const s = await postJson("/api/wizard/backend-status", { type: ty, baseUrl: $("wUrl").value.trim() }); if (s.state === "running") break; } catch (e) {}
  }
  wizGuide();
}
$("wGuide").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.g === "check") wizCheckAgain(b);
  else if (b.dataset.g === "start") wizStartService();
  else if (b.dataset.g === "install") wizGuideInstall("/api/wizard/install-engine", {});
  else if (b.dataset.g === "installSvc") wizGuideInstall("/api/wizard/install-service", { service: wiz.type });
  else if (b.dataset.g === "cancel") { b.disabled = true; postJson("/api/wizard/download/cancel", {}).then(wizShowJob).catch(() => {}); }
};
// step 3: a model Ollama / LM Studio already has is one click away
$("wHas").onclick = (e) => { const b = e.target.closest("button[data-m]"); if (!b) return; $("wModel").value = b.dataset.m; wiz.pick = null; msg("wAuto", t("wiz.picked", { name: b.dataset.m }), "ok big"); wizGate(); };
// "Advanced connection settings": once someone opens it, it stays open as they switch backends
$("wConn").querySelector("summary").addEventListener("click", () => { wiz.connOpen = !$("wConn").open; });
// llama-server: the path typed above, checked
async function wizCheckServer() {
  const note = $("wSrvNote"), given = $("wServer").value.trim();
  try {
    const j = await postJson("/api/wizard/llama-server", { path: given });
    note.className = "srvnote " + (j.found ? "ok" : "err"); note.textContent = j.found ? t("wiz.srvFound", { path: j.path }) : t(given ? "wiz.srvNotThere" : "wiz.srvMissing");
    if (j.found) {
      if (!given) $("wServer").value = j.path;
      wiz.engineOk = true; wizGate();
      const out = $("wProbeOut"); if (out) { out.className = "probeout ok"; out.textContent = t("wiz.testReady"); }
    }
  } catch (e) { note.className = "srvnote err"; note.textContent = e.message; }
}
$("wFind").onclick = wizCheckServer;
// step 4: "Start AI engine now", on when the local engine Vitreum manages has all it needs
function wizStartNowDefault() {
  const ty = wiz.type, managed = ty === "llamacpp" || ty === "ollama";
  const ready = ty === "llamacpp" ? !!($("wServer").value.trim() && $("wGguf").value.trim()) : ty === "ollama" ? !!$("wModel").value.trim() : false;
  $("wStartNow").disabled = !managed; $("wStartNow").checked = managed && ready;
  $("wStartNote").textContent = !managed ? t(ty === "openai-compat" ? "wiz.startRemote" : "wiz.startOwnApp") : ready ? t("wiz.startReady") : t("wiz.startNotReady");
}
// a fresh install (no settings file yet, or setup not finished) starts with the wizard
if (I18N.vars.firstRun === true) openWizard();
`;

export { SCRIPT_WIZARD_GUIDE };
