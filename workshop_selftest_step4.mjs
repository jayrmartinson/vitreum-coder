// workshop_selftest_step4.mjs — self-test part 20: wizard steps 1-4, Browse… buttons, recall, summary & restart copy.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, PROGRAM, W } from "./workshop_consts.mjs";
import { recallAvailable, recallMissing } from "./workshop_helpers.mjs";
import { PAGE_DIALOGS } from "./workshop_page_dialogs.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { SCRIPT_WIZARD_STEPS } from "./workshop_page_script_wizard_steps.mjs";
import { SCRIPT_WIZARD_GUIDE } from "./workshop_page_script_wizard_guide.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";
import { SCRIPT_ADVANCED } from "./workshop_page_script_advanced.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { KINDS, browse } from "./workshop_wizard_browse.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cut = (src, start, end) => { const i = src.indexOf(start); if (i < 0) return ""; const j = src.indexOf(end, i); return j < 0 ? "" : src.slice(i, j + end.length); };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const unesc = (s) => String(s).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// a pretend page: elements made on first use, with listeners that dispatchEvent really calls
function page() {
  const el = {};
  const $ = (id) => (el[id] ||= { id, value: "", checked: false, textContent: "", className: "", innerHTML: "", hidden: false, disabled: false, listeners: {},
    addEventListener(ev, f) { (this.listeners[ev] ||= []).push(f); }, dispatchEvent(e) { (this.listeners[e.type] || []).forEach((f) => f(e)); return true; },
    fire(ev) { this.dispatchEvent({ type: ev }); } });
  return $;
}
const translator = (en) => (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] !== undefined ? String(v[n]) : m));
const msgOn = ($) => (id, text, kind) => { $(id).textContent = text || ""; $(id).className = kind || ""; };
const rowsOf = (html) => [...String(html).matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map((m) => [unesc(m[1]), unesc(m[2])]);

// step 4's own code: the recall lines of openWizard, wizPatch, wizSummary and the two live-summary listeners
const OPEN_RECALL = cut(SCRIPT_WIZARD, "  const hasRecall = I18N.vars.recall === true;", '$("wHarness").value = d.harness.type;');
const WIZ_CODE = OPEN_RECALL ? "function openRecall(d) {\n" + OPEN_RECALL + "\n}\n" + cut(SCRIPT_WIZARD, "function wizPatch() {", "\n}\n") + cut(SCRIPT_WIZARD, "function wizSummary() {", "\n}\n")
  + cut(SCRIPT_WIZARD, '["wRoot", "wArchive"].forEach(', "\n") + cut(SCRIPT_WIZARD, '$("wRecall").addEventListener("change"', "\n") : "";

const DEFAULT_LLAMA = "http://127.0.0.1:8080";
function wizard(en, { recall, enabled = true, type = "llamacpp", step = 4, harness = "builtin" } = {}) {
  const $ = page(), t = translator(en);
  const d = { workspaceName: "Bench", language: "en", theme: "lab", root: "A:\\Proj", customPalette: null, folders: { archive: "Archive", allowed: ["Archive"] }, recall: { enabled },
    harness: { type: harness }, backend: { type, baseUrl: DEFAULT_LLAMA, apiKeyFile: "", model: "", ctx: 0, llamaServer: "", preset: "", presets: [] } };
  const wiz = { d, type, pick: null, step };
  const SET = { config: { customPalette: null }, defaultUrls: { llamacpp: DEFAULT_LLAMA }, themes: [{ id: "lab", nameKey: "theme.lab" }] };
  const I18N = { vars: recall === undefined ? {} : { recall } };
  const BACKEND_KEYS = { llamacpp: "be.llamacpp", ollama: "be.ollama", lmstudio: "be.lmstudio", "openai-compat": "be.openai" };
  const api = new Function("$", "t", "esc", "wiz", "SET", "I18N", "HW", "BACKEND_KEYS", "clone", "palSame", WIZ_CODE + "\nreturn { openRecall, wizPatch, wizSummary };")(
    $, t, esc, wiz, SET, I18N, { gpus: [] }, BACKEND_KEYS, (o) => JSON.parse(JSON.stringify(o)), (a, b) => JSON.stringify(a) === JSON.stringify(b));
  $("wUrl").value = DEFAULT_LLAMA; $("wHarness").value = harness; $("wWs").value = "Bench"; $("wLang").value = "en"; $("wCtx").value = "0";
  api.openRecall(d);
  return { ...api, $, wiz, d, t, rows: () => rowsOf($("wSummary").innerHTML), row: (k) => (rowsOf($("wSummary").innerHTML).find((r) => r[0] === en[k]) || [])[1] };
}

// the wizard's Browse… handler, with a picker that answers what each case asks
const BROWSE_CODE = cut(SCRIPT_WIZARD_STEPS, "function wizDirOf(v)", "\n") + cut(SCRIPT_WIZARD_STEPS, '$("wizard").addEventListener("click", async (e) => {', "\n});");
function browser(en, step, answer, forId = "wRoot") {
  const $ = page(), t = translator(en), msg = msgOn($), wiz = { step }, picked = [];
  const btn = { dataset: { browse: ({ wGguf: "gguf", wKey: "file", wServer: "file" })[forId] || "folder", for: forId }, textContent: "Browse…", disabled: false }, asked = [];
  new Function("$", "t", "msg", "wiz", "postJson", "wizPickGguf", "Event", BROWSE_CODE)(
    $, t, msg, wiz, async (url, body) => { asked.push([url, body]); if (answer instanceof Error) throw answer; return answer; }, (p) => picked.push(p), class { constructor(type) { this.type = type; } });
  let inputs = 0; $(forId).addEventListener("input", () => inputs++);
  const click = () => $("wizard").listeners.click[0]({ target: { closest: () => btn } });
  return { $, btn, click, picked, asked, wiz, inputs: () => inputs };
}

async function step4Tests(check) {
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  const server = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8"), store = readFileSync(path.join(HERE, "workshop_config_store.mjs"), "utf8");

  // ---- 1. recall shows only where an index is installed ----
  const libHere = existsSync(W.join(PROGRAM, "librarian.mjs")) && existsSync(W.join(PROGRAM, "rooms.json"));
  check("step 4: recallAvailable() is true exactly when the memory librarian and rooms.json are both there, and recallMissing() agrees with it while recall is switched on",
    typeof recallAvailable() === "boolean" && recallAvailable() === libHere && (!CONFIG.recall.enabled || (recallMissing() === null) === recallAvailable()), JSON.stringify({ libHere, avail: recallAvailable(), why: recallMissing() }));
  check("step 4: the page learns it from the server (I18N.vars.recall: recallAvailable()), next to the Desk flag; the wizard reads it as a strict true",
    /import \{ LIB, lib, recallAvailable \} from "\.\/workshop_helpers\.mjs";/.test(server) && /desk: FENCE\.companions\.size > 0, recall: recallAvailable\(\), sessions:/.test(server)
    && /const hasRecall = I18N\.vars\.recall === true;/.test(SCRIPT_WIZARD), "");
  check("step 4: the recall checkbox sits in its own row (#wRecallRow) so the whole row can be hidden",
    /<div class="frow" id="wRecallRow"><label for="wRecall" data-i18n="wiz\.recall">Indexed notes recall<\/label><input id="wRecall" type="checkbox">/.test(PAGE_DIALOGS), "");
  let r = "step 4 code not found";
  try {
    if (!WIZ_CODE) throw new Error(r);
    const none = wizard(en, { recall: false, enabled: true }); none.wizSummary();
    const old = wizard(en, { recall: undefined, enabled: true });
    const has = wizard(en, { recall: true, enabled: true }); has.wizSummary();
    const hasOff = wizard(en, { recall: true, enabled: false });
    has.$("wRecall").checked = false;
    r = { noneHidden: none.$("wRecallRow").hidden, noneChecked: none.$("wRecall").checked, nonePatch: none.wizPatch().recall.enabled, noneRow: none.row("wiz.recall") ?? null,
      oldHidden: old.$("wRecallRow").hidden, hasHidden: has.$("wRecallRow").hidden, hasRow: has.row("wiz.recall"), hasPatch: has.wizPatch().recall.enabled, hasOffChecked: hasOff.$("wRecall").checked };
    r.ok = r.noneHidden === true && r.noneChecked === false && r.nonePatch === true && r.noneRow === null && r.oldHidden === true
      && r.hasHidden === false && r.hasRow === en["wiz.on"] && r.hasPatch === false && r.hasOffChecked === false;
  } catch (e) { r = e.message; }
  check("step 4 (fresh install, no index): #wRecallRow is hidden and unticked, Finish keeps the saved recall setting as it was, and the summary has no recall row; with an index the row shows, is ticked as saved, and Finish sends what is ticked",
    r.ok === true, JSON.stringify(r));

  // ---- 2. the summary follows what is typed ----
  r = "step 4 code not found";
  try {
    if (!WIZ_CODE) throw new Error(r);
    const w = wizard(en, { recall: true, enabled: true }); w.wizSummary();
    const before = { root: w.row("wiz.root"), archive: w.row("wiz.archive"), recall: w.row("wiz.recall") };
    w.$("wRoot").value = "D:\\Elsewhere"; w.$("wRoot").fire("input");
    w.$("wArchive").value = "Backups"; w.$("wArchive").fire("input");
    w.$("wRecall").checked = false; w.$("wRecall").fire("change");
    const after = { root: w.row("wiz.root"), archive: w.row("wiz.archive"), recall: w.row("wiz.recall") };
    const s3 = wizard(en, { recall: true, step: 3 }); s3.wizSummary(); const was = s3.$("wSummary").innerHTML;
    s3.$("wRoot").value = "D:\\Other"; s3.$("wRoot").fire("input"); s3.$("wRecall").checked = false; s3.$("wRecall").fire("change");
    r = { before, after, step3Untouched: s3.$("wSummary").innerHTML === was };
    r.ok = before.root === "A:\\Proj" && before.archive === "Archive" && before.recall === en["wiz.on"]
      && after.root === "D:\\Elsewhere" && after.archive === "Backups" && after.recall === en["wiz.off"] && r.step3Untouched;
  } catch (e) { r = e.message; }
  check("step 4: the summary (#wSummary) updates as you type in #wRoot and #wArchive and when #wRecall is ticked or unticked; on other steps typing doesn't redraw it",
    r.ok === true, JSON.stringify(r));
  r = "step 4 code not found";
  try {
    if (!WIZ_CODE) throw new Error(r);
    const ol = wizard(en, { type: "ollama", recall: true }); ol.$("wModel").value = "qwen3:8b"; ol.wizSummary();
    const ll = wizard(en, { recall: true }); ll.wizSummary();
    const llUrl = wizard(en, { recall: true }); llUrl.$("wUrl").value = "http://127.0.0.1:9999"; llUrl.$("wLora").value = "C:\\L\\ink.gguf"; llUrl.wizSummary();
    const hn = wizard(en, { recall: true, harness: "opencode" }); hn.wizSummary();
    r = { olCtx: ol.row("set.ctx"), olUrl: ol.row("set.url") ?? null, llUrl: ll.row("set.url") ?? null, llLora: ll.row("wiz.lora") ?? null, llHarness: ll.row("set.harness") ?? null,
      movedUrl: llUrl.row("set.url"), lora: llUrl.row("wiz.lora"), harness: hn.row("set.harness") };
    r.ok = r.olCtx === "engine default" && r.olUrl === DEFAULT_LLAMA && r.llUrl === null && r.llLora === null && r.llHarness === null
      && r.movedUrl === "http://127.0.0.1:9999" && r.lora === "C:\\L\\ink.gguf" && r.harness === en["hn.opencode"];
  } catch (e) { r = e.message; }
  check("step 4 summary: a context of 0 reads 'engine default' (wiz.ctxDefault, not the thinking-budget word); llama.cpp's own default address, an empty LoRA and the Built-In harness are left out, and shown once they are set",
    r.ok === true && en["wiz.ctxDefault"] === "engine default" && !/adv\.thinkDefault/.test(cut(SCRIPT_WIZARD, "function wizSummary() {", "\n}\n")), JSON.stringify(r));

  // ---- 3. Browse… errors are said where you are ----
  r = "browse code not found";
  try {
    if (!/const errOut = \(wiz\.step === 1 \|\| wiz\.step === 4\) \? "wMsg" : wiz\.step === 2 \? "wProbeOut" : "wAuto", errCls = errOut === "wProbeOut" \? "probeout err" : "err";/.test(BROWSE_CODE)) throw new Error(r);
    const e4 = browser(en, 4, { error: "no picker here" }); await e4.click();
    const e3 = browser(en, 3, { error: "no picker here" }, "wGguf"); await e3.click();
    const e2 = browser(en, 2, new Error("fetch failed")); await e2.click();
    const x4 = browser(en, 4, new Error("fetch failed")); await x4.click();
    const ok4 = browser(en, 4, { path: "D:\\Picked" }); ok4.$("wMsg").textContent = "no picker here"; ok4.$("wMsg").className = "err"; await ok4.click();
    const ok2 = browser(en, 2, { path: "D:\\Picked" }); ok2.$("wMsg").textContent = "Saving…"; await ok2.click();
    r = { e4: [e4.$("wMsg").textContent, e4.$("wMsg").className, e4.$("wAuto").textContent], e3: [e3.$("wAuto").textContent, e3.$("wAuto").className, e3.$("wMsg").textContent],
      e2: [e2.$("wProbeOut").textContent, e2.$("wProbeOut").className, e2.$("wAuto").textContent, e2.$("wMsg").textContent], x4: [x4.$("wMsg").textContent, x4.$("wMsg").className, x4.$("wAuto").textContent],
      ok4: [ok4.$("wMsg").textContent, ok4.$("wMsg").className, ok4.$("wRoot").value, ok4.inputs()], ok2: [ok2.$("wMsg").textContent, ok2.$("wRoot").value],
      back: [e4.btn.disabled, e4.btn.textContent, x4.btn.disabled, x4.btn.textContent] };
    r.ok = JSON.stringify(r.e4) === JSON.stringify(["no picker here", "err", ""]) && JSON.stringify(r.e3) === JSON.stringify(["no picker here", "err", ""])
      && JSON.stringify(r.e2) === JSON.stringify(["fetch failed", "probeout err", "", ""]) && JSON.stringify(r.x4) === JSON.stringify(["fetch failed", "err", ""])
      && JSON.stringify(r.ok4) === JSON.stringify(["", "", "D:\\Picked", 1]) && JSON.stringify(r.ok2) === JSON.stringify(["Saving…", "D:\\Picked"])
      && JSON.stringify(r.back) === JSON.stringify([false, "Browse…", false, "Browse…"]);
  } catch (e) { r = e.message; }
  check("Browse… on step 4: a picker error or a failed request is said on the footer line (#wMsg), where it can be seen; on step 2 on the connection line (#wProbeOut, Nov 28), on step 3 still on #wAuto; a good pick on step 4 clears an old #wMsg error and fills the box (other steps leave #wMsg alone); the button always comes back",
    r.ok === true, JSON.stringify(r));

  // ---- 4. Settings: what waits for a restart, in words ----
  r = "restartNote not found";
  try {
    const code = cut(SCRIPT_SETTINGS, "const RESTART_KEYS = ", "\n") + cut(SCRIPT_SETTINGS, "function restartNote(list)", "\n");
    if (!/RESTART_KEYS/.test(code) || !/function restartNote/.test(code)) throw new Error(r);
    const S = new Function("t", code + "\nreturn { RESTART_KEYS, restartNote };")(translator(en));
    const server5 = JSON.parse(((store.match(/const RESTART = (\[[^\]]*\]);/) || [])[1] || "[]"));
    const all = S.restartNote(server5), one = S.restartNote(["leadPort"]), odd = S.restartNote(["root", "some.newKey"]);
    r = { server5, keys: Object.keys(S.RESTART_KEYS), all, one, odd, none: S.restartNote([]), nul: S.restartNote(null) };
    r.ok = server5.length === 5 && JSON.stringify([...r.keys].sort()) === JSON.stringify([...server5].sort())
      && Object.values(S.RESTART_KEYS).every((k) => typeof en[k] === "string" && en[k].length > 0)
      && all === " Restart Vitreum to apply changes to: project folder, server port, workspace folders, privacy rules, API key file."
      && one === " Restart Vitreum to apply changes to: server port." && odd === " Restart Vitreum to apply changes to: project folder, some.newKey." && r.none === "" && r.nul === "";
  } catch (e) { r = e.message; }
  check("Settings: every setting the server says needs a restart (workshop_config_store.mjs RESTART) has a word of its own (RESTART_KEYS → restart.*), and the note reads 'Restart Vitreum to apply changes to: project folder, server port, …' (an unknown key still shows as itself; nothing to restart, no note)",
    r.ok === true, JSON.stringify(r));

  // ---- 5. step 4's English ----
  r = "wizStartNowDefault not found";
  try {
    const code = cut(SCRIPT_WIZARD_GUIDE, "function wizStartNowDefault() {", "\n}\n");
    if (!code) throw new Error(r);
    const run = (type, server = "", gguf = "", model = "") => {
      const $ = page(); $("wServer").value = server; $("wGguf").value = gguf; $("wModel").value = model;
      new Function("$", "t", "wiz", code + "\nwizStartNowDefault();")($, (k) => k, { type });
      return [$("wStartNote").textContent, $("wStartNow").disabled, $("wStartNow").checked];
    };
    r = { api: run("openai-compat"), lm: run("lmstudio"), ready: run("llamacpp", "C:\\llama\\llama-server.exe", "D:\\m.gguf"), notReady: run("llamacpp", "C:\\llama\\llama-server.exe", ""), ollama: run("ollama", "", "", "qwen3:8b") };
    r.ok = JSON.stringify(r.api) === JSON.stringify(["wiz.startRemote", true, false]) && JSON.stringify(r.lm) === JSON.stringify(["wiz.startOwnApp", true, false])
      && JSON.stringify(r.ready) === JSON.stringify(["wiz.startReady", false, true]) && JSON.stringify(r.notReady) === JSON.stringify(["wiz.startNotReady", false, false])
      && JSON.stringify(r.ollama) === JSON.stringify(["wiz.startReady", false, true]);
  } catch (e) { r = e.message; }
  check("step 4 'Start AI engine now': a custom API gets its own note (wiz.startRemote: it runs remotely, nothing to start here), LM Studio keeps 'manages its own server', both with the box off and locked; llama.cpp and Ollama tick it once they have what they need",
    r.ok === true && en["wiz.startRemote"] === "Custom APIs run remotely—no local engine needs to be started here." && en["wiz.startOwnApp"] === "LM Studio manages its own server—start or load your model in LM Studio.", JSON.stringify(r));
  const values = Object.entries(en).filter(([, v]) => typeof v === "string");
  check("step 4's English: 'Pick or download a model in step 3 first' (the model is step 3, not 2); 'Start AI engine now'; Finish (not 'Save & Launch') starts it; no word anywhere in the dictionary still says 'Save & Launch'",
    /\bstep 3\b/.test(en["wiz.startNotReady"]) && !/\bstep 2\b/.test(en["wiz.startNotReady"]) && en["wiz.startNow"] === "Start AI engine now"
    && en["probe.llamaNotYet"] === "Nothing is answering yet. That is fine: Finish starts it." && en["wiz.saved"] === "Setup saved." && en["wiz.starting"] === "Starting the AI engine…"
    && values.every(([, v]) => !/Save & Launch/.test(v)), JSON.stringify(values.filter(([, v]) => /Save & Launch/.test(v)).map(([k]) => k)));
  const p1 = cut(PAGE_DIALOGS, '<section class="pane" id="w1">', "</section>");
  const p3 = cut(PAGE_DIALOGS, '<section class="pane" id="w3" hidden>', "</section>");
  const w4 = cut(PAGE_DIALOGS, '<section class="pane" id="w4" hidden>', "</section>");
  const keys = ["wiz.projHead", "wiz.projSub", "wiz.modelHead", "wiz.modelSub", "wiz.rootNote", "wiz.archive", "wiz.archiveNote", "wiz.recall", "wiz.recallNote", "wiz.startNow"];
  const panes = p1 + p3 + w4;
  const shown = Object.fromEntries(keys.map((k) => [k, unesc((panes.match(new RegExp('data-i18n="' + k.replace(".", "\\.") + '">([^<]*)<')) || [])[1] ?? "(missing)")]));
  check("step 1, 3 & 4's page: headings for model (#wModelHead) and review (#wProjHead), notes under project and backup folders on step 1, and each of those words is the dictionary's own (the page shows the same text before and after the words load)",
    /^<section class="pane" id="w3" hidden>\s*<h3 class="wtitle" id="wModelHead" data-i18n="wiz\.modelHead">/.test(p3)
    && /^<section class="pane" id="w4" hidden>\s*<h3 class="wtitle" id="wProjHead" data-i18n="wiz\.projHead">/.test(w4) && keys.every((k) => shown[k] === en[k])
    && /\/\/ step 4: "Start AI engine now"/.test(SCRIPT_WIZARD_GUIDE), JSON.stringify(Object.fromEntries(keys.filter((k) => shown[k] !== en[k]).map((k) => [k, [shown[k], en[k]]]))));
  // ---- Nov 28, 2026: (a) Browse… for the API key file on step 2 ----
  const dlgSrc = PAGE_DIALOGS, paneSrc = (n) => dlgSrc.slice(dlgSrc.indexOf(`<section class="pane" id="w${n}"`), dlgSrc.indexOf("</section>", dlgSrc.indexOf(`<section class="pane" id="w${n}"`)));
  const keyRowSrc = (dlgSrc.match(/<div class="frow" id="wKeyRow">[\s\S]*?<\/div>/) || [""])[0];
  check("step 2 API key file: a Browse… button right beside #wKey, built like the wizard's other Browse… buttons (class sbtn browse, data-i18n wiz.browse, hidden until the PC has a picker), asking for any file (data-browse=\"file\")",
    /<input id="wKey" spellcheck="false" placeholder="C:\\Keys\\api-key\.txt"><button type="button" class="sbtn browse" id="wKeyB" data-browse="file" data-for="wKey" data-i18n="wiz\.browse" hidden>Browse…<\/button><\/div>$/.test(keyRowSrc)
    && /<button type="button" class="sbtn browse" id="wLoraB" data-browse="lora" data-for="wLora" data-i18n="wiz\.browse" hidden>Browse…<\/button>/.test(dlgSrc) && paneSrc(2).includes('id="wKeyB"'), keyRowSrc.slice(-200));
  const browseShown = (can) => { const btns = [...dlgSrc.matchAll(/<button[^>]*id="(\w+)"[^>]*data-browse=/g)].map((m) => ({ id: m[1], hidden: true }));
    new Function("document", "wiz", cut(SCRIPT_WIZARD_STEPS, "function wizBrowseShow()", "\n") + "\nwizBrowseShow();")({ querySelectorAll: (q) => (q === "#wizard [data-browse]" ? btns : []) }, { cat: { canBrowse: can } });
    return btns; };
  const noPicker = browseShown(false), withPicker = browseShown(true);
  check("step 2 API key file: its Browse… follows canBrowse with all the others (wizBrowseShow): hidden when the PC has no picker, shown when it has one",
    noPicker.some((b) => b.id === "wKeyB") && noPicker.every((b) => b.hidden === true) && withPicker.every((b) => b.hidden === false) && withPicker.length >= 6, JSON.stringify(noPicker.map((b) => b.id)));
  const kPick = browser(en, 2, { supported: true, path: "D:\\Secrets\\openrouter.key" }, "wKey"); kPick.$("wKey").value = "C:\\Keys\\old.txt"; await kPick.click();
  const kCancel = browser(en, 2, { supported: true, path: "", cancelled: true }, "wKey"); kCancel.$("wKey").value = "C:\\Keys\\typed.txt"; await kCancel.click();
  const kErr = browser(en, 2, { supported: true, path: "", error: "The picker didn't open: test" }, "wKey"); kErr.$("wKey").value = "C:\\Keys\\typed.txt"; await kErr.click();
  const kFail = browser(en, 2, new Error("fetch failed"), "wKey"); kFail.$("wKey").value = "C:\\Keys\\typed.txt"; await kFail.click();
  const kAfter = browser(en, 2, { supported: true, path: "D:\\K\\new.key" }, "wKey"); kAfter.wiz.browseErr = "The picker didn't open: test"; kAfter.$("wProbeOut").textContent = "The picker didn't open: test"; await kAfter.click();
  const kKeep = browser(en, 2, { supported: true, path: "D:\\K\\new.key" }, "wKey"); kKeep.wiz.browseErr = "The picker didn't open: test"; kKeep.$("wProbeOut").textContent = "Connected: 3 models"; await kKeep.click();
  const keyRes = { pick: [kPick.$("wKey").value, kPick.inputs(), kPick.asked[0]], cancel: [kCancel.$("wKey").value, kCancel.$("wProbeOut").textContent], err: [kErr.$("wKey").value, kErr.$("wProbeOut").textContent, kErr.$("wProbeOut").className],
    fail: [kFail.$("wKey").value, kFail.$("wProbeOut").textContent], after: kAfter.$("wProbeOut").textContent, keep: kKeep.$("wProbeOut").textContent, back: [kErr.btn.disabled, kErr.btn.textContent, kFail.btn.disabled] };
  check("step 2 API key file: Browse… asks the wizard's picker for kind \"file\" (starting in the folder of the typed path) and fills #wKey; Cancel, a picker error or a failed request leave the typed text alone, errors said on the connection line (#wProbeOut); a good pick clears only its own old error",
    keyRes.pick[0] === "D:\\Secrets\\openrouter.key" && keyRes.pick[1] === 1 && keyRes.pick[2][0] === "/api/wizard/browse" && keyRes.pick[2][1].kind === "file" && keyRes.pick[2][1].initialDir === "C:\\Keys"
    && JSON.stringify(keyRes.cancel) === JSON.stringify(["C:\\Keys\\typed.txt", ""]) && JSON.stringify(keyRes.err) === JSON.stringify(["C:\\Keys\\typed.txt", "The picker didn't open: test", "probeout err"])
    && JSON.stringify(keyRes.fail) === JSON.stringify(["C:\\Keys\\typed.txt", "fetch failed"]) && keyRes.after === "" && keyRes.keep === "Connected: 3 models" && JSON.stringify(keyRes.back) === JSON.stringify([false, "Browse…", false]), JSON.stringify(keyRes));
  let kindRefused = ""; try { await browse("bogus", ""); } catch (e) { kindRefused = e.message; }
  check("step 2 API key file: the server's browse route takes kind \"file\" (POST /api/wizard/browse passes the kind to browse(), which allows folder, gguf, lora and file and refuses anything else)",
    KINDS.includes("file") && /kind must be/.test(kindRefused) && /\} else if \(p === "\/api\/wizard\/browse" && req\.method === "POST"\) \{\s*const b = await body\(req\);\s*json\(200, await browse\(b\.kind, b\.initialDir\)\);/.test(readFileSync(path.join(HERE, "workshop_wizard_api.mjs"), "utf8")), kindRefused);

  // ---- Nov 28, 2026: (b) the context window lives on step 3 ----
  const connSrc = dlgSrc.slice(dlgSrc.indexOf('id="wConn"'), dlgSrc.indexOf("</details>", dlgSrc.indexOf('id="wConn"')));
  check("context window: #wCtx is on step 3 (after the model list, before the model-file fold) with a note under it (#wCtxNote), and no longer on step 2 or in its connection settings",
    (dlgSrc.match(/id="wCtx"/g) || []).length === 1 && paneSrc(3).includes('id="wCtx"') && !paneSrc(2).includes('id="wCtx"') && !connSrc.includes('id="wCtx"')
    && /<div class="frow" id="wCtxRow"><label for="wCtx" data-i18n="set\.ctx">Context window \(tokens\)<\/label><input id="wCtx" type="number" min="0" step="1024" aria-describedby="wCtxNote"><span class="fnote" id="wCtxNote" role="status"><\/span><\/div>/.test(dlgSrc)
    && paneSrc(3).indexOf('id="wCatWrap"') < paneSrc(3).indexOf('id="wCtxRow"') && paneSrc(3).indexOf('id="wCtxRow"') < paneSrc(3).indexOf('id="wOwn"'), "");
  const CTX_SRC = cut(SCRIPT_WIZARD_STEPS, "function wizCtxStart(type) {", "\n}\n") + cut(SCRIPT_WIZARD_STEPS, "function wizCtxNote() {", "\n}\n") + cut(SCRIPT_WIZARD_MODELS, "function wizUse(m) {", "\n}\n");
  const ctxHarness = (type, backend) => {
    const $ = page(), t = translator(en), wiz = { type, pick: null, d: { backend } }, c = { $, wiz };
    c.api = new Function("$", "t", "wiz", "msg", "wizJoin", "wizSelLine", "wizRenderCatalog", "wizCheckModel", "wizGate", CTX_SRC + "\nreturn { wizCtxStart, wizCtxNote, wizUse };")(
      $, t, wiz, msgOn($), (d, f) => d + "\\" + f, () => {}, () => {}, () => {}, () => c.api.wizCtxNote());
    return c;
  };
  const MODEL = { label: "Qwen3.8 27B · 8-bit", hf: { file: "q.gguf" }, ollama: "qwen3.8:27b", lmstudio: "qwen3.8-27b", rec: { ctx: 131072 } };
  const savedLlama = { type: "llamacpp", ctx: 0, preset: "big", presets: [{ key: "big", ctx: 65536 }] }, savedApi = { type: "openai-compat", ctx: 8192, preset: "", presets: [] };
  const hL = ctxHarness("llamacpp", savedLlama); hL.$("wCtx").value = String(hL.api.wizCtxStart("llamacpp")); hL.api.wizCtxNote(); const ctxBefore = [hL.$("wCtx").value, hL.$("wCtxNote").textContent];
  hL.api.wizUse(MODEL); const ctxPicked = [hL.$("wCtx").value, hL.$("wCtxNote").textContent];
  hL.$("wCtx").value = "16384"; hL.api.wizCtxNote(); const ctxEdited = hL.$("wCtxNote").textContent;
  const hO = ctxHarness("ollama", savedLlama); hO.api.wizUse(MODEL); const ctxOllama = [hO.$("wCtx").value, hO.$("wCtxNote").textContent];
  const hA = ctxHarness("openai-compat", savedApi); hA.$("wCtx").value = String(hA.api.wizCtxStart("openai-compat")); hA.api.wizCtxNote();
  const ctxStarts = { freshLlama: ctxHarness("llamacpp", { type: "llamacpp", ctx: 0, preset: "", presets: [] }).api.wizCtxStart("llamacpp"), savedLlama: hL.api.wizCtxStart("llamacpp"),
    llamaToApi: hL.api.wizCtxStart("openai-compat"), llamaToOllama: hL.api.wizCtxStart("ollama"), apiKept: hA.api.wizCtxStart("openai-compat"), apiToLlama: hA.api.wizCtxStart("llamacpp") };
  check("context window: picking a model fills in its recommended setting for this PC (m.rec.ctx, llama.cpp and Ollama alike) and the note says so by name; it stays editable, and once edited the note says it can be changed",
    String(ctxPicked[0]) === "131072" && ctxPicked[1] === "Filled in with the recommended setting for Qwen3.8 27B · 8-bit on this PC. You can change it." && ctxEdited === en["wiz.ctxOwn"] && ctxBefore[1] === en["wiz.ctxOwn"]
    && String(ctxOllama[0]) === "131072" && /Qwen3\.8 27B/.test(ctxOllama[1]), JSON.stringify({ ctxBefore, ctxPicked, ctxEdited, ctxOllama }));
  check("context window: before a model is picked it starts at the engine's own saved setting, else 32768 for llama.cpp and 0 (engine default) for the others, never a model's 131072 left over from another engine; a Custom API gets its own note",
    ctxStarts.freshLlama === 32768 && ctxStarts.savedLlama === 65536 && ctxStarts.llamaToApi === 0 && ctxStarts.llamaToOllama === 0 && ctxStarts.apiKept === 8192 && ctxStarts.apiToLlama === 32768
    && hA.$("wCtx").value === "8192" && hA.$("wCtxNote").textContent === en["wiz.ctxApi"]
    && /\$\("wCtx"\)\.value = wizCtxStart\(be\.type\);/.test(SCRIPT_WIZARD) && /wiz\.pick = null; wiz\.engineOk = false;[\s\S]{0,400}\$\("wCtx"\)\.value = wizCtxStart\(wiz\.type\);/.test(cut(SCRIPT_WIZARD, '$("wBackends").onclick', "\n};"))
    && /wiz\.pick = m \|\| null; \$\("wCtx"\)\.value = m \? m\.rec\.ctx : 32768;/.test(SCRIPT_WIZARD_STEPS), JSON.stringify(ctxStarts));
  check("context window: the note follows every change (wizGate and the box's own input), Finish still reads #wCtx, and its three notes are in the dictionary",
    /function wizGate\(\) \{\s*const n = wiz\.step, ok = wizStepReady\(n\); wizCtxNote\(\);/.test(SCRIPT_WIZARD_STEPS) && /\$\("wCtx"\)\.addEventListener\("input", wizCtxNote\);/.test(SCRIPT_WIZARD_STEPS)
    && /const ctx = Math\.max\(0, parseInt\(\$\("wCtx"\)\.value, 10\) \|\| 0\);/.test(SCRIPT_WIZARD) && ["wiz.ctxRec", "wiz.ctxOwn", "wiz.ctxApi"].every((k) => typeof en[k] === "string" && en[k].length > 10) && /\{name\}/.test(en["wiz.ctxRec"]), "");
  // ---- Nov 30: the last five Browse… ----
  const FIVE = [["wServerB", "file", "wServer"], ["sKeyB", "file", "sKey"], ["aModelB", "gguf", "aModel"], ["aServerB", "file", "aServer"], ["aScanDirB", "folder", "aScanDir"]];
  const placed = FIVE.filter(([id, k, f]) => new RegExp(`<input id="${f}"[^>]*><button type="button" class="sbtn browse" id="${id}" data-browse="${k}" data-for="${f}" data-i18n="wiz\\.browse" hidden>Browse…</button>`).test(dlgSrc));
  check("five more Browse…: #wServerB (before Find it), #sKeyB, #aModelB, #aServerB (.fpick), #aScanDirB (before Scan), each after its box, right kind, hidden",
    placed.length === 5 && /id="wServerB"[^>]*>Browse…<\/button><button type="button" class="sbtn" id="wFind"/.test(dlgSrc) && /id="aScanDirB"[^>]*>Browse…<\/button><button type="button" class="sbtn" id="aScan"/.test(dlgSrc)
    && (dlgSrc.match(/<span class="fpick"><input id="a(Model|Server)" spellcheck="false"><button[^>]*id="a(Model|Server)B"[^>]*>Browse…<\/button><\/span>/g) || []).length === 2 && browseShown(false).some((b) => b.id === "wServerB"), placed.map((x) => x[0]).join());
  const w1 = browser(en, 2, { supported: true, path: "D:\\L\\llama-server.exe" }, "wServer"); w1.$("wServer").value = "C:\\T\\x.exe"; await w1.click();
  const w2 = browser(en, 2, { supported: true, path: "", error: "nope" }, "wServer"); w2.$("wServer").value = "C:\\T\\x.exe"; await w2.click();
  check("#wServerB: kind file from the typed folder, fills #wServer; an error keeps the text, on #wProbeOut",
    w1.$("wServer").value === "D:\\L\\llama-server.exe" && w1.asked[0][1].kind === "file" && w1.asked[0][1].initialDir === "C:\\T" && w2.$("wServer").value === "C:\\T\\x.exe" && w2.$("wProbeOut").textContent === "nope", "");
  const SB = cut(SCRIPT_ADVANCED, "const SET_BROWSE_OUT", "\n});\n") + cut(SCRIPT_WIZARD_STEPS, "function wizDirOf(v)", "\n");
  const sPage = (answer, can = true, off = []) => {
    const $ = page(), asked = [], fired = []; const btns = FIVE.slice(1).map(([id, k, f]) => Object.assign($(id), { dataset: { browse: k, for: f }, textContent: "Browse…", hidden: true }));
    off.forEach((f) => { $(f).disabled = true; }); FIVE.slice(1).forEach(([, , f]) => $(f).addEventListener("input", () => fired.push(f)));
    const show = new Function("$", "t", "msg", "postJson", "SET", "document", "Event", SB + "\nreturn setBrowseShow;")($, translator(en), msgOn($), async (u, b) => { asked.push(b); if (answer instanceof Error) throw answer; return answer; },
      { canBrowse: can }, { querySelectorAll: (q) => (q === "#settings [data-browse]" ? btns : []) }, class { constructor(type) { this.type = type; } });
    show(); const click = (id) => $("settings").listeners.click[0]({ target: { closest: () => $(id) } });
    return { $, asked, fired, click };
  };
  const pk = sPage({ supported: true, path: "X:\\picked\\f.gguf" }); for (const [id, , f] of FIVE.slice(1)) { pk.$(f).value = "C:\\old\\a.txt"; await pk.click(id); }
  const er = sPage({ supported: true, path: "", error: "nope" }), ca = sPage({ supported: true, cancelled: true, path: "" }), fl = sPage(new Error("fetch failed"));
  const L = []; for (const x of [er, ca, fl]) for (const [id, , f] of FIVE.slice(1)) { x.$(f).value = "C:\\T\\" + f; x.$("sProbeOut").textContent = x.$("aScanOut").textContent = ""; await x.click(id); L.push(x.$("sProbeOut").textContent ? "s" : x.$("aScanOut").textContent ? "a" : "-"); }
  const dis = sPage({ supported: true, path: "X:\\y" }, true, ["aModel"]); await dis.click("aModelB"); const hid = sPage({}, false);
  check("Settings Browse…: own kind, from its value's folder; a pick fills the box, fires input; Cancel/error keep the text, button back, errors on #sProbeOut/#aScanOut",
    FIVE.slice(1).every(([id, k, f], i) => pk.$(f).value === "X:\\picked\\f.gguf" && pk.asked[i].kind === k && pk.asked[i].initialDir === "C:\\old") && pk.fired.join() === "sKey,aModel,aServer,aScanDir"
    && [er, ca, fl].every((x) => FIVE.slice(1).every(([id, , f]) => x.$(f).value === "C:\\T\\" + f && x.$(id).disabled === false && x.$(id).textContent === "Browse…") && x.fired.length === 0)
    && L.join("") === "saaa----saaa" && er.$("aScanOut").className === "probeout err" && fl.$("aScanOut").textContent === "fetch failed", JSON.stringify(pk.asked[0]));
  check("Settings Browse…: hidden without a picker (as #aLoraB); disabled with its box (#aModel, no preset), then inert",
    FIVE.slice(1).every(([id]) => hid.$(id).hidden === true) && dis.$("aModelB").disabled === true && dis.asked.length === 0 && dis.$("aServerB").disabled === false
    && /ADV_FIELDS\.forEach\(\(id\) => \{ \$\(id\)\.disabled = none; \}\); setBrowseShow\(\);/.test(SCRIPT_ADVANCED), "");
}

export { step4Tests };
