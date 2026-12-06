// workshop_page_script_shelf.mjs — the page's own script, part 1b: the shelf, the card beside it, and the Library.
// Moved out of workshop_page_script_core.mjs word for word on Nov 23, 2026 (core had reached its 34 KB ceiling); it runs
// right after core, in the same <script>, so nothing about how it behaves changed.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_SHELF = String.raw`// ---- the shelf, the card beside it, and the Library ----
const MARKS = ["crimson", "amber", "verdigris", "cobalt", "ivory"];
function hashOf(x) { let h = 2166136261; for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
function markOf(id) { const c = LS.get("wl.mark." + id, ""); return MARKS.indexOf(c) >= 0 ? c : ""; }
function factsOf(t) { return when(t.updated || t.created) + " \u00b7 " + (t.turns === 1 ? window.t("shelf.oneTurn") : window.t("shelf.nTurns", { n: t.turns })) + (t.changed ? " \u00b7 " + window.t("shelf.changed", { n: t.changed }) : "") + (t.status && t.status !== "done" ? " \u00b7 " + t.status : "") + (t.pinned ? " \u00b7 " + window.t("shelf.pinnedTag") : ""); }
function ribsOf(t) { const m = markOf(t.id); return (t.pinned ? "<i class='rib gold' aria-hidden='true'></i>" : "") + (m ? "<i class='rib " + m + "' aria-hidden='true'></i>" : ""); }
function byId(id) { return threads.find((x) => x.id === id); }
let shelfBook = {}, libOpen = false, libF = "all";
// Nine places on the shelf: pinned threads first, then the most recent. The bottom plank (places 6-8) takes books 1, 6, 9
// (the stacks seen from above), the two upper planks (0-5) books 2-5, 7, 8. In its pool a thread gets its own book (from
// its id) when free, else the next free one: no picture repeats, and each row still changes as threads come and go.
function shelfList(q) { const shown = threads.filter((t) => !q || String(t.find || t.title || "").toLowerCase().indexOf(q) >= 0); return shown.filter((t) => t.pinned).concat(shown.filter((t) => !t.pinned)); }
const BOOKS_LOW = [1, 6, 9], BOOKS_HIGH = [2, 3, 4, 5, 7, 8];
function booksFor(list) { const used = {}, out = {}; list.forEach((t, i) => { const pool = i >= 6 ? BOOKS_LOW : BOOKS_HIGH; let k = hashOf(String(t.id)) % pool.length; for (let n = 0; used[pool[k]] && n < pool.length; n++) k = (k + 1) % pool.length; used[pool[k]] = 1; out[t.id] = pool[k]; }); return out; }
function actsHtml(t) {
  const m = markOf(t.id) || "none";
  return "<button type='button' data-a='pin'>" + esc(t.pinned ? window.t("shelf.unpin") : window.t("shelf.pin")) + "</button><span class='marks' role='group' aria-label='" + esc(window.t("shelf.markColor")) + "'>" + ["none"].concat(MARKS).map((c) => "<button type='button' class='mk " + c + "' data-a='mark' data-c='" + c + "' title='" + esc(window.t("shelf.markTip", { c })) + "' aria-label='" + esc(window.t("shelf.markTip", { c })) + "' aria-pressed='" + (m === c) + "'></button>").join("") + "</span><button type='button' data-a='rename'>" + esc(window.t("shelf.rename")) + "</button><button type='button' class='danger' data-a='del'>" + esc(window.t("shelf.delete")) + "</button>";
}
function renderList() {
  const q = $("search").value.trim().toLowerCase(), all = shelfList(q), list = all.slice(0, 9);
  if (!q) shelfBook = booksFor(list);
  const book = q ? booksFor(list) : shelfBook;
  $("magBtn").classList.toggle("on", !!q);
  // a plank's stacks stand shoulder to shoulder in the middle; c0 / c1 / c2 say which side of a stack its ribbons go on (left, middle, right)
  $("slots").innerHTML = [0, 1, 2].map((r) => list.slice(r * 3, r * 3 + 3)).filter((row) => row.length).map((row, r) => "<div class='bay r" + r + "'>" + row.map((t, k) => {
    const title = t.title || "(untitled)", c = row.length === 1 ? 1 : row.length === 2 ? k * 2 : k;
    return "<div class='trow slot c" + c + " bs" + book[t.id] + (thread && thread.id === t.id ? " cur" : "") + (runningId === t.id ? " running" : "") + "' data-id='" + esc(t.id) + "'>"
      + "<button type='button' class='stack' data-a='open' aria-label='" + esc(window.t("shelf.openThread", { title })) + "'>" + ribsOf(t) + "<i class='bk'></i></button>"
      + "<button type='button' class='tmore' data-a='more' aria-label='" + esc(window.t("shelf.actions")) + "' aria-haspopup='true'>···</button>"
      + "<button type='button' class='plaque' data-a='open' tabindex='-1' aria-hidden='true'>" + esc(title) + "</button></div>";
  }).join("") + "</div>").join("") || "<div class='shelfnote'>" + esc(q ? t("shelf.noMatch", { q }) : t("shelf.empty")) + "</div>";
  $("libCount").textContent = "· " + threads.length;
  $("libBtn").title = "Library: every saved thread (" + threads.length + ")" + (all.length > 9 ? "; " + (all.length - 9) + " more than the shelf holds" : "");
  hideCard(); if (libOpen) renderLib();
}
// one way of doing each thing, shared by the card and the Library's rows
async function threadAct(btn, th, box) {
  const a = btn.dataset.a;
  if (a === "pin") { try { await post("/api/session/pin", { id: th.id, pinned: !th.pinned }); await loadThreads(); } catch (er) { state("couldn't pin: " + er.message); } }
  else if (a === "mark") { const c = btn.dataset.c; if (c === "none") LS.del("wl.mark." + th.id); else LS.set("wl.mark." + th.id, c); renderList(); }
  else if (a === "rename") { cardPinned = true; const tt = box.querySelector(".tt"), lo = tt.closest(".lopen"); if (lo) lo.replaceWith(tt); renameInline(tt, th.id); }   // in the Library the title sits inside its open-button
  // Pass 5A: Delete? [Yes, delete] [Cancel], Cancel focused; the files go to <archive>\deleted-threads, and if this thread was open the newest one left opens
  else if (a === "del") { cardPinned = true; box.querySelector(".lacts").innerHTML = "<span class='sure'>" + esc(t("lib.delSure", { where: I18N.vars.deletedThreads })) + "</span><button type='button' class='danger' data-a='really'>" + esc(t("lib.delYes")) + "</button><button type='button' data-a='cancel'>" + esc(t("lib.delNo")) + "</button>"; box.querySelector("[data-a=cancel]").focus(); }
  else if (a === "cancel") renderList();
  else if (a === "really") {
    const was = !!thread && thread.id === th.id;
    try { await post("/api/session/delete", { id: th.id }); LS.del("wl.mark." + th.id); threads = threads.filter((x) => x.id !== th.id); renderList(); state(t("lib.deleted", { where: I18N.vars.deletedThreads }));
      await loadThreads(); if (was) { if (threads[0]) openThread(threads[0].id); else newTask(); } }
    catch (er) { state(t("lib.delFailed", { error: er.message })); }
  }
}
// the card: full title, when, how many turns, and the actions. It opens beside the shelf for the stack under the pointer
// (or the one with keyboard focus) and stays while the pointer is on it; ··· pins it open.
let cardId = null, cardPinned = false, cardShowT = null, cardHideT = null;
function hideCard() { clearTimeout(cardShowT); clearTimeout(cardHideT); if (cardId === null) return; const s = document.querySelector(".slot.hot"); if (s) s.classList.remove("hot"); cardId = null; cardPinned = false; $("tcard").classList.remove("open"); }
function showCard(slot, pin) {
  clearTimeout(cardShowT); clearTimeout(cardHideT);
  const t = byId(slot.dataset.id), c = $("tcard"); if (!t) return;
  if (cardId !== t.id || !c.classList.contains("open")) {
    const old = document.querySelector(".slot.hot"); if (old) old.classList.remove("hot");
    c.innerHTML = "<div class='trow' data-id='" + esc(t.id) + "'><div class='tt'>" + esc(t.title || "(untitled)") + "</div><div class='tm'>" + esc(factsOf(t)) + "</div><div class='lacts'>" + actsHtml(t) + "</div></div>";
    const sr = $("side").getBoundingClientRect(), r = slot.getBoundingClientRect();
    c.style.left = Math.max(8, Math.min(sr.right + 8, window.innerWidth - c.offsetWidth - 8)) + "px";
    c.style.top = Math.max(8, Math.min(r.top, window.innerHeight - c.offsetHeight - 8)) + "px";
    slot.classList.add("hot"); cardId = t.id; c.classList.add("open");
  }
  if (pin) { cardPinned = true; const b = c.querySelector(".lacts button"); if (b) b.focus(); }
}
const slotOf = (e) => (e.target.closest && e.target.closest(".stack,.plaque,.tmore")) ? e.target.closest(".slot") : null;
$("slots").addEventListener("mouseover", (e) => { const s = slotOf(e); if (!s || cardPinned) return; clearTimeout(cardHideT); if (cardId === s.dataset.id) return; clearTimeout(cardShowT); cardShowT = setTimeout(() => showCard(s, false), cardId === null ? 140 : 300); });
$("slots").addEventListener("mouseout", (e) => { if (!slotOf(e) || cardPinned) return; clearTimeout(cardShowT); clearTimeout(cardHideT); cardHideT = setTimeout(hideCard, 320); });
$("slots").addEventListener("focusin", (e) => { const s = slotOf(e); if (s && !cardPinned && e.target.matches(".stack:focus-visible")) showCard(s, false); });
$("slots").addEventListener("click", (e) => {
  const b = e.target.closest("button"), s = b && b.closest(".slot"); if (!s) return;
  if (b.dataset.a === "more") { e.stopPropagation(); if (cardPinned && cardId === s.dataset.id) hideCard(); else showCard(s, true); }
  else { hideCard(); openThread(s.dataset.id); }
});
$("tcard").addEventListener("mouseenter", () => { clearTimeout(cardHideT); clearTimeout(cardShowT); });
$("tcard").addEventListener("mouseleave", () => { if (!cardPinned) { clearTimeout(cardHideT); cardHideT = setTimeout(hideCard, 320); } });
$("tcard").addEventListener("click", (e) => { e.stopPropagation(); const b = e.target.closest("button[data-a]"), t = byId(cardId); if (b && t) threadAct(b, t, $("tcard")); });
// search: the magnifying glass opens a small bar; Escape clears and closes, a click elsewhere just closes
function searchOpen() { return $("searchPop").classList.contains("open"); }
function openSearch() { $("searchPop").classList.add("open"); $("magBtn").setAttribute("aria-expanded", "true"); $("search").focus(); $("search").select(); }
function closeSearch(clear) { if (clear && $("search").value) { $("search").value = ""; renderList(); } $("searchPop").classList.remove("open"); $("magBtn").setAttribute("aria-expanded", "false"); }
$("magBtn").onclick = (e) => { e.stopPropagation(); if (searchOpen()) closeSearch(false); else openSearch(); };
$("searchPop").addEventListener("click", (e) => e.stopPropagation());
$("searchX").onclick = () => { closeSearch(true); $("magBtn").focus(); };
$("search").addEventListener("input", renderList);
$("search").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearch(true); $("magBtn").focus(); } else if (e.key === "Enter") { const s = document.querySelector(".slot"); if (s) { closeSearch(false); openThread(s.dataset.id); } } });
document.addEventListener("click", (e) => { if (cardId !== null && !e.target.closest(".rn")) hideCard(); if (searchOpen()) closeSearch(false); });
document.addEventListener("keydown", (e) => { if (e.key !== "Escape" || e.defaultPrevented) return; if (cardId !== null) hideCard(); else if (deckOpen) { if (!$("deckEdit").hidden) deckEditClose(); else closeDeck(); } else if (libOpen) closeLib(); });
// the Library: every saved thread
function renderLib() {
  const q = $("libSearch").value.trim().toLowerCase();
  const rows = shelfList(q).filter((t) => libF === "all" || (libF === "pinned" ? t.pinned : !!markOf(t.id)));
  $("libList").innerHTML = rows.map((t) => "<div class='trow lrow" + (thread && thread.id === t.id ? " cur" : "") + "' data-id='" + esc(t.id) + "'><span class='lthumb bs" + (shelfBook[t.id] || hashOf(String(t.id)) % 9 + 1) + "' aria-hidden='true'>" + ribsOf(t) + "<i class='bk'></i></span>"
    + "<button type='button' class='lopen' data-a='open'><span class='tt'>" + esc(t.title || "(untitled)") + "</span><span class='tm'>" + esc(factsOf(t)) + "</span></button><span class='lacts'>" + actsHtml(t) + "</span></div>").join("")
    || "<div class='libempty'>" + esc(threads.length ? t("lib.noMatch") : t("lib.empty")) + "</div>";
  $("libShown").textContent = rows.length === threads.length ? (threads.length === 1 ? t("lib.oneThread") : t("lib.nThreads", { n: threads.length })) : t("lib.shownOf", { shown: rows.length, total: threads.length });
  document.querySelectorAll("#libTabs button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.f === libF ? "true" : "false"));
}
function openLib() { hideCard(); libOpen = true; $("lib").hidden = false; renderLib(); $("libSearch").focus(); }
function closeLib() { libOpen = false; $("lib").hidden = true; $("libBtn").focus(); }
$("libBtn").onclick = (e) => { e.stopPropagation(); openLib(); };
$("libClose").onclick = closeLib;
$("lib").addEventListener("click", (e) => { if (e.target === $("lib")) closeLib(); });
$("libSearch").addEventListener("input", renderLib);
$("libTabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-f]"); if (b) { libF = b.dataset.f; renderLib(); } });
$("libList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a]"), row = b && b.closest(".lrow"), t = row && byId(row.dataset.id); if (!t) return;
  if (b.dataset.a === "open") { closeLib(); openThread(t.id); } else threadAct(b, t, row);
});
$("libPath").textContent = I18N.vars.sessions || "";                            // where the threads are kept (from the settings)
$("libCopy").onclick = async () => flash($("libCopy"), await copyText($("libPath").textContent), t("lib.copyPath"));`;

export { SCRIPT_SHELF };
