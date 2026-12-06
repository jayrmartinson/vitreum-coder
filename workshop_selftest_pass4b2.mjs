// workshop_selftest_pass4b2.mjs — 16. the self-test, part 15 (Pass 4B.2, Nov 20, 2026): the wizard's words matching what
// is on screen. Test connection in the wizard speaks for the wizard (never "Save & Launch"); a model card only shows a
// tick when the model is really there ("Not downloaded yet" until then) and the line above the models says "Preview: …"
// until then and "Ready ✓ …" after; step 3's locked-Next hints name the buttons on screen; the Windows picker is DPI-aware.
import { readFileSync } from "node:fs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { catalogFor } from "./workshop_catalog.mjs";
import { PS, PS_HEAD } from "./workshop_wizard_browse.mjs";

async function pass4b2Tests(check) {
  const en = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));
  // ---- 1. Test connection, in the wizard's own words ----
  const handler = SCRIPT_WIZARD.slice(SCRIPT_WIZARD.indexOf('$("wTest").onclick'), SCRIPT_WIZARD.indexOf("function wizPatch"));
  check("wizard Test connection (llama.cpp): before the engine is installed 'llama.cpp isn't installed yet — click Download & Install above first.' (amber); once installed 'llama.cpp is installed and ready — it will start automatically when you click Finish on Step 4.'; never 'Save & Launch'",
    en["wiz.testNoEngine"] === "llama.cpp isn't installed yet — click Download & Install above first." && en["wiz.testReady"] === "llama.cpp is installed and ready — it will start automatically when you click Finish on Step 4."
    && /out\.className = "probeout " \+ \(j\.running \|\| wiz\.engineOk \? "ok" : "err"\);/.test(handler) && /j\.running \? t\("probe\.llamaRunning"\) : wiz\.engineOk \? t\("wiz\.testReady"\) : t\("wiz\.testNoEngine"\)/.test(handler)
    && !/probe\.llamaNotYet|Save & Launch/.test(handler) && !/Save & Launch/.test(en["wiz.testNoEngine"] + en["wiz.testReady"]), "");

  // ---- 2. a tick only when the model is really there ----
  const els = {}, $ = (id) => (els[id] = els[id] || { value: "", textContent: "", hidden: false, innerHTML: "", style: {}, classList: { toggle() {} }, addEventListener() {}, querySelector: () => null });
  const lines = [];
  let r = "card builder not found";
  try {
    const wiz = { type: "llamacpp", pick: null, busyId: "", modelOk: false, cat: catalogFor({ gpus: [{ idx: 0, totalMB: 24576, freeMB: 24576 }, { idx: 1, totalMB: 24576, freeMB: 24576 }], ramGB: 64 }) };
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const make = new Function("$", "t", "esc", "wiz", "msg", "api", "postJson", "wizGate", "wizCheckModel", "wizGuideJob", "wizGuide", "wizKey",
      SCRIPT_WIZARD_MODELS.replace(/^\/\/.*$/m, "") + "\nreturn { wizCard, wizSelLine, setHas: (x) => { wizHas = x; } };");
    const k = (x) => String(x || "").toLowerCase().replace(/:latest$/, "");
    const W = make($, (key) => key, esc, wiz, (id, text, kind) => { if (id === "wAuto") lines.push([text, kind]); }, async () => ({}), async () => ({}), () => {}, () => {}, () => {}, () => {}, k);
    const m = wiz.cat.models.find((x) => x.badge === "recommended");
    const pill = () => { const h = W.wizCard(m); return (h.match(/<span class='msel[^']*'>([^<]*)<\/span>/) || [])[0] || ""; };
    wiz.pick = m; wiz.modelOk = false; W.wizSelLine();
    const notYet = { pill: pill(), line: lines.at(-1) };
    wiz.modelOk = true; W.wizSelLine();
    const there = { pill: pill(), line: lines.at(-1) };
    wiz.type = "ollama"; W.setHas([]); W.wizSelLine();
    const olNo = { pill: pill(), line: lines.at(-1) };
    W.setHas([m.ollama + ":latest"]); W.wizSelLine();
    const olYes = { pill: pill(), line: lines.at(-1) };
    wiz.type = "llamacpp"; wiz.modelOk = true; const noDl = !/data-a='dl'/.test(W.wizCard(m)); wiz.modelOk = false; const dl = /<button type='button' class='sbtn primary' data-a='dl' data-id='[^']+'>/.test(W.wizCard(m));
    r = { notYet, there, olNo, olYes, noDl, dl };
    r.ok = notYet.pill === "<span class='msel pending'>cat.notDownloaded</span>" && notYet.line[0] === "cat.previewLine" && notYet.line[1] === "info"
      && there.pill === "<span class='msel'>cat.downloaded</span>" && there.line[0] === "cat.readyLine" && there.line[1] === "ok big"
      && olNo.pill === "<span class='msel pending'>cat.notPulled</span>" && olNo.line[0] === "cat.previewPull" && olNo.line[1] === "info"
      && olYes.pill === "<span class='msel'>cat.ready</span>" && olYes.line[0] === "cat.readyLine" && olYes.line[1] === "ok big" && noDl && dl;
  } catch (e) { r = e.message; }
  check("step 3: a chosen model that isn't downloaded shows a quiet 'Not downloaded yet' (no tick, no 'Selected ✓') and the line above reads 'Preview: …' as plain info; once the file is there: 'Downloaded ✓' (and no Download button) and a green 'Ready ✓ … — click Next to continue.' (Ollama: 'Not pulled yet' / 'Ready ✓')",
    r.ok === true && en["cat.notDownloaded"] === "Not downloaded yet" && en["cat.downloaded"] === "Downloaded ✓" && en["cat.ready"] === "Ready ✓"
    && en["cat.previewLine"] === "Preview: {name} ({what}) — click Download below to install it, or click 'Browse for a .gguf model…' above." && en["cat.readyLine"] === "Ready ✓ {name} ({what}) — click Next to continue."
    && !/t\("cat\.selected"\)/.test(SCRIPT_WIZARD_MODELS), JSON.stringify(r));
  check("step 3's locked-Next hint names the buttons on screen: llama.cpp 'Download a model below, or click 'Browse for a .gguf model…' above'; Ollama 'Pull a model below, or pick an installed one'; LM Studio / Custom API 'Choose or enter a model name to continue'",
    en["wiz.hint3"] === "Download a model below, or click 'Browse for a .gguf model…' above" && en["wiz.hint3ollama"] === "Pull a model below, or pick an installed one" && en["wiz.hint3name"] === "Choose or enter a model name to continue", "");

  // ---- 3. the Windows picker, sharp on high-DPI screens ----
  const dpi = PS_HEAD.indexOf("SetProcessDpiAwarenessContext([IntPtr](-4))"), vis = PS_HEAD.indexOf("[System.Windows.Forms.Application]::EnableVisualStyles();"), win = PS_HEAD.indexOf("$o=New-Object");
  check("Windows picker: Per-Monitor v2 DPI awareness (SetProcessDpiAwarenessContext(-4), falling back to SetProcessDPIAware) and visual styles, both before any window is made; still one fixed text with nothing from the page in it",
    dpi > 0 && vis > dpi && win > vis && /public static extern bool SetProcessDpiAwarenessContext\(IntPtr v\);/.test(PS_HEAD) && /catch\{try\{\[void\]\[Vitreum\.Win\]::SetProcessDPIAware\(\)\}catch\{\}\}/.test(PS_HEAD)
    && Object.isFrozen(PS) && Object.values(PS).every((p) => p.startsWith(PS_HEAD)) && !/\$\{|VITREUM_BROWSE_DIR[^;]*\+/.test(PS_HEAD), "");
}

export { pass4b2Tests };
