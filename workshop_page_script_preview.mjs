// workshop_page_script_preview.mjs — the page's own script for the Collapsible Live Preview Drawer (v1.2, Dec 11, 2026).
// A compact "Preview" toggle in the threadbar (.hutch) opens a docked side drawer next to the run feed (#scroller):
// header (project name, Reload, Open in Tab, Close), a sandboxed <iframe id="pvFrame">, and a live runtime error strip.
// The drawer talks only to GET /api/preview/info; runtime errors arrive as postMessage events from the iframe with
// data.type === "vitreum-preview-err" (the sandboxed frame's origin is "null", so only event.source is checked).
// Everything dynamic goes in through textContent or esc(); the iframe sandbox is never widened.
const SCRIPT_PREVIEW = String.raw`// ---- Collapsible Live Preview Drawer (v1.2, Dec 11, 2026) ----
(function () {
  // the page's words (workshop_i18n.mjs): the chosen language, else the English given here; {name} slots filled from v
  var word = function (k, en, v) { var d = (typeof I18N === "object" && I18N && I18N.dict) || {}; var s = String(Object.prototype.hasOwnProperty.call(d, k) ? d[k] : en); if (v) s = s.replace(/\{(\w+)\}/g, function (m, n) { return v[n] !== undefined && v[n] !== null ? String(v[n]) : m; }); return s; };
  var pvErrs = [];                       // last 8 runtime errors: { message, source, line }
  var pvHasIndex = false;                // last info.hasIndex
  var pvUrl = null;                      // last info.url (null when there is no index.html)

  function pvEl(id) { return document.getElementById(id); }

  // --- the toggle button in the composer rail (beside Pin a file; leaves .threadbar .hutch untouched) ---
  var pinBtn = pvEl("pinBtn");
  if (!pinBtn || !pinBtn.parentNode) return;
  var pvBtn = document.createElement("button");
  pvBtn.type = "button";
  pvBtn.id = "pvBtn";
  pvBtn.className = "tool";
  pvBtn.title = word("pv.btnTip", "Live preview of this project's page");
  pvBtn.setAttribute("aria-pressed", "false");
  pvBtn.textContent = word("pv.btn", "Preview");
  pvBtn.setAttribute("data-i18n", "pv.btn"); pvBtn.setAttribute("data-i18n-title", "pv.btnTip");   // a language switch re-reads these
  pinBtn.insertAdjacentElement("afterend", pvBtn);

  // --- the drawer itself: wrap #scroller (the run feed) so the drawer sits beside it ---
  var sc = pvEl("scroller");
  if (!sc || !sc.parentNode) return;
  var pvWrap = document.createElement("div");
  pvWrap.id = "pvWrap";
  sc.parentNode.insertBefore(pvWrap, sc);
  pvWrap.appendChild(sc);
  pvWrap.insertAdjacentHTML("beforeend",
    "<div id='pvDrawer' hidden>" +
      "<div class='pvHead'>" +
        "<span class='pvName' id='pvName'></span>" +
        "<button type='button' class='pvBtn' id='pvReload' data-i18n='pv.reload' data-i18n-title='pv.reloadTip'></button>" +
        "<a class='pvBtn' id='pvOpen' target='_blank' rel='noopener' data-i18n='pv.open' data-i18n-title='pv.openTip'></a>" +
        "<button type='button' class='pvBtn pvDanger' id='pvClose' data-i18n='pv.close' data-i18n-title='pv.closeTip'></button>" +
      "</div>" +
      "<iframe id='pvFrame' sandbox='allow-scripts allow-forms allow-pointer-lock' data-i18n-title='pv.frame'></iframe>" +
      "<div class='pvNote' id='pvNote' hidden></div>" +
      "<div id='pvErr' hidden>" +
        "<div class='pvErrHead'>" +
          "<span class='pvErrTitle' data-i18n='pv.errTitle'></span>" +
          "<button type='button' class='pvBtn' id='pvErrClear' data-i18n='pv.clear' data-i18n-title='pv.clearTip'></button>" +
          "<button type='button' class='pvBtn' id='pvErrSend' data-i18n='pv.send' data-i18n-title='pv.sendTip'></button>" +
        "</div>" +
        "<div id='pvErrList'></div>" +
      "</div>" +
    "</div>");

  var pvDrawer = pvEl("pvDrawer");
  var pvFrame = pvEl("pvFrame");
  var pvNote = pvEl("pvNote");
  // the drawer's fixed words: English here, the chosen language on top (data-i18n keeps them in step on a language switch)
  [["pvReload", "Reload", "Reload the preview"], ["pvOpen", "Open in Tab", "Open the preview in a new tab"], ["pvClose", "Close", "Close the preview drawer"],
   ["pvErrClear", "Clear", "Clear the error list"], ["pvErrSend", "Send to Coder", "Copy the errors into the message box"]].forEach(function (w) {
    var b = pvEl(w[0]); b.textContent = word(b.getAttribute("data-i18n"), w[1]); b.title = word(b.getAttribute("data-i18n-title"), w[2]);
  });
  pvFrame.title = word("pv.frame", "Live preview");
  pvDrawer.querySelector(".pvErrTitle").textContent = word("pv.errTitle", "Runtime errors");
  pvEl("pvName").textContent = word("pv.btn", "Preview");

  function pvOpenDrawer() {
    pvDrawer.hidden = false;
    pvBtn.setAttribute("aria-pressed", "true");
    pvInfo(false);
  }
  function pvCloseDrawer() {
    pvDrawer.hidden = true;
    pvBtn.setAttribute("aria-pressed", "false");
    pvFrame.src = "about:blank";
  }
  pvBtn.onclick = function () { pvDrawer.hidden ? pvOpenDrawer() : pvCloseDrawer(); };
  pvEl("pvClose").onclick = pvCloseDrawer;
  pvEl("pvReload").onclick = function () { pvInfo(true); };

  // --- info: GET /api/preview/info ---
  function pvInfo(isReload) {
    api("/api/preview/info").then(function (r) { return r.json(); }).then(function (j) {
      pvHasIndex = !!(j && j.ok && j.hasIndex);
      pvUrl = (pvHasIndex && j.url) ? j.url : null;
      pvEl("pvName").textContent = (j && j.projectName) ? j.projectName : word("pv.btn", "Preview");
      var open = pvEl("pvOpen");
      if (pvUrl) { open.href = pvUrl; open.hidden = false; } else { open.hidden = true; open.removeAttribute("href"); }
      if (pvHasIndex) {
        pvBtn.classList.add("ready");
        pvNote.hidden = true;
        pvFrame.hidden = false;
        if (!pvDrawer.hidden) pvFrame.src = isReload ? (pvUrl + "?t=" + Date.now()) : pvUrl;
      } else {
        pvBtn.classList.remove("ready");
        pvFrame.hidden = true;
        pvFrame.removeAttribute("src");
        pvNote.hidden = false;
        pvNote.textContent = word("pv.noIndex", "No index.html in this project");
      }
    }).catch(function (er) {
      pvNote.hidden = false;
      pvNote.textContent = word("pv.infoFailed", "Preview info failed: {error}", { error: er && er.message ? er.message : String(er) });
      pvFrame.hidden = true;
    });
  }

  // --- runtime errors from the sandboxed frame (postMessage; origin is "null", so match on source only) ---
  function pvRenderErrs() {
    var box = pvEl("pvErr");
    var list = pvEl("pvErrList");
    box.hidden = pvErrs.length === 0;
    list.textContent = "";
    pvErrs.forEach(function (e) {
      var div = document.createElement("div");
      div.className = "pvErrLine";
      div.textContent = e.message + (e.source ? "  (" + e.source + (e.line != null ? ":" + e.line : "") + ")" : "");
      list.appendChild(div);
    });
  }
  window.addEventListener("message", function (ev) {
    var f = pvEl("pvFrame");
    if (!(f && ev.source === f.contentWindow && ev.data && ev.data.type === "vitreum-preview-err")) return;
    pvErrs.push({ message: String(ev.data.message || word("pv.noMessage", "(no message)")), source: ev.data.source || "", line: ev.data.line != null ? ev.data.line : null });
    while (pvErrs.length > 8) pvErrs.shift();
    pvRenderErrs();
  });
  pvEl("pvErrClear").onclick = function () { pvErrs = []; pvRenderErrs(); };
  pvEl("pvErrSend").onclick = function () {
    var ta = pvEl("task");
    if (!ta || pvErrs.length === 0) return;
    var lines = pvErrs.map(function (e) {
      return word("pv.errPrefix", "Preview error:") + " " + e.message + (e.source ? " (" + e.source + (e.line != null ? ":" + e.line : "") + ")" : "");
    }).join("\n");
    ta.value = (ta.value ? ta.value + "\n" : "") + lines;
    ta.focus();
  };

  // --- keep the drawer's info fresh when the user switches projects (projSwitch lives in SCRIPT_PROJECTS) ---
  function pvRefresh() { if (!pvDrawer.hidden) pvInfo(false); }
  window.pvRefresh = pvRefresh;
  try {
    if (typeof projSwitch === "function") {
      var pvOrig = projSwitch;
      projSwitch = function () { var r = pvOrig.apply(this, arguments); pvRefresh(); return r; };
    }
  } catch (e) { /* a const binding we cannot wrap: the Refresh path still works via Reload */ }

  // highlight the button on page load when the project has an index.html
  pvInfo(false);
})();
`;
export { SCRIPT_PREVIEW };