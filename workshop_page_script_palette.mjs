// workshop_page_script_palette.mjs — the page's own script (Pass 5A, Nov 21, 2026): the "Custom" look's palette builder,
// shared by Settings → General and step 1 of the setup wizard. Six swatches (a colour picker and a #RRGGBB box each),
// "Start from…" any built-in look, a readability line (WCAG contrast, from PAL in workshop_palette.mjs), Copy palette and
// Import palette (a JSON string). Every change shows at once; nothing is saved until Save / Finish, and Cancel puts the
// saved colours back. Part of the Workshop Lead page (workshop_page.mjs joins the parts; one inline file, one <script>).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_PALETTE = String.raw`// ---- Pass 5A: the Custom look's palette builder ----
const PAL_NAMES = { bg: "pal.bg", surface: "pal.surface", text: "pal.text", accent: "pal.accent", line: "pal.line", ok: "pal.ok" };
const palSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function palSwatch(p) { return "<span class='sw'>" + [p.bg, p.surface, p.line, p.accent].map((c) => "<i style='background:" + esc(c) + "'></i>").join("") + "</span>"; }
// the page's <style id=palCss> holds the Custom look's colours: swap them for these (only checked #rrggbb ever goes in)
function palPreview(p) {
  let css = ""; try { css = PAL.css(p); } catch (e) { return; }
  $("palCss").textContent = css;
  document.querySelectorAll(".lookcard[data-id=custom] .sw").forEach((s) => { s.outerHTML = palSwatch(PAL.check(p)); });
}
function palRow(pre, on) { $(pre + "PalRow").hidden = !on; }
// how readable the colours are: text on the panels and on the page, and the words on accent-coloured buttons
function palCheck(box, p) {
  const r = PAL.report(p), ok = (x) => x >= 4.5, line = box.querySelector(".palcheck");
  const part = (label, x) => esc(label) + " <b>" + x.toFixed(1) + ":1</b> " + (ok(x) ? "✓" : "⚠");
  line.innerHTML = part(t("pal.cText"), r.text) + " · " + part(t("pal.cPage"), r.page) + " · " + part(t("pal.cAccent", { color: t(r.onAccentColor === "#ffffff" ? "pal.white" : "pal.black") }), r.onAccent)
    + (ok(r.text) && ok(r.page) && ok(r.onAccent) ? "" : "<br>" + esc(t("pal.hard")));
  line.className = "palcheck " + (ok(r.text) && ok(r.page) && ok(r.onAccent) ? "ok" : "warn");
}
function palRender(box, get) {
  const p = get();
  box.innerHTML = "<label class='palfrom'><span>" + esc(t("pal.from")) + "</span><select data-p='from'><option value=''>" + esc(t("pal.fromPick")) + "</option>"
    + Object.keys(PAL.PRESETS).map((k) => "<option value='" + esc(k) + "'>" + esc(t((SET.themes.find((x) => x.id === k) || {}).nameKey || k)) + "</option>").join("") + "</select></label>"
    + "<div class='palgrid'>" + PAL.KEYS.map((k) => "<label class='palrow'><input type='color' data-k='" + k + "' value='" + esc(p[k]) + "' aria-label='" + esc(t(PAL_NAMES[k])) + "'><span class='palname'>" + esc(t(PAL_NAMES[k])) + "</span>"
      + "<input class='palhex' data-h='" + k + "' value='" + esc(p[k]) + "' maxlength='7' spellcheck='false' autocomplete='off' aria-label='" + esc(t(PAL_NAMES[k]) + " (#RRGGBB)") + "'></label>").join("") + "</div>"
    + "<div class='palcheck' role='status'></div>"
    + "<div class='palio'><button type='button' class='sbtn' data-p='copy'><span>" + esc(t("pal.copy")) + "</span></button><button type='button' class='sbtn' data-p='import'>" + esc(t("pal.import")) + "</button><span class='palmsg' role='status'></span></div>"
    + "<div class='palimp' hidden><textarea rows='2' spellcheck='false' aria-label='" + esc(t("pal.paste")) + "' placeholder='" + esc(t("pal.pastePh")) + "'></textarea><button type='button' class='sbtn' data-p='apply'>" + esc(t("pal.apply")) + "</button><button type='button' class='sbtn' data-p='cancel'>" + esc(t("pal.cancel")) + "</button></div>";
  palCheck(box, p);
}
// one builder in a box: get() reads the draft's palette, set(p) writes it (Settings' draft or the wizard's)
function palBuild(box, get, set) {
  const put = (p) => { set(p); palPreview(p); palCheck(box, p); };
  const note = (text, kind) => { const m = box.querySelector(".palmsg"); m.textContent = text; m.className = "palmsg " + (kind || ""); };
  palRender(box, get);
  box.oninput = (e) => {
    const el = e.target;
    if (el.dataset.k) { const p = Object.assign({}, get()); p[el.dataset.k] = el.value.toLowerCase(); box.querySelector("[data-h=" + el.dataset.k + "]").value = p[el.dataset.k]; box.querySelector("[data-h=" + el.dataset.k + "]").classList.remove("bad"); put(p); }
    else if (el.dataset.h) {
      const v = el.value.trim(), good = /^#[0-9a-fA-F]{6}$/.test(v); el.classList.toggle("bad", !good);
      if (good) { const p = Object.assign({}, get()); p[el.dataset.h] = v.toLowerCase(); box.querySelector("[data-k=" + el.dataset.h + "]").value = p[el.dataset.h]; put(p); }
    }
  };
  box.onchange = (e) => {
    if (e.target.dataset.p !== "from" || !PAL.PRESETS[e.target.value]) return;
    const p = Object.assign({}, PAL.PRESETS[e.target.value]); set(p); palPreview(p); palRender(box, get); note(t("pal.started", { name: t((SET.themes.find((x) => x.id === e.target.value) || {}).nameKey || "") }), "ok");
  };
  box.onclick = async (e) => {
    const b = e.target.closest("button[data-p]"); if (!b) return;
    const imp = box.querySelector(".palimp"), a = b.dataset.p;
    if (a === "copy") flash(b, await copyText(JSON.stringify(get())), t("pal.copy"));
    else if (a === "import") { imp.hidden = false; imp.querySelector("textarea").value = ""; imp.querySelector("textarea").focus(); note(""); }
    else if (a === "cancel") { imp.hidden = true; note(""); }
    else if (a === "apply") {
      let p; try { p = PAL.check(imp.querySelector("textarea").value.trim()); } catch (er) { note(er.message, "err"); return; }
      set(p); palPreview(p); palRender(box, get); note(t("pal.imported"), "ok");
    }
  };
}
`;

export { SCRIPT_PALETTE };
