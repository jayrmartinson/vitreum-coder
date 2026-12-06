// workshop_page_script_memory.mjs — the page's own script (Nov 23, 2026): the small memory light in the strip under the
// message box, fed by the "memory" object that GET /api/status returns on every poll (workshop_memory_keeper.mjs).
// Hidden while the keeper is idle, paused or yielding; "Updating memory… (n to file)" or "Archiving & updating memory…"
// while it works; "Memory updated" for about five seconds when it has saved something, then hidden again.
// "Saved something" is read from its two counters (builtThisRun, rolledUpThisRun), which only ever go up while the Lead
// runs: a run that finished between two polls is still noticed, and a run cut short by a live turn (busy, then idle with
// nothing new) says nothing rather than claim an update. The first poll after the page opens only takes a baseline,
// so work done before the page was open is not announced.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; one inline file, one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_MEMORY = String.raw`// ---- the memory light (under the message box) ----
const MEM_BUSY = ["carding", "rolling-up"], MEM_DONE_MS = 5000;
let memLast = null, memDoneT = null;
const memNum = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.floor(Number(x)) : 0);
// one poll's memory object -> what to show: "busy", "done" (with how much was saved), "keep" (a "done" still showing) or "hide"
function memNext(prev, m, doneShowing) {
  if (!m || typeof m !== "object") return { show: "hide", prev: prev };
  const now = { cards: memNum(m.builtThisRun), rolled: memNum(m.rolledUpThisRun) };
  // while it works the baseline stays where the run began, so "done" counts the whole run (a page opened mid-run starts here)
  if (MEM_BUSY.indexOf(m.state) >= 0) return { show: "busy", rolling: m.state === "rolling-up", pending: memNum(m.pendingCards), prev: prev && now.cards >= prev.cards && now.rolled >= prev.rolled ? prev : now };
  if (!prev || now.cards < prev.cards || now.rolled < prev.rolled) return { show: doneShowing ? "keep" : "hide", prev: now };   // first look, or the Lead restarted
  const cards = now.cards - prev.cards, rolled = now.rolled - prev.rolled;
  if (cards + rolled > 0) return { show: "done", cards: cards, rolled: rolled, prev: now };
  return { show: doneShowing ? "keep" : "hide", prev: now };
}
function memHide() { clearTimeout(memDoneT); memDoneT = null; $("memPill").hidden = true; $("memPill").className = "mempill"; }
function memShow(m) {
  const v = memNext(memLast, m, memDoneT !== null), el = $("memPill"), tx = $("memText");
  memLast = v.prev;
  if (v.show === "keep") return;
  if (v.show === "hide") { memHide(); return; }
  clearTimeout(memDoneT); memDoneT = null;
  if (v.show === "busy") {
    el.className = "mempill busy";
    tx.textContent = v.rolling ? t("mem.rolling") : v.pending > 0 ? t("mem.cardingN", { n: v.pending }) : t("mem.carding");
    el.title = t("mem.tipBusy");
  } else {
    el.className = "mempill done";
    tx.textContent = t("mem.done");
    el.title = t("mem.tipDone", { cards: v.cards, rolled: v.rolled });
    memDoneT = setTimeout(memHide, MEM_DONE_MS);
  }
  el.hidden = false;
}
`;

export { SCRIPT_MEMORY };
