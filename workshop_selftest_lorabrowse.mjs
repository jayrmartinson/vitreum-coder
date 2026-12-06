// workshop_selftest_lorabrowse.mjs — the self-test, part 18 (Nov 23, 2026): Settings → Advanced → LoRA adapters.
// A Browse… button beside the LoRA path (the wizard's own picker, .gguf only), shown only where the computer has a picker,
// and a quiet hint when "Add LoRA" is clicked with an empty box. Runs the page's own code against a pretend page.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_ADVANCED } from "./workshop_page_script_advanced.mjs";
import { SCRIPT_WIZARD_STEPS } from "./workshop_page_script_wizard_steps.mjs";
import { configView } from "./workshop_settings_api.mjs";
import { PS, canBrowse } from "./workshop_wizard_browse.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cut = (src, start, end) => { const i = src.indexOf(start); if (i < 0) return ""; const j = src.indexOf(end, i); return j < 0 ? "" : src.slice(i, j + end.length); };

// addLora, the box's input handler and Browse… with a pretend page: elements, one preset, the English words, a picker answer
function harness(en, { can = true, answer = { supported: true, path: "C:\\Loras\\ink.gguf" }, preset = { loras: [{ path: "D:\\L\\a.gguf", scale: 1, enabled: true }] }, model = "E:\\Models\\m.gguf" } = {}) {
  const el = {}; const $ = (id) => (el[id] ||= { id, value: "", textContent: "", className: "", hidden: false, disabled: false, focused: 0, listeners: {},
    focus() { this.focused++; }, addEventListener(ev, f) { (this.listeners[ev] ||= []).push(f); } });
  $("aModel").value = model; $("aLoraB").textContent = "Browse…";
  const asked = [], drawn = [];
  const t = (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] !== undefined ? String(v[n]) : m));
  const msg = (id, text, kind) => { $(id).textContent = text || ""; $(id).className = kind || ""; };
  const code = cut(SCRIPT_ADVANCED, "function addLora(path) {", "\n}\n") + "\n" + cut(SCRIPT_ADVANCED, '$("aLoraAdd").onclick', "\n};\n")
    + "\n" + cut(SCRIPT_WIZARD_STEPS, "function wizDirOf(v)", "\n");
  const api = new Function("$", "t", "msg", "SET", "advBe", "advAt", "advLoras", "postJson", code + "\nreturn { addLora, wizDirOf };")(
    $, t, msg, { canBrowse: can }, () => ({ presets: preset ? [preset] : [] }), 0, () => drawn.push(preset.loras.length),
    async (p, body) => { asked.push([p, body]); if (answer instanceof Error) throw answer; $("aLoraB").during = { disabled: $("aLoraB").disabled, text: $("aLoraB").textContent }; return answer; });
  return { ...api, $, asked, drawn, preset, code };
}

async function loraBrowseTests(check) {
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  check("LoRA browse: Settings learns whether this computer has a file picker (GET /api/config: canBrowse, the same test the wizard uses)",
    typeof configView().canBrowse === "boolean" && configView().canBrowse === canBrowse(), JSON.stringify(configView().canBrowse));
  check("LoRA browse: a Browse… button right beside the LoRA path box (before Add LoRA), hidden until Settings knows there is a picker, and a line for hints under the row",
    /<input id="aLoraPath"[^>]*aria-describedby="aLoraOut"><button type="button" class="sbtn browse" id="aLoraB" hidden data-i18n="wiz\.browse">Browse…<\/button><button type="button" class="sbtn" id="aLoraAdd"/.test(PAGE)
    && /<div class="probeout" id="aLoraOut" role="status"><\/div>/.test(PAGE) && /\$\("aLoraB"\)\.hidden = !\(SET && SET\.canBrowse\);/.test(SCRIPT_ADVANCED)
    && /"aLoraPath", "aLoraB", "aLoraAdd", "aDel"\]/.test(SCRIPT_ADVANCED), "");
  // the empty box
  const h = harness(en); h.$("aLoraPath").value = "   "; await h.$("aLoraAdd").onclick();
  const e1 = { text: h.$("aLoraOut").textContent, cls: h.$("aLoraOut").className, focus: h.$("aLoraPath").focused, loras: h.preset.loras.length };
  h.$("aLoraPath").value = "x"; h.$("aLoraPath").listeners.input[0]();
  const h0 = harness(en, { can: false }); h0.addLora("");
  check("LoRA browse: 'Add LoRA' with an empty box no longer does nothing: a quiet hint under the row (naming Browse… only where there is one) and the cursor in the box; typing clears it",
    e1.text === en["adv.loraEmptyBrowse"] && e1.cls === "probeout hint" && e1.focus === 1 && e1.loras === 1 && h.$("aLoraOut").textContent === "" && h.$("aLoraOut").className === "probeout"
    && h0.$("aLoraOut").textContent === en["adv.loraEmpty"] && !/Browse/.test(en["adv.loraEmpty"]) && /Browse…/.test(en["adv.loraEmptyBrowse"]), JSON.stringify(e1));
  const h2 = harness(en); h2.addLora("C:\\x\\notes.txt"); const bad = h2.$("aLoraOut").textContent; h2.addLora("C:\\x\\good.gguf");
  check("LoRA browse: the other LoRA messages (not a .gguf, at most 8) now show on that same line by the row; a good path is added, the box and the line cleared",
    bad === en["adv.loraNotGguf"] && h2.preset.loras.length === 2 && h2.$("aLoraOut").textContent === "" && h2.$("aLoraPath").value === "" && !/msg\("aScanOut", t\("adv\.lora/.test(SCRIPT_ADVANCED), bad);
  // Browse…
  const b = harness(en); await b.$("aLoraB").onclick();
  check("LoRA browse: Browse… asks the wizard's picker for a LoRA (kind 'lora': .gguf only), shows 'Waiting for the picker…' meanwhile, and adds the file picked straight away",
    b.asked.length === 1 && b.asked[0][0] === "/api/wizard/browse" && b.asked[0][1].kind === "lora" && b.$("aLoraB").during.disabled === true && b.$("aLoraB").during.text === en["wiz.browsing"]
    && b.preset.loras.map((l) => l.path).join("|") === "D:\\L\\a.gguf|C:\\Loras\\ink.gguf" && b.$("aLoraB").disabled === false && b.$("aLoraB").textContent === "Browse…"
    && /\$filter = "LoRA adapter \(\*\.gguf\)\|\*\.gguf"|\*\.gguf/.test(PS.lora || ""), JSON.stringify(b.asked));
  const d1 = harness(en); d1.$("aLoraPath").value = "F:\\Typed\\x.gguf"; await d1.$("aLoraB").onclick();
  const d2 = harness(en); await d2.$("aLoraB").onclick();
  const d3 = harness(en, { preset: { loras: [] } }); await d3.$("aLoraB").onclick();
  check("LoRA browse: the picker opens in the folder of the path in the box, else of the first LoRA listed, else of the model",
    d1.asked[0][1].initialDir === "F:\\Typed" && d2.asked[0][1].initialDir === "D:\\L" && d3.asked[0][1].initialDir === "E:\\Models", [d1, d2, d3].map((x) => x.asked[0][1].initialDir).join(" "));
  const c = harness(en, { answer: { supported: true, cancelled: true } }); await c.$("aLoraB").onclick();
  const f = harness(en, { answer: { error: "The picker didn't open: test" } }); await f.$("aLoraB").onclick();
  const x = harness(en, { answer: new Error("HTTP 500") }); await x.$("aLoraB").onclick();
  const n = harness(en, { answer: { supported: true, path: "C:\\x\\notes.txt" } }); await n.$("aLoraB").onclick();
  check("LoRA browse: Cancel in the picker changes nothing; a picker error or a failed request is said on the LoRA line; the button always comes back; a non-.gguf answer is still refused",
    c.preset.loras.length === 1 && c.$("aLoraOut").textContent === "" && f.$("aLoraOut").textContent === "The picker didn't open: test" && f.$("aLoraOut").className === "probeout err"
    && x.$("aLoraOut").textContent === "HTTP 500" && [c, f, x].every((y) => y.$("aLoraB").disabled === false && y.$("aLoraB").textContent === "Browse…")
    && n.preset.loras.length === 1 && n.$("aLoraOut").textContent === en["adv.loraNotGguf"], [f, x].map((y) => y.$("aLoraOut").textContent).join(" | "));
  const z = harness(en, { preset: null }); await z.$("aLoraB").onclick();
  check("LoRA browse: with no preset there is nothing to add to: Browse… does nothing (and is disabled with the other fields)", z.asked.length === 0, "");
}

export { loraBrowseTests };
