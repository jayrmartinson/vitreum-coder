// workshop_page_script_deck.mjs — the page's own script, part 2: the prompt card deck, rename, threads, the composer, running a task, start-up
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_DECK = String.raw`// ---- the prompt card deck: reusable starters from the card file on the shelf. Saved on this PC in Workshop\prompt_cards.json
// (GET / PUT /api/cards, Nov 20, 2026). Until then they lived only in this browser (localStorage wl.cards); on the first load
// with no card file, this browser's cards (or the starters) are copied into the file once. The browser's copy is read, never
// changed or removed.
const STARTERS = [
  { t: "Run program test suite", x: "Run the Program's self-tests and tell me the result: how many passed, how many failed, and for each failure its name, the message, and the file and line it points at. Do not change any files." },
  { t: "Diff Archive vs. Program", x: "Compare the Program files with their most recent copies in Archive and show what changed in each as a diff. Read-only: do not change anything." },
  { t: "Inspect only: read & plan", x: "Inspect only. Read the files this touches, explain in plain words how it works today, then give me a numbered plan for the change. Do not edit anything yet." },
  { t: "Check syntax & report", x: "Run a syntax check (node --check) on every .mjs file in Program and list any file that fails, with the error and its line. Do not change any files." },
  { t: "Audit changed files", x: "List every file changed in this thread and where its original was archived. Re-check each one: does it pass a syntax check, and does the change match what was asked? Point out anything unfinished." },
  { t: "Record a Logbook entry", x: "Add one entry at the bottom of the matching Logbooks\\<domain>.md file for the change made in this thread (only for non-obvious \"why\" decisions, hard constraints, subtle bug root causes, or major milestones): the date and time, what changed and why in plain words, every file changed with its archive path, and the test results. Append only: do not change, move or remove any earlier entry." },
];
let deckOpen = false, deckAt = -1, deckCards = null, deckErr = "", deckSaid = "", deckLoad = null, saveChain = Promise.resolve();
const cardsFile = () => I18N.vars.cardsFile || "Workshop\\prompt_cards.json";
const cleanCards = (v) => (Array.isArray(v) ? v.filter((c) => c && typeof c.t === "string" && typeof c.x === "string" && c.x.trim()).slice(0, 60).map((c) => ({ t: c.t.slice(0, 60), x: c.x.slice(0, 4000) })) : null);
function browserCards() { try { return cleanCards(JSON.parse(LS.get("wl.cards", "null"))); } catch (e) { return null; } }
function cardsGet() { return (deckCards || browserCards() || STARTERS).map((c) => ({ t: c.t, x: c.x })); }
async function putCards(list, importOnly) {
  const r = await api("/api/cards", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cards: list, importOnly: !!importOnly }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || "HTTP " + r.status); e.status = r.status; throw e; }
  return j;
}
// once per page: read the card file; if there is none yet, copy this browser's cards (or the starters) into it
function cardsLoad() {
  if (deckLoad) return deckLoad;
  deckLoad = (async () => {
    try {
      const j = await (await api("/api/cards")).json();
      if (j.exists && Array.isArray(j.cards)) { deckCards = cleanCards(j.cards) || []; deckErr = ""; return; }
      if (j.exists) { deckErr = t("deck.loadFailed", { file: cardsFile(), error: j.error || "?" }); return; }
      const mine = browserCards(), first = mine || STARTERS.map((c) => ({ t: c.t, x: c.x }));
      try { await putCards(first, true); deckCards = first; deckErr = ""; if (mine) deckSaid = t("deck.imported", { file: cardsFile() }); }
      catch (e) { if (e.status === 409) { deckLoad = null; return cardsLoad(); } deckErr = t("deck.saveFailed", { file: cardsFile(), error: e.message }); }
    } catch (e) { deckErr = t("deck.loadFailed", { file: cardsFile(), error: e.message }); deckLoad = null; }
  })().then(() => { if (deckOpen) renderDeck(); });
  return deckLoad;
}
// the whole deck goes to the file; saves run one after another, in order
function cardsSet(list) {
  if (!deckCards) { deckSaid = deckErr || t("deck.loading"); renderDeck(); return false; }
  deckCards = list.map((c) => ({ t: c.t, x: c.x })); deckSaid = "";
  const snap = deckCards.map((c) => ({ t: c.t, x: c.x }));
  saveChain = saveChain.then(() => putCards(snap)).then(() => {}, (e) => { deckSaid = t("deck.saveFailed", { file: cardsFile(), error: e.message }); if (deckOpen) renderDeck(); });
  return true;
}
function renderDeck() {
  const list = cardsGet();
  $("deckMsg").textContent = deckErr || deckSaid || (deckCards ? "" : t("deck.loading"));
  $("deckList").innerHTML = list.map((c, i) => "<div class='pcard' data-i='" + i + "'><button type='button' class='puse' data-a='use' title='" + esc(t("deck.use")) + "'><span class='pt'>" + esc(c.t || t("deck.untitled")) + "</span><span class='px'>" + esc(c.x) + "</span></button><div class='pacts'><button type='button' data-a='edit'>" + esc(t("deck.edit")) + "</button><button type='button' class='danger' data-a='del'>" + esc(t("deck.delete")) + "</button></div></div>").join("")
    + "<button type='button' class='padd' data-a='add'>" + esc(t("deck.add")) + "</button>" + (list.length ? "" : "<button type='button' class='padd' data-a='starters'>" + esc(t("deck.starters")) + "</button>");
}
function deckEdit(i) { deckAt = i; const c = i >= 0 ? cardsGet()[i] : { t: "", x: "" }; $("deckT").value = c.t; $("deckX").value = c.x; $("deckNote").textContent = ""; $("deckSave").textContent = i >= 0 ? t("deck.saveChanges") : t("deck.save"); $("deckEdit").hidden = false; $("deckT").focus(); }
function deckEditClose() { $("deckEdit").hidden = true; deckAt = -1; }
let deckFrom = null;                                                          // the button that opened the deck (the wheel or the Cards drawer)
function openDeck() { hideCard(); deckOpen = true; $("deck").hidden = false; deckEditClose(); renderDeck(); if (!deckCards) cardsLoad(); const b = $("deckList").querySelector(".puse,.padd"); if (b) b.focus(); }
function closeDeck(back) { deckOpen = false; $("deck").hidden = true; if (back !== false) (deckFrom && deckFrom.offsetParent ? deckFrom : $("task")).focus(); }
// a card's words go into the message box (after whatever is already there), with the cursor at the end, ready to edit or send
function useCard(c) {
  const ta = $("task");
  if (ta.readOnly) { closeDeck(); state(t("deck.busy")); return; }
  const had = ta.value.replace(/\s+$/, ""); ta.value = had ? had + "\n\n" + c.x : c.x;
  closeDeck(false); taClicked = true; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); fitBox(); ta.scrollTop = ta.scrollHeight;
}
// Pass 5A: the card wheel stands in the bench's lower-right corner (Lab, wider than 1024px); the Cards drawer beside
// Library opens the same deck where the wheel has no room, and in the clean looks
$("roloBtn").onclick = $("cardsBtn").onclick = (e) => { e.stopPropagation(); deckFrom = e.currentTarget; openDeck(); };
$("deckClose").onclick = () => closeDeck();
$("deck").addEventListener("click", (e) => { if (e.target === $("deck")) closeDeck(); });
$("deckList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a]"); if (!b) return;
  const a = b.dataset.a, card = b.closest(".pcard"), i = card ? +card.dataset.i : -1, list = cardsGet();
  if (a === "use" && list[i]) useCard(list[i]);
  else if (a === "add") deckEdit(-1);
  else if (a === "starters") { cardsSet(STARTERS.map((c) => ({ t: c.t, x: c.x }))); renderDeck(); }
  else if (a === "edit" && list[i]) deckEdit(i);
  else if (a === "del") { card.querySelector(".pacts").innerHTML = "<span class='sure'>" + esc(t("deck.sure")) + "</span><button type='button' class='danger' data-a='really'>" + esc(t("deck.delete")) + "</button><button type='button' data-a='keep'>" + esc(t("deck.keep")) + "</button>"; card.querySelector(".pacts button").focus(); }
  else if (a === "keep") renderDeck();
  else if (a === "really" && list[i]) { list.splice(i, 1); if (cardsSet(list)) deckEditClose(); renderDeck(); }
});
$("deckSave").onclick = () => {
  const title = $("deckT").value.trim(), x = $("deckX").value.replace(/\s+$/, "");
  if (!x.trim()) { $("deckNote").textContent = t("deck.needWords"); $("deckX").focus(); return; }
  const list = cardsGet(), c = { t: (title || x.trim().split("\n")[0]).slice(0, 60), x: x.slice(0, 4000) };
  if (deckAt >= 0 && list[deckAt]) list[deckAt] = c; else list.push(c);
  if (cardsSet(list)) deckEditClose(); renderDeck();
};
$("deckCancel").onclick = deckEditClose;
cardsLoad();                                                                     // on every page load: the one-time import happens here
function renameInline(target, id) {
  const old = target.textContent, inp = document.createElement("input");
  inp.className = "rn"; inp.value = old; inp.setAttribute("aria-label", "New name");
  target.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = async (save) => {
    if (done) return; done = true;
    const v = inp.value.trim(); inp.replaceWith(target);
    if (!save || !v || v === old) { if (libOpen) renderLib(); return; }
    try { const j = await post("/api/session/rename", { id: id, title: v }); target.textContent = j.title; if (thread && thread.id === id) { thread.title = j.title; setThreadBar(); } await loadThreads(); }
    catch (e) { state("couldn't rename: " + e.message); }
  };
  inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } };
  inp.onblur = () => finish(true);
  inp.onclick = (e) => e.stopPropagation();
}
// Pass 5A: the shelf as a drawer (860px and narrower; NARROW and setSide are in the core part): it closes when the window
// narrows to that, when a thread is opened from it, and on a click on the bench behind it; widening brings back the wide choice
NARROW.addEventListener("change", (e) => setSide(!e.matches && LS.get("wl.side", "1") === "1", true));
$("slots").addEventListener("click", (e) => { if (NARROW.matches && e.target.closest("[data-a=open]")) setSide(false, true); });
document.addEventListener("click", (e) => { if (NARROW.matches && !document.body.classList.contains("collapsed") && !e.target.closest("#side,#sideBtn,.tcard,.lib")) setSide(false, true); });
async function loadThreads() { try { threads = await (await api("/api/sessions")).json(); } catch (e) { return; } renderList(); }

// ---- thread bar ----
function setGauge(peak, budget) {
  const v = $("vesCtx"), r = $("ctxRow");
  if (!budget) { v.classList.add("idle"); v.classList.remove("hot"); v.style.setProperty("--lvl", "9%"); ctxSaid = "idle"; v.title = "Context: no thread on the bench"; rowSet(r, "CTX", "CTX · MEM", [segs("--"), segs("IdLE"), segs("--"), segs("--")], v.title, false); proSet($("proCtx"), "CTX", -1, t("pro.ctxIdle"), "", "", v.title, false); return; }
  const pct = Math.max(0, Math.min(100, Math.round(100 * peak / budget)));
  v.classList.remove("idle"); v.classList.toggle("hot", pct >= 80); v.style.setProperty("--lvl", Math.max(3, pct) + "%");
  ctxSaid = pct + "% · " + kTok(peak) + " / " + kTok(budget);
  v.title = "How full the Coder's context window got: " + ctxSaid + " (peak / room)";
  rowSet(r, "CTX", "CTX · MEM", [segs(pct2(pct / 100)), segs(kSeg(peak)) + unit("K"), segs(String(Math.round(budget / 1000))), segs(two(Math.max(0, budget - peak) / 1000))], v.title, pct >= 80);
  proSet($("proCtx"), "CTX", pct, kTok(peak) + " / " + kTok(budget), pct + "%", "", v.title, pct >= 80);
}
function setThreadBar() {
  $("tTitle").textContent = thread ? thread.title : t("bench.newTask"); $("tTitle").disabled = !thread || !!running;
  $("tMode").innerHTML = mode === "build" ? esc(t("bench.badgeBuild")) + "<span class='lx'>" + esc(t("bench.badgeBuildExt")) + "</span>" : esc(t("bench.badgeInspect")) + "<span class='lx'>" + esc(t("bench.badgeInspectExt")) + "</span>"; $("tMode").className = "badge " + mode;
  document.body.classList.toggle("fresh", !thread);
  $("hero").hidden = !!thread || $("turns").children.length > 0;
  $("task").placeholder = thread ? t("task.phReply") : t("task.ph");
  document.querySelectorAll(".trow[data-id]").forEach((el) => { el.classList.toggle("cur", !!thread && el.dataset.id === thread.id); el.classList.toggle("running", el.dataset.id === runningId); });
  scene(); fitBox();
}
$("tTitle").onclick = () => { if (thread && !running) renameInline($("tTitle"), thread.id); };

// ---- one turn ----
function kindOf(icon) { return /📚/.test(icon) ? "warm" : /✅/.test(icon) ? "ok" : /🚫|❌|⚠️|🔒|⛔|■/.test(icon) ? "no" : ""; }
function tagOf(icon) { for (const t of TAGS) if (icon && icon.indexOf(t[0]) === 0) return t[1]; return "step"; }
function cardChip(c) { const m = String(c).match(/^(.*?) line (\d+)$/); const f = (m ? m[1] : c).replace(/^.*[\\/]/, "").replace(/^\d+_/, "").replace(/\.md$/i, ""); return "<span><b>" + esc(m ? m[2] : "·") + "</b>" + esc(f) + "</span>"; }
function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
const COPY_REPORT = t("reply.copyReport");                                      // (turnEl's own t is a turn)
function turnEl(t) {
  const el = document.createElement("article"); el.className = "turn";
  el.innerHTML = "<div class='you'><div class='youcard'><div class='youmeta'></div><div class='youtext'></div></div></div>"
    + "<div class='drawer'><button type='button' class='dhead' aria-expanded='false'>" + SVG_COG + "<span class='dsum'>" + esc(window.t("turn.starting")) + "</span><span class='dlive'></span><span class='scope' aria-hidden='true'><i></i><svg viewBox='0 0 128 22' preserveAspectRatio='none'><path d='M0 11H8L11 4L15 18L19 7L22 13L25 11H38Q42 1 46 11T54 11H72L75 4L79 18L83 7L86 13L89 11H102Q106 1 110 11T118 11H128'/></svg></span><span class='latch' aria-hidden='true'><span class='chev'>▸</span></span><span class='filament' aria-hidden='true'><i></i></span></button>"
    + "<div class='dbody' hidden><ol class='steps'></ol><details class='thinkBox' hidden><summary>" + esc(window.t("turn.thinking")) + "</summary><pre class='think'></pre></details></div></div>"
    + "<div class='live' hidden></div><div class='reply md'></div>"
    + "<div class='actions' hidden><button type='button' class='act cr'>" + SVG_COPY + "<span>" + esc(window.t("turn.copyReply")) + "</span></button><button type='button' class='act adv'>" + SVG_COPY + "<span>" + esc(COPY_REPORT) + "</span></button><span class='snap' hidden></span><button type='button' class='act undo' hidden></button><span class='tmeta'></span><span class='saved' tabindex='0' role='img'>i</span></div>";
  el.querySelector(".youmeta").innerHTML = esc(window.t("turn.you", { n: t.n })) + " \u00b7 <span class='m-" + (t.mode === "build" ? "build" : "inspect") + "'>" + esc(t.mode === "build" ? window.t("bench.build") : window.t("bench.inspect")) + "</span>" + (t.allowDesk ? " \u00b7 " + esc(window.t("turn.deskOpen")) : "") + (t.started ? " \u00b7 " + esc(when(t.started)) : "");
  if (t.mode === "build") el.querySelector(".drawer").classList.add("mb");
  const yt = el.querySelector(".youtext"); yt.textContent = t.task || "";
  if (String(t.task || "").split("\n").length > 10 || String(t.task || "").length > 900) {
    yt.classList.add("clamp");
    const b = document.createElement("button"); b.type = "button"; b.className = "more"; b.textContent = window.t("turn.showMore");
    b.onclick = () => { const c = yt.classList.toggle("clamp"); b.textContent = c ? window.t("turn.showMore") : window.t("turn.showLess"); };
    el.querySelector(".youcard").appendChild(b);
  }
  el._s = { n: 0, cards: 0, diffs: 0, t0: Date.now(), secs: null };
  const head = el.querySelector(".dhead");
  head.onclick = () => { const d = el.querySelector(".drawer"), open = !d.classList.contains("open"); d.classList.toggle("open", open); el.querySelector(".dbody").hidden = !open; head.setAttribute("aria-expanded", open ? "true" : "false"); el.classList.toggle("wide", open && el._s.diffs > 0); };
  return el;
}
function sumText(el) { const s = el._s; return plural(s.n, "workshop step") + (s.cards ? " · " + plural(s.cards, "Shelf card") : "") + (s.diffs ? " · " + plural(s.diffs, "diff") : "") + (s.secs != null ? " · " + s.secs + " s" : ""); }
function addStep(el, s) {
  el._s.n++; el._s.cards += (s.cards || []).length; if (s.diff) el._s.diffs++;
  const li = document.createElement("li"); li.className = kindOf(s.icon || "");
  const d = document.createElement("details"); d.className = "step";
  d.innerHTML = "<summary><span class='tag'>" + esc(tagOf(s.icon)) + "</span>" + esc(s.label || "") + "</summary>";
  let body = "";
  if (s.cards && s.cards.length) body += "<div class='cards'>" + s.cards.map(cardChip).join("") + "</div>";
  if (s.input) body += "<div class='k'>input</div><pre>" + esc(s.input) + "</pre>";
  if (s.archive) body += "<div class='k'>archived original</div><pre>" + esc(s.archive) + "</pre>";
  if (s.diff) body += renderDiffBlock(s.diff);
  if (s.output) body += "<div class='k'>output</div><pre>" + esc(s.output) + "</pre>";
  if (body) { const div = document.createElement("div"); div.innerHTML = body; d.appendChild(div); } else d.classList.add("plain");
  if (s.diff) d.open = true;
  li.appendChild(d); el.querySelector(".steps").appendChild(li);
  el.querySelector(".dsum").textContent = sumText(el);
}
function addThinking(el, t) { const box = el.querySelector(".thinkBox"), pre = el.querySelector(".think"); box.hidden = false; pre.textContent += t; box.querySelector("summary").textContent = "Coder's thinking · " + pre.textContent.length.toLocaleString() + " characters"; }
function setMeta(el, t) {
  const bits = [];
  if (t.rounds != null) bits.push(plural(t.rounds, "round"));
  if (t.started && t.finished) { el._s.secs = Math.max(0, Math.round((new Date(t.finished) - new Date(t.started)) / 1000)); bits.push(el._s.secs + " s"); }
  if (t.context && t.context.budget) bits.push(Math.round(100 * t.context.peak / t.context.budget) + "% ctx");
  if (t.started) bits.push(when(t.started));
  if (t.status && t.status !== "done") bits.push(t.status);
  el.querySelector(".tmeta").textContent = bits.join(" · ");
  el.querySelector(".dsum").textContent = sumText(el);
}
function finishTurn(el, reply, copy, id) {
  el.querySelector(".live").hidden = true;
  el.querySelector(".reply").innerHTML = VELLUM + md(reply);
  const a = el.querySelector(".actions"); a.hidden = false;
  a.querySelector(".cr").onclick = async (e) => flash(e.currentTarget, await copyText(reply), t("turn.copyReply"));
  a.querySelector(".adv").onclick = async (e) => flash(e.currentTarget, await copyText(copy), COPY_REPORT);
  const sv = a.querySelector(".saved"); sv.title = t("turn.savedIn", { path: (I18N.vars.sessions || "") + id + ".json" }); sv.setAttribute("aria-label", sv.title);
}
// ---- Rewind (Dec 5, 2026; POST /api/session/undo, workshop_snapshots.mjs): a turn that changed files shows how many;
// the thread's latest such turn gets a one-click Undo Last Turn. A file changed since the turn asks first (the conflict list),
// then goes ahead with force; afterwards the thread is opened again, and the button is an Undone badge.
function setUndo(el) {
  const tu = el._turn, a = el.querySelector(".actions"), snap = a.querySelector(".snap"), b = a.querySelector(".undo");
  const files = tu && tu.snapshot && Array.isArray(tu.snapshot.files) ? tu.snapshot.files : [];
  snap.hidden = !files.length; b.hidden = true; b.disabled = false; b.classList.remove("did"); b.onclick = null;
  if (!files.length) return;
  snap.textContent = files.length === 1 ? t("undo.snapshotOne") : t("undo.snapshotMany", { n: files.length });
  snap.title = t("undo.snapshotTip", { files: files.map((f) => String(f.file || "")).join("\n") });
  if (tu.undone) { b.hidden = false; b.disabled = true; b.classList.add("did"); b.textContent = t("undo.undone"); b.title = t("undo.undoneAt", { when: when(tu.undone.at) }); return; }
  if (running || el !== $("turns").lastElementChild) return;                    // only the thread's latest turn, and not while a task runs
  b.hidden = false; b.textContent = t("undo.button"); b.title = t("undo.tip", { n: files.length }); b.dataset.undoTurn = String(tu.n);
  b.onclick = () => undoTurn(b);
}
function refreshUndo() { for (const el of $("turns").children) if (el._turn) setUndo(el); }
async function undoTurn(b) {
  if (running || !thread || b.disabled) return;
  const id = thread.id, n = +b.dataset.undoTurn;
  const go = async (force) => { const r = await api("/api/session/undo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id, turn: n, force: force }) }); return { r: r, j: await r.json().catch(() => ({})) }; };
  b.disabled = true; state(t("undo.working"));
  try {
    let x = await go(false);
    if (!x.r.ok && x.j.conflict) {
      if (!(await vConfirm({ title: t("undo.title"), message: t("undo.conflict", { files: (x.j.conflicts || []).map((f) => "  • " + f).join("\n") }), confirmLabel: t("undo.anyway"), danger: true }))) { b.disabled = false; state(t("undo.cancelled")); return; }
      x = await go(true);
    }
    if (!x.r.ok) throw new Error(x.j.error || "HTTP " + x.r.status);
    await openThread(id);
    state(t("undo.done", { restored: (x.j.restored || []).length, removed: (x.j.removed || []).length }));
  } catch (e) { b.disabled = false; state(t("undo.failed", { err: e.message })); }
}
const coderPart = (copy) => { const s = String(copy || ""), a = s.indexOf("## Coder's Lead Report"), b = s.indexOf("\n---\n", a); return a < 0 ? s : s.slice(s.indexOf("\n", a) + 1, b < 0 ? undefined : b).trim(); };

// ---- the dock ----
function setMode(m) {
  mode = m;
  document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-checked", b.dataset.mode === m ? "true" : "false"));
  $("dock").classList.toggle("build", m === "build"); setThreadBar();
}
document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => setMode(b.dataset.mode));
$("desk").onchange = () => $("deskL").classList.toggle("on", $("desk").checked);
function renderPins() {
  $("chips").innerHTML = pins.map((p, i) => "<span class='ftag'>" + esc(p) + "<button type='button' data-i='" + i + "' aria-label='Unpin " + esc(p) + "'>×</button></span>").join("");
  $("chips").querySelectorAll("button").forEach((b) => b.onclick = () => { pins.splice(+b.dataset.i, 1); renderPins(); });
  $("pinBtn").classList.toggle("pinned", pins.length > 0);
  $("quick").innerHTML = COMMON.filter((f) => pins.indexOf(f) < 0).map((f) => "<button type='button' class='qp' data-f='" + esc(f) + "'>" + esc(f.replace("Program/", "")) + "</button>").join(" ");
  $("quick").querySelectorAll(".qp").forEach((b) => b.onclick = () => { pins.push(b.dataset.f); renderPins(); });
}
function addPin(v) { v = String(v || "").trim(); if (v && pins.indexOf(v) < 0 && pins.length < 12) pins.push(v); renderPins(); }
$("pinBtn").onclick = () => { const open = $("pinPop").hidden; $("pinPop").hidden = !open; $("pinBtn").setAttribute("aria-expanded", open ? "true" : "false"); if (open) $("pinIn").focus(); };
// Browse… (Nov 23, 2026): the computer's own picker (POST /api/pin/browse, workshop_pin_browse.mjs), shown only where there
// is one (Settings' canBrowse); the file picked is pinned just as if it had been typed and Enter pressed, and a file the
// fence refuses is not pinned: the status line says why, in the same words a turn would use
$("pinBtn").addEventListener("click", async () => {
  if ($("pinPop").hidden) return;
  if (!SET) { try { await loadSettings(); } catch (e) {} }
  $("pinB").hidden = !(SET && SET.canBrowse);
});
$("pinB").onclick = async () => {
  const b = $("pinB"), label = b.textContent; if (b.disabled) return;
  b.disabled = true; b.textContent = t("wiz.browsing");
  try {
    const j = await post("/api/pin/browse", { typed: $("pinIn").value, allowDesk: $("desk").checked });
    if (j.ok && j.pin) { addPin(j.pin); $("pinIn").value = ""; } else if (j.error) state(j.error); else if (j.supported === false) b.hidden = true;
  } catch (e) { state(e.message); }
  finally { b.disabled = false; b.textContent = label; $("pinIn").focus(); }
};
$("pinIn").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addPin($("pinIn").value); $("pinIn").value = ""; } else if (e.key === "Escape") { $("pinBtn").onclick(); $("task").focus(); } };
function setKeyPref() { $("keyPref").textContent = sendKey === "enter" ? t("bench.enterSends") : t("bench.ctrlEnterSends"); $("keyPref").title = sendKey === "enter" ? t("bench.enterTip") : t("bench.ctrlEnterTip"); }
$("keyPref").onclick = () => { sendKey = sendKey === "enter" ? "ctrl" : "enter"; LS.set("wl.sendKey", sendKey); setKeyPref(); };
setKeyPref();
let taClicked = false;                                                           // over a thread the box stays one line tall until you click in it or types
function fitBox() {
  const ta = $("task"), eng = !!thread && document.activeElement === ta && !ta.readOnly && (taClicked || !!ta.value), was = ta.style.height;
  $("dock").classList.toggle("eng", eng); ta.rows = thread ? 1 : 2;
  ta.style.transition = "none"; ta.style.height = "auto";                        // measure the text with the glide switched off, then glide from the old height to the new
  const want = Math.min(Math.max(ta.scrollHeight + 2, thread ? (eng ? 96 : 44) : 0), Math.round(window.innerHeight * 0.4)) + "px";
  ta.style.height = was; void ta.offsetHeight; ta.style.transition = ""; ta.style.height = want;
  $("dock").classList.toggle("typed", !!ta.value.trim());
}
$("task").addEventListener("input", fitBox);
$("task").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing) return;
  if (sendKey === "enter" ? (!e.shiftKey && !e.ctrlKey && !e.metaKey) : (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
});
$("task").addEventListener("focus", fitBox); $("task").addEventListener("blur", () => { taClicked = false; fitBox(); });
$("task").addEventListener("pointerdown", () => { taClicked = true; setTimeout(fitBox, 0); });
renderPins();
// the turn clock: runs while a turn runs, then holds the final time
let clockT = null, clockT0 = 0;
$("clock").innerHTML = segs("00") + "<i class='col'></i>" + segs("00"); $("clock").dataset.t = "00:00";
function clockShow(secs) { const str = String(Math.min(99, Math.floor(secs / 60))).padStart(2, "0") + String(secs % 60).padStart(2, "0"); $("clock").querySelectorAll(".d7").forEach((x, i) => { if (x.getAttribute("data-c") !== str[i]) x.setAttribute("data-c", str[i]); }); $("clock").setAttribute("aria-label", "Time on this turn: " + Math.floor(secs / 60) + " min " + (secs % 60) + " s"); $("clock").dataset.t = str.slice(0, 2) + ":" + str.slice(2); }
function clockStart() { clearInterval(clockT); clockT0 = Date.now(); $("clock").className = "tclock live"; clockShow(0); clockT = setInterval(() => clockShow(Math.round((Date.now() - clockT0) / 1000)), 500); }
function clockStop() { if (clockT === null) return; clearInterval(clockT); clockT = null; clockShow(Math.round((Date.now() - clockT0) / 1000)); $("clock").className = "tclock held"; }
function clockReset() { clearInterval(clockT); clockT = null; clockShow(0); $("clock").className = "tclock"; }

// ---- sending and streaming ----
const scroller = () => $("scroller");
// following the live turn: on Send, and again when the working card appears, the thread jumps to the bottom so the
// live animation is in view; while the turn runs it stays at the bottom only as long as the reader is within ~80 px of it
// (scrolling up to read an earlier turn turns following off; scrolling back down turns it on again)
const STICK_PX = 80;
let follow = false;
const nearBottom = () => { const s = scroller(); return s.scrollHeight - s.scrollTop - s.clientHeight <= STICK_PX; };
const toBottom = () => { const s = scroller(); s.scrollTop = s.scrollHeight; };
scroller().addEventListener("scroll", () => { if (running) follow = nearBottom(); }, { passive: true });
new ResizeObserver(() => { if (running && follow) toBottom(); }).observe($("turns"));
function setRunning(on) { $("run").disabled = on; $("stop").disabled = !on; $("task").readOnly = on; $("newTask").disabled = on; $("tTitle").disabled = on || !thread; }
async function send() {
  if (running) return;
  const task = $("task").value.trim(); if (!task) { $("task").focus(); return; }
  setRunning(true); state("starting…");
  taClicked = false;
  const ac = new AbortController(); running = ac; scene(); clockStart(); follow = true; toBottom();
  let el = null, sentPins = pins.slice();
  const handle = (ev) => {
    if (ev.type === "start") {
      el = turnEl({ n: ev.turn, task: task, mode: ev.mode, allowDesk: ev.allowDesk, started: new Date().toISOString() });
      el.querySelector(".drawer").classList.add("running"); el.querySelector(".dlive").textContent = "starting…";
      $("hero").hidden = true; $("turns").appendChild(el); setTubes(0, 0); refreshUndo();
      if (!thread || thread.id !== ev.id) thread = { id: ev.id, title: ev.title };
      runningId = ev.id; setThreadBar(); loadThreads();
      $("task").value = ""; fitBox(); pins = []; renderPins(); $("pinPop").hidden = true; $("pinBtn").setAttribute("aria-expanded", "false");
      follow = true; toBottom();
      return;
    }
    if (!el) { if (ev.type === "step") state(ev.label); return; }
    if (ev.type === "status") { el.querySelector(".dlive").textContent = ev.text; state(ev.text); const rd = /round (\d+) of (\d+)/.exec(ev.text || ""); if (rd) setTubes(+rd[1], +rd[2]); }
    else if (ev.type === "meter") setGauge(ev.est, ev.budget);
    else if (ev.type === "step") addStep(el, ev);
    else if (ev.type === "plan") renderPlan(el, ev);
    else if (ev.type === "think") addThinking(el, ev.t);
    else if (ev.type === "text") { const lv = el.querySelector(".live"); lv.hidden = false; lv.textContent += ev.t; lv.scrollTop = 1e9; }
    else if (ev.type === "round") { const lv = el.querySelector(".live"); lv.textContent = ""; lv.hidden = true; }
    else if (ev.type === "report") finishTurn(el, ev.reply || coderPart(ev.copy), ev.copy, ev.id);
    else if (ev.type === "done") {
      el.querySelector(".drawer").classList.remove("running"); el.querySelector(".dlive").textContent = "";
      el._s.secs = Math.round((Date.now() - el._s.t0) / 1000); el.querySelector(".dsum").textContent = sumText(el);
      if (ev.title && thread) { thread.title = ev.title; }
      state(ev.status === "done" ? "done · reply below to keep going" : ev.status === "stopped" ? "stopped · what was done is saved; reply below to keep going" : "ended with an error (open the workshop steps for details)");
    }
    if (follow) toBottom();
  };
  try {
    const r = await api("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task: task, mode: mode, allowDesk: $("desk").checked, pins: sentPins, threadId: thread ? thread.id : null }), signal: ac.signal });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || ("HTTP " + r.status)); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) { const x = await rd.read(); if (x.done) break; buf += dec.decode(x.value, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) { try { handle(JSON.parse(line)); } catch (e) {} } } }
  } catch (e) { state(e.name === "AbortError" ? "stopped" : "error: " + e.message); if (el) { el.querySelector(".drawer").classList.remove("running"); el.querySelector(".dlive").textContent = ""; } }
  finally {
    running = null; runningId = null; leadBusy = false; clearTubes(); clockStop(); setRunning(false); setThreadBar(); $("task").focus();
    if (el && thread) { try { const t = await (await api("/api/session?id=" + encodeURIComponent(thread.id))).json(); const last = t.turns && t.turns[t.turns.length - 1]; if (last) { setMeta(el, last); el._turn = last; refreshUndo(); thread.title = t.title; setThreadBar(); if (last.context) setGauge(last.context.peak, last.context.budget); if (follow) toBottom(); } } catch (e) {} }
    loadThreads();
  }
}
$("run").onclick = send;
$("stop").onclick = async () => {
  $("stop").disabled = true; state("stopping (what was done so far is still saved)…");
  try { await api("/api/stop", { method: "POST" }); } catch (e) {}
  const r = running; setTimeout(() => { if (running === r && r) r.abort(); }, 6000);
};

// ---- opening a thread, starting fresh ----
function newTask() { if (running) return; thread = null; $("turns").innerHTML = ""; clockReset(); setGauge(0, 0); setThreadBar(); state(""); $("task").value = ""; fitBox(); $("task").focus(); }
$("newTask").onclick = newTask;
async function openThread(id) {
  if (running) { state("a task is running; it can be opened when it finishes"); return; }
  hideCard();
  try {
    const r = await api("/api/session?id=" + encodeURIComponent(id)), t = await r.json();
    if (!r.ok) throw new Error(t.error || "HTTP " + r.status);
    $("turns").innerHTML = ""; clockReset();
    for (const turn of t.turns || []) {
      const el = turnEl(turn);
      (turn.steps || []).forEach((s) => addStep(el, s));
      if (turn.thinking) addThinking(el, turn.thinking);
      setMeta(el, turn); el._turn = turn;
      finishTurn(el, turn.report || coderPart(turn.copy), turn.copy || turn.report || "", t.id);
      $("turns").appendChild(el);
    }
    thread = t; setThreadBar(); state(""); refreshUndo();
    const last = (t.turns || [])[t.turns.length - 1];
    setGauge(last && last.context ? last.context.peak : 0, last && last.context ? last.context.budget : 0);
    const lastEl = $("turns").lastElementChild; if (lastEl) scroller().scrollTop = Math.max(0, lastEl.offsetTop - 20);
    if (NARROW.matches) setSide(false, true);                                  // Pass 5A: closing the shelf drawer here is not remembered
    $("task").focus();
  } catch (e) { state("couldn't open that thread: " + e.message); }
}
window.addEventListener("resize", fitBox);
setMode("inspect"); setGauge(0, 0); setThreadBar(); fitBox(); loadThreads();
`;

export { SCRIPT_DECK };
