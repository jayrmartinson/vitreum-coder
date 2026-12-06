// workshop_page_script_diff.mjs — the page's own script: visual diff cards (Pass B, Dec 5, 2026). Part of the Workshop Lead
// page (workshop_page.mjs joins the parts right before the deck's script; the page stays one inline file and one <script>).
// A Coder edit's unified diff becomes a card: the file's name, +N / -M badges, a table with the old and new line numbers,
// the sign and the code, a divider row for each @@ hunk, and a Visual / Raw button that flips only that card.
//  - every piece of the diff (file names and code alike) goes through esc(): nothing in a diff is ever markup
//  - a diff with no @@ hunk (a plain message, a binary notice) is shown as the plain text block, as before
//  - <html data-vdiff="0"> (Settings → Visual diff cards off) gives the classic plain text block straight away
//  - one click listener on the document flips the cards, so steps streamed in and threads loaded later both work
// Uses esc() and diffHtml() from workshop_page_script_core.mjs and t() for the words. The text is String.raw, exactly as it
// is sent: no ${…} and no backticks inside.

const SCRIPT_DIFF = String.raw`// ---- visual diff cards (Pass B): parseDiff -> rows with line numbers; renderDiffBlock -> the card, or the plain block ----
function diffName(l) {
  let p = l.slice(4).split("\t")[0].trim();
  if (/^"(.*)"$/.test(p)) p = p.slice(1, -1);
  return p === "/dev/null" ? "" : p.replace(/^[ab]\//, "");
}
function parseDiff(raw) {
  const lines = String(raw == null ? "" : raw).replace(/\r/g, "").split("\n"), rows = [];
  let oldF = "", newF = "", o = 0, n = 0, oL = 0, nL = 0, hunks = 0, added = 0, removed = 0, m;
  for (const l of lines) {
    if ((m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l))) {
      o = +m[1]; n = +m[3]; oL = m[2] == null ? 1 : +m[2]; nL = m[4] == null ? 1 : +m[4]; hunks++;
      rows.push({ k: "hunk", text: l }); continue;
    }
    if (oL > 0 || nL > 0) {
      if (l[0] === "+") { rows.push({ k: "add", n: n++, text: l.slice(1) }); added++; nL--; continue; }
      if (l[0] === "-") { rows.push({ k: "del", o: o++, text: l.slice(1) }); removed++; oL--; continue; }
      if (l[0] === " " || l === "") { rows.push({ k: "ctx", o: o++, n: n++, text: l.slice(1) }); oL--; nL--; continue; }
    }
    if (/^--- /.test(l)) { oldF = diffName(l); continue; }
    if (/^\+\+\+ /.test(l)) { newF = diffName(l); continue; }
    if (l.trim()) rows.push({ k: "note", text: l });      // "\ No newline at end of file", "… (N more diff lines cut)", other words
  }
  return { file: newF || oldF || "diff", added, removed, hunks, rows };
}
const VDIFF_ROW = { add: ["va", "+"], del: ["vd", "-"], ctx: ["vc", " "] };
function diffRows(rows) {
  return rows.map((r) => {
    if (r.k === "hunk") return "<tr class='vh'><td colspan='4'>" + esc(r.text) + "</td></tr>";
    if (r.k === "note") return "<tr class='vn'><td colspan='4'>" + esc(r.text) + "</td></tr>";
    const c = VDIFF_ROW[r.k];
    return "<tr class='" + c[0] + "'><td class='lo'>" + (r.o == null ? "" : r.o) + "</td><td class='ln'>" + (r.n == null ? "" : r.n) + "</td><td class='sg'>" + c[1] + "</td><td class='cd'>" + esc(r.text) + "</td></tr>";
  }).join("");
}
function renderDiffBlock(raw) {
  const text = String(raw == null ? "" : raw), plain = "<pre class='diffpre' style='white-space:pre'>" + diffHtml(text) + "</pre>";
  const d = parseDiff(text);
  if (!d.hunks || document.documentElement.dataset.vdiff === "0") return "<div class='k'>diff</div>" + plain;
  return "<div class='vdiff' data-mode='visual'><div class='vdh'><span class='vdf' title='" + esc(d.file) + "'>" + esc(d.file) + "</span>"
    + "<span class='vdb add' title='" + esc(t("diff.added", { n: d.added })) + "'>+" + d.added + "</span><span class='vdb del' title='" + esc(t("diff.removed", { n: d.removed })) + "'>-" + d.removed + "</span>"
    + "<button type='button' class='vdt' aria-pressed='false' title='" + esc(t("diff.toggleTip")) + "'>" + esc(t("diff.raw")) + "</button></div>"
    + "<div class='vdv'><table class='vdtab'><tbody>" + diffRows(d.rows) + "</tbody></table></div>" + plain.replace("<pre class='diffpre'", "<pre class='diffpre vdr'") + "</div>";
}
// flips one card between the table and the raw text (the button names the view it switches to)
function vdiffToggle(btn) {
  const card = btn.closest(".vdiff"); if (!card) return;
  const raw = card.dataset.mode !== "raw";
  card.dataset.mode = raw ? "raw" : "visual";
  btn.textContent = t(raw ? "diff.visual" : "diff.raw"); btn.setAttribute("aria-pressed", raw ? "true" : "false");
}
document.addEventListener("click", (e) => { const b = e.target && e.target.closest ? e.target.closest(".vdt") : null; if (b) vdiffToggle(b); });
`;

export { SCRIPT_DIFF };
