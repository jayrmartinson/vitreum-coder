// workshop_page_script_core.mjs — the page's own script, part 1: helpers, seven-segment digits, markdown, the lamp, the rack and readout, the knife switch
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_CORE = String.raw`<script>
const TOKEN = "__LEAD_TOKEN__";
// the words in the settings' language (Workshop\locales\<code>.json over en.json), put in by the Lead when it sends the page
const I18N = /*__I18N__*/{ "lang": "en", "dict": {}, "vars": {} };
function t(k, v) { const d = I18N.dict || {}; let s = Object.prototype.hasOwnProperty.call(d, k) ? d[k] : k; if (v) s = s.replace(/\{(\w+)\}/g, (m, n) => (v[n] !== undefined && v[n] !== null ? String(v[n]) : m)); return s; }
// the markup's own words: data-i18n (text), data-i18n-title, data-i18n-aria, data-i18n-ph. A word the dictionary lacks keeps the English already there
function applyI18n(root) {
  const d = I18N.dict || {}, has = (k) => !!k && Object.prototype.hasOwnProperty.call(d, k);
  root.querySelectorAll("[data-i18n],[data-i18n-title],[data-i18n-aria],[data-i18n-ph]").forEach((el) => {
    const a = el.dataset;
    if (has(a.i18n)) el.textContent = t(a.i18n, I18N.vars);
    if (has(a.i18nTitle)) el.title = t(a.i18nTitle, I18N.vars);
    if (has(a.i18nAria)) el.setAttribute("aria-label", t(a.i18nAria, I18N.vars));
    if (has(a.i18nPh)) el.placeholder = t(a.i18nPh, I18N.vars);
  });
}
applyI18n(document); document.documentElement.lang = I18N.lang || "en";
const LOCALE_CACHE = {}; LOCALE_CACHE[I18N.lang || "en"] = I18N.dict || {};
async function switchLocale(code) {
  const want = code || "en";
  if (want === I18N.lang) return;
  let dict = LOCALE_CACHE[want], lang = want;
  if (!dict) {
    try {
      const r = await api("/api/locale?lang=" + encodeURIComponent(want));
      if (!r.ok) return;
      const j = await r.json();
      if (!j || !j.dict) return;
      lang = j.lang || want; dict = j.dict; LOCALE_CACHE[lang] = dict;
    } catch { return; }
  }
  I18N.lang = lang; I18N.dict = dict;
  document.documentElement.lang = lang;
  applyI18n(document);
  if (typeof refreshLocaleUi === "function") refreshLocaleUi();
}
const FENCE = "\x60\x60\x60";
const COMMON = ["README.md", "AGENTS.md", "package.json", "src/index.js"];   // quick pins (a click adds one; a file that isn't there is just reported)
const TAGS = [["🧠", "coder"], ["📚", "shelf"], ["📜", "rules"], ["📌", "pin"], ["📄", "read"], ["📂", "list"], ["🔎", "search"], ["📦", "archive"], ["✏️", "edit"], ["📝", "write"], ["✅", "check"], ["❌", "failed"], ["🧪", "test"], ["🚫", "blocked"], ["🔒", "read-only"], ["⚠️", "note"], ["💬", "coder says"], ["🗂️", "window"], ["🔁", "repeat"], ["🔀", "diff"], ["⛔", "stop"], ["■", "stopped"]];
const SVG_COPY = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><rect x='8' y='8' width='12' height='12' rx='2'></rect><path d='M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2'></path></svg>";
const SVG_COG = "<svg class='cog' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><circle cx='12' cy='12' r='3'></circle><path d='M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1'></path></svg>";
const VELLUM = "<svg class='vellum' aria-hidden='true'><rect width='100%' height='100%' fill='url(#pPaper)'></rect></svg>";
const $ = (id) => document.getElementById(id);
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
let mode = "inspect", pins = [], running = null, runningId = null, thread = null, threads = [], sendKey = LS.get("wl.sendKey", "ctrl");
let brainLine = I18N.vars.brainLine || "CODER";                                    // the brain's name and port, e.g. "OLLAMA :11434" (from the settings)
let brainOk = false, brainModel = "", leadBusy = false, rackKey = null, cutAt = 0;
let PROFILES = [], activeProf = "", swapping = false, pendingSwap = null, swapErrUntil = 0, lcdLive = ["", ""], brainLoading = false, warmTarget = "", lcdDown = false;   // Brain Profiles: the rest is workshop_page_script_brain.mjs                                // Brain Profiles: the LCD's list, from /api/status
const codeStore = [];

function api(p, o) { o = o || {}; o.headers = Object.assign({ "X-Lead-Token": TOKEN }, o.headers || {}); return fetch(p, o); }
async function post(p, body) { const r = await api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function when(iso) { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
function kTok(n) { return (Math.round(n / 100) / 10).toFixed(1) + "k"; }
function state(t) { $("state").textContent = t || ""; }
// seven-segment digits: one small drawing per digit. Its data-c says which segments are lit; the rest show faintly behind
const SEG7 = "<polygon class='sa' points='2.4,1.2 3.4,.2 8.6,.2 9.6,1.2 8.6,2.2 3.4,2.2'/><polygon class='sb' points='10.1,1.7 11.1,2.7 11.1,8.5 10.1,9.5 9.1,8.5 9.1,2.7'/><polygon class='sc' points='10.1,10.5 11.1,11.5 11.1,17.3 10.1,18.3 9.1,17.3 9.1,11.5'/><polygon class='sd' points='2.4,18.8 3.4,17.8 8.6,17.8 9.6,18.8 8.6,19.8 3.4,19.8'/><polygon class='se' points='1.9,10.5 2.9,11.5 2.9,17.3 1.9,18.3 .9,17.3 .9,11.5'/><polygon class='sf' points='1.9,1.7 2.9,2.7 2.9,8.5 1.9,9.5 .9,8.5 .9,2.7'/><polygon class='sg' points='2.4,10 3.4,9 8.6,9 9.6,10 8.6,11 3.4,11'/><circle class='sp' cx='13' cy='18.9' r='1.05'/>";
function segs(str) { const s = String(str); let h = ""; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === ".") continue; h += "<svg class='d7" + (s[i + 1] === "." ? " dp" : "") + "' data-c='" + (/[0-9dLEI-]/.test(c) ? c : "") + "' viewBox='0 0 14 20'>" + SEG7 + "</svg>"; } return "<span class='segs'>" + h + "</span>"; }
function setWin(el, html) { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } }
const unit = (t) => "<i class='u'>" + t + "</i>";
function kSeg(n) { const k = n / 1000; return k >= 99.95 ? String(Math.round(k)) : k.toFixed(1); }
const two = (n) => n >= 9.95 ? String(Math.round(n)) : n.toFixed(1);             // a two-digit window: 24, or 6.4
const pct2 = (f) => String(Math.min(99, Math.round(f * 100))).padStart(2, " ");
// one row of the readout: its name, then four windows (how full, the reading, the ceiling, what is left)
const ROW5 = "<span class='rw w1'></span><span class='rw w2'></span><span class='rw w3'></span><span class='rw w4'></span><span class='rw w5'></span><span class='rname'></span>";
function rowSet(row, name, strip, cells, tip, hot) { const w = row.children; row.classList.toggle("hot", !!hot); setWin(w[0], "<b class='lg'>" + esc(name) + "</b>"); cells.forEach((h, i) => setWin(w[i + 1], h)); if (w[5].textContent !== strip) w[5].textContent = strip; for (let i = 0; i < 6; i++) w[i].title = tip; }
// the clean looks' readout: one row per card and one for the context: name, a bar, the reading, %, temperature
// (pct < 0: no bar fill). The same numbers as the painted readout, written as plain text with a visible decimal.
function proSet(row, name, pct, main, p2, p3, tip, hot) {
  const html = "<b class='pl'>" + esc(name) + "</b><span class='pbar'><i style='width:" + (pct < 0 ? 0 : Math.max(2, Math.min(100, pct))) + "%'></i></span><span class='pv'>" + esc(main) + "</span><span class='pp'>" + esc(p2) + "</span><span class='pt'>" + esc(p3) + "</span>";
  if (row._h !== html) { row._h = html; row.innerHTML = html; }
  row.title = tip; row.classList.toggle("hot", !!hot); row.classList.toggle("idle", pct < 0);
}
// the LCD: two lines; the characters shrink to fit the longer one, so a long model name is never cut. lcdSet keeps the live
// reading and lcdPaint (workshop_page_script_brain.mjs) shows it, or a staged swap / a brain warming up over it; lcdPut writes
function lcdSet(a, b) { lcdLive = [a, b]; lcdPaint(); }
function lcdPut(a, b) { $("lcd1").textContent = a; $("model").textContent = b; $("lcd").style.setProperty("--n", Math.max(20, a.length, b.length)); $("lcd").setAttribute("aria-label", a.replace(/\s+/g, " ") + ", " + b + ". " + t("brain.swapHint")); $("lcd").title = a.replace(/\s+/g, " ") + " · " + b; }
function fmtModel(m) {
  if (!m) return "coder";
  let name = String(m).replace(/^.*[\\/]/, "").replace(/\.gguf$/i, "").replace(/-\d{5}-of-\d{5}$/i, "");
  const q = name.match(/[-_.](I?Q\d[\w]*|F16|BF16|F32)$/i);
  let core = q ? name.slice(0, name.length - q[0].length) : name;
  core = core.replace(/[-_](Instruct|UD|GGUF)(?=[-_]|$)/gi, "").replace(/[-_]+$/, "");
  return core + (q ? " · " + q[1] : "");
}

// ---- markdown: headings, lists, tables, quotes, code blocks with a copy bar, tinted diffs ----
function inl(s) {
  const codes = [];
  let t = esc(s).replace(/\x60([^\x60]+)\x60/g, (m, c) => { codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
  t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<b>$1</b>")
    .replace(/(^|[\s(\[])\*([^*\s][^*]*?)\*(?=[\s).,;:!?\]]|$)/g, "$1<i>$2</i>")
    .replace(/(^|[\s(\[])_([^_\s][^_]*?)_(?=[\s).,;:!?\]]|$)/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 <span style='color:var(--muted)'>($2)</span>");
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => "<code>" + codes[+i] + "</code>");
}
function diffHtml(code) {
  return code.split("\n").map((l) => { const c = /^(\+\+\+|---)( |$)/.test(l) ? "hdr" : l[0] === "+" ? "add" : l[0] === "-" ? "del" : /^@@/.test(l) ? "hunk" : ""; return "<span class='dl " + c + "'>" + (esc(l) || " ") + "</span>"; }).join("");
}
function codeBlock(code, lang) {
  const isDiff = lang === "diff" || lang === "patch" || (!lang && /^@@ .* @@/m.test(code) && /^[+-]/m.test(code));
  codeStore.push(code);
  return "<div class='cb'><div class='cbh'><span>" + esc(isDiff ? "diff" : (lang || "text")) + "</span><i class='led" + (isDiff ? " v" : "") + "' aria-hidden='true'></i><button type='button' class='cbcopy' data-i='" + (codeStore.length - 1) + "'>Copy</button></div><pre>" + (isDiff ? diffHtml(code) : esc(code)) + "</pre></div>";
}
const cells = (row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
function md(src) {
  const lines = String(src || "").replace(/\r/g, "").split("\n"); let html = "", i = 0, list = null;
  const close = () => { if (list) { html += "</" + list + ">"; list = null; } };
  while (i < lines.length) {
    const l = lines[i]; let m;
    if (l.trim().indexOf(FENCE) === 0) { close(); const lang = l.trim().slice(3).trim().toLowerCase(), buf = []; i++; while (i < lines.length && lines[i].trim().indexOf(FENCE) !== 0) { buf.push(lines[i]); i++; } i++; html += codeBlock(buf.join("\n"), lang); continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      close(); const head = cells(l); i += 2; let rows = "";
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows += "<tr>" + cells(lines[i]).map((c) => "<td>" + inl(c) + "</td>").join("") + "</tr>"; i++; }
      html += "<table><thead><tr>" + head.map((c) => "<th>" + inl(c) + "</th>").join("") + "</tr></thead><tbody>" + rows + "</tbody></table>"; continue;
    }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(l)) { close(); html += "<hr>"; i++; continue; }
    if ((m = l.match(/^(#{1,5})\s+(.*)$/))) { close(); const n = Math.min(5, m[1].length + 1); html += "<h" + n + ">" + inl(m[2].replace(/\s+#+\s*$/, "")) + "</h" + n + ">"; i++; continue; }
    if ((m = l.match(/^\s*[-*+]\s+(.*)$/))) { if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += "<li>" + inl(m[1]) + "</li>"; i++; continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += "<li>" + inl(m[1]) + "</li>"; i++; continue; }
    if ((m = l.match(/^>\s?(.*)$/))) { close(); const q = [m[1]]; i++; while (i < lines.length && /^>/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, "")); i++; } html += "<blockquote>" + q.map(inl).join("<br>") + "</blockquote>"; continue; }
    if (!l.trim()) { close(); i++; continue; }
    close(); const para = [l]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,5}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|\s*(---+|\*\*\*+)\s*$|\s*\|.*\|\s*$)/.test(lines[i]) && lines[i].trim().indexOf(FENCE) !== 0) { para.push(lines[i]); i++; }
    html += "<p>" + para.map(inl).join("<br>") + "</p>";
  }
  close(); return html;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} t.remove(); return ok;
  }
}
function flash(btn, ok, label) { const s = btn.querySelector("span") || btn, old = s.textContent; s.textContent = ok ? t("ui.copied") : t("ui.copyFailed"); btn.classList.toggle("done", ok); setTimeout(() => { s.textContent = label || old; btn.classList.remove("done"); }, 1800); }
document.addEventListener("click", async (e) => { const b = e.target.closest(".cbcopy"); if (!b) return; flash(b, await copyText(codeStore[+b.dataset.i] || ""), t("ui.copy")); });

// ---- the instrument plate: the lamp and the three-vessel rack ----
// The lamp is the room's light: out when the Coder is not answering, an ember on an empty bench, surging while it
// works, and a steady work light over an open thread.
let bootAt = 0;
function scene() {
  const cut = Date.now() - cutAt < 6000;                                          // the lever was just thrown: the bench goes dark at once
  const booting = !brainOk && !cut && (Date.now() - bootAt < 90000);
  const lamp = cut ? "off" : running || (leadBusy && brainOk) ? "run" : booting ? "boot" : !brainOk ? "off" : thread ? "lit" : "idle";
  document.body.dataset.lamp = lamp;
  document.body.classList.toggle("running", !!running && !cut);
  const b = $("stopBrain");
  if (pendingSwap && !b.disabled) { const nm = profShort(pendingSwap); $("brkText").textContent = t(lamp === "off" ? "brain.swapStart" : "brain.swapArmed", { name: nm }); b.title = t("brain.swapArmedTip", { name: nm }); }
  else if (!b.disabled && !b.classList.contains("armed") && Date.now() > swapErrUntil) { b.classList.remove("thrown"); $("brkText").textContent = lamp === "off" ? t("brain.off") : lamp === "boot" ? t("brain.starting") : t("brain.stop"); b.title = lamp === "off" ? t("brain.tipOff") : lamp === "boot" ? t("brain.tipBoot") : t("brain.tipOn"); }
  $("lamp").title = t("lamp." + lamp, { line: brainLine });
  lcdPaint();
}
function tubesNow() { return [...$("tubes").children].filter((x) => x.offsetParent !== null); }
function setTubes(n, max) {
  const el = tubesNow(), k = max ? Math.min(el.length, Math.max(1, Math.ceil(el.length * n / max))) : 1;
  el.forEach((x, i) => { x.classList.toggle("on", i < k - 1); x.classList.toggle("now", i === k - 1); });
  $("tubes").title = max ? "Round " + n + " of " + max : "";
}
function clearTubes() { [...$("tubes").children].forEach((x) => x.classList.remove("on", "now")); $("tubes").title = ""; }
const VESSEL = "<span class='ves'><i class='liq'><b class='men'></b><span class='bub'><i></i><i></i><i></i></span></i></span><b class='ring'></b>";
function slotName(g) { const p = String(g.slot || g.name || "").toUpperCase().split(" · "); return p.length === 2 ? p[1] : ""; }
let ctxSaid = "idle";
function renderRack(list) {
  const key = list.map((g) => g.idx + ":" + (g.slot || g.name || "")).join("|");
  if (key !== rackKey || !$("gpuVes").children.length) {                         // rebuilt only when the cards change, so levels glide
    rackKey = key;
    $("gpuVes").innerHTML = (list.length ? list : [0, 1]).map(() => "<span class='vslot'>" + VESSEL + "</span>").join("");
    $("gpuRows").innerHTML = (list.length ? list : [0, 1]).map(() => "<div class='rorow'>" + ROW5 + "</div>").join("");
    $("rack").title = list.length ? "" : "nvidia-smi is not answering";
    $("proGpus").innerHTML = (list.length ? list : [0]).map(() => "<div class='prow'></div>").join("");
  }
  const slots = $("gpuVes").children, rows = $("gpuRows").children, said = [];
  if (!list.length) [...rows].forEach((r, i) => rowSet(r, "GPU " + i, "GPU " + i, [segs("--"), segs("----"), segs("--"), segs("--")], "No GPU reading", false));
  const prows = $("proGpus").children;
  if (!list.length && prows[0]) proSet(prows[0], "GPU", -1, t("pro.noGpu"), "", "", t("pro.noGpu"), false);
  list.forEach((g, i) => {
    const total = (g.total || 24576) / 1024, used = (g.used || 0) / 1024, pct = g.total ? Math.max(0, Math.min(1, g.used / g.total)) : 0, text = used.toFixed(1) + " / " + total.toFixed(1) + " GB";
    slots[i].style.setProperty("--lvl", (pct * 100).toFixed(1) + "%"); slots[i].classList.toggle("hot", pct > 0.85); slots[i].classList.toggle("agit", pct > 0.75);
    rowSet(rows[i], "GPU " + g.idx, "GPU " + g.idx + (slotName(g) ? " · " + slotName(g) : ""), [segs(pct2(pct)), segs(kSeg(used * 1000)) + unit("GB"), segs(String(Math.round(total))), segs(two(Math.max(0, total - used)))],
      "GPU " + g.idx + (g.slot || g.name ? " · " + (g.slot || g.name) : "") + ": " + text + " (" + Math.round(pct * 100) + "% full, " + Math.max(0, total - used).toFixed(1) + " GB free)", pct > 0.85);
    if (prows[i]) proSet(prows[i], "GPU " + g.idx, pct * 100, text, g.util == null ? "–" : Math.round(g.util) + "%", g.temp == null ? "" : Math.round(g.temp) + "°C",
      "GPU " + g.idx + (g.slot || g.name ? " · " + (g.slot || g.name) : "") + ": " + text + " (" + Math.round(pct * 100) + "% of memory used" + (g.util == null ? "" : ", " + Math.round(g.util) + "% busy") + (g.temp == null ? "" : ", " + Math.round(g.temp) + " °C") + ")", pct > 0.85);
    said.push("GPU " + g.idx + " " + text);
  });
  $("rack").setAttribute("aria-label", (said.join(", ") || "No GPU reading") + ", context " + ctxSaid);
}
async function poll() {
  try {
    const j = await (await api("/api/status")).json();
    if (j.backend && j.backend.line) brainLine = j.backend.line;
    brainOk = !!j.brain.ok; brainModel = (j.brain && j.brain.model) || ""; if (brainOk) bootAt = 0; leadBusy = !!j.running; brainLoading = !brainOk && !!j.brain.loading; lcdDown = false; scene();
    PROFILES = Array.isArray(j.profiles) ? j.profiles : []; if (!swapping) activeProf = typeof j.activeProfile === "string" ? j.activeProfile : "";
    if (pendingSwap && (pendingSwap.id === activeProf || !PROFILES.some((p) => p.id === pendingSwap.id))) unstageSwap(true);
    lcdSet(brainLine + "  " + (j.brain.ok ? t("lcd.live") : j.brain.loading ? t("lcd.warming") : t("lcd.offline")), j.brain.ok ? fmtModel(j.brain.model).replace(/ · /g, " ") + (j.brain.ctx ? " " + Math.round(j.brain.ctx / 1024) + "k" : "") : (j.brain.loading ? t("lcd.warmingUp") : j.brain.note || t("lcd.noModel")));
    if (j.brain.model) $("lcd").title += " · " + j.brain.model;
    renderRack(j.gpus || []);
    const sb = String(j.sandbox || ""), on = /^on/.test(sb);
    $("sbBadge").textContent = on ? t("header.sandboxOn") : t("header.sandboxOff"); $("sbBadge").classList.toggle("on", on); $("sbBadge").classList.toggle("off", !on); $("sbBadge").title = t("header.sandboxTip", { note: sb });
    memShow(j.memory);                                                           // the memory light under the message box (workshop_page_script_memory.mjs)
  } catch (e) { memShow(null); brainOk = false; leadBusy = false; brainLoading = false; lcdDown = true; scene(); lcdSet("LEAD :" + (I18N.vars.leadPort || "") + "  " + t("lcd.down"), t("lcd.notAnswering")); }
}
setInterval(poll, 5000); poll();
let armT = null;
$("stopBrain").onclick = async () => {
  const b = $("stopBrain");
  if (pendingSwap) return throwSwap();                                          // a Brain Profile swap is staged: this click throws it
  if (document.body.dataset.lamp === "off" && !b.classList.contains("armed")) {
    clearTimeout(armT); b.classList.remove("thrown"); b.disabled = true; cutAt = 0; bootAt = Date.now(); $("brkText").textContent = t("brain.starting"); scene();
    const ap = PROFILES.find((p) => p.id === activeProf), pick = ap && ap.backend === "llamacpp" && ap.preset ? JSON.stringify({ preset: ap.preset }) : undefined;   // the active Brain Profile's preset
    try { const j = await (await api("/api/start-brain", { method: "POST", headers: { "Content-Type": "application/json" }, body: pick })).json(); if (j && j.note) { bootAt = 0; state(t("brain.notManaged")); } else if (j && j.loading) state(t("brain.loadingModel", { model: j.loading })); }
    catch (e) { bootAt = 0; $("brkText").textContent = t("brain.startFailed"); state("start failed: " + e.message); }
    setTimeout(() => { b.disabled = false; poll(); }, 2500);
    setTimeout(poll, 6000);
    return;
  }
  if (!b.classList.contains("armed")) { b.classList.remove("thrown"); b.classList.add("armed"); $("brkText").textContent = t("brain.armed"); clearTimeout(armT); armT = setTimeout(() => { b.classList.remove("armed"); scene(); }, 3000); return; }
  clearTimeout(armT); b.classList.remove("armed"); b.classList.add("thrown"); b.disabled = true; $("brkText").textContent = t("brain.cutting");
  if (document.body.dataset.lamp !== "off") { document.body.classList.add("powercut"); setTimeout(() => document.body.classList.remove("powercut"), 1150); }
  bootAt = 0; cutAt = Date.now(); scene();
  try { const j = await (await api("/api/stop-brain", { method: "POST" })).json(); $("brkText").textContent = j.stopped && j.stopped.length ? t("brain.stopped", { pids: j.stopped.join(", ") }) : (j.unloaded ? t("brain.unloaded") : j.note ? t("brain.notManaged") : t("brain.nothing", { port: (j.backend && j.backend.line) || brainLine })); }
  catch (e) { $("brkText").textContent = t("brain.stopFailed"); state("stop failed: " + e.message); }
  poll();
  setTimeout(async () => { await poll(); b.disabled = false; scene(); }, 3500);
};
$("modeLever").onclick = () => setMode(mode === "build" ? "inspect" : "build");
// Pass 5A: at 860px and narrower the shelf is a drawer over the bench: it starts closed there, and opening or closing it there
// is not remembered (keep = true), so the wide window keeps its own choice (workshop_page_script_deck.mjs closes it again)
const NARROW = matchMedia("(max-width:860px)");
function setSide(open, keep) { document.body.classList.toggle("collapsed", !open); $("sideBtn").setAttribute("aria-expanded", open ? "true" : "false"); $("sideBtn").setAttribute("aria-label", open ? t("header.sideHide") : t("header.sideShow")); if (!keep) LS.set("wl.side", open ? "1" : "0"); }
$("sideBtn").onclick = () => setSide(document.body.classList.contains("collapsed"), NARROW.matches);
setSide(!NARROW.matches && LS.get("wl.side", "1") === "1", true);
// Live Plan Checklist: rebuilt inside the active turn card each time a "plan" event arrives from the run feed
// (emitted by plan_task / complete_step in workshop_subpass.mjs). Escaped text only; setWin skips identical HTML.
function renderPlan(el, ev) {
  if (!el || !ev || !Array.isArray(ev.steps)) return;
  var box = el.querySelector(".planbox");
  if (!box) { box = document.createElement("div"); box.className = "planbox"; el.appendChild(box); }
  var done = ev.done || {}, html = "", doneN = 0;
  for (var i = 0; i < ev.steps.length; i++) {
    var sum = done[i + 1] != null ? String(done[i + 1]) : "";
    var isDone = sum !== "";
    if (isDone) doneN++;
    html += "<div class='planstep" + (isDone ? " done" : "") + "'><span class='pmark'>" + (isDone ? "[\u2713]" : "[ ]") + "</span><span class='ptitle'>" + esc(ev.steps[i]) + "</span>" + (isDone ? "<span class='psum'>" + esc(sum) + "</span>" : "") + "</div>";
  }
  setWin(box, "<div class='plantitle'>" + esc(t("plan.title", { done: doneN, total: ev.steps.length })) + "</div>" + html);
}
// (the shelf, the card beside it and the Library are part 1b: workshop_page_script_shelf.mjs, since Nov 23, 2026)`;

export { SCRIPT_CORE };
