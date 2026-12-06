// workshop_selftest_pass4b1.mjs — 15. the self-test, part 14 (Pass 4B.1, Nov 20, 2026): the wizard after Riley's walkthrough.
// The Windows picker comes to the front (a real, shown, activated TopMost owner window), LoRA has its own picker, the
// hardware stays in view on steps 2 and 3, only the selected model card is highlighted, Check again answers visibly
// with a time, Step 2 says plainly what to do, and the selection line names the model. Stand-ins only.
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { readFileSync } from "node:fs";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { SCRIPT_WIZARD_GUIDE } from "./workshop_page_script_wizard_guide.mjs";
import { SCRIPT_WIZARD_STEPS } from "./workshop_page_script_wizard_steps.mjs";
import { CSS_DIALOGS } from "./workshop_page_css_dialogs.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";
import { catalogFor } from "./workshop_catalog.mjs";
import { AS, KINDS, PS, PS_HEAD, browse } from "./workshop_wizard_browse.mjs";

async function pass4b1Tests(check) {
  const en = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));
  // ---- 1. the Windows picker in front, and a LoRA picker of its own ----
  check("picker on Windows: its owner is a real window (TopMost, a taskbar button, invisible), shown, activated and brought to the front before the dialog, and closed after",
    /\$o=New-Object System\.Windows\.Forms\.Form -Property @\{TopMost=\$true;ShowInTaskbar=\$true;StartPosition='CenterScreen';Opacity=0;/.test(PS_HEAD)
    && /\$o\.Show\(\);\$o\.Activate\(\);\$o\.BringToFront\(\);\[void\]\[Vitreum\.Win\]::SetForegroundWindow\(\$o\.Handle\);/.test(PS_HEAD) && /SetForegroundWindow\(IntPtr h\)/.test(PS_HEAD)
    && KINDS.every((k) => PS[k].startsWith(PS_HEAD) && PS[k].endsWith("finally{$o.Close();$o.Dispose()}") && /\.ShowDialog\(\$o\)/.test(PS[k])), "");
  const calls = [], stand = (so) => (prog, args, opts) => { calls.push({ prog, args, opts }); const c = new EventEmitter(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.kill = () => {}; setTimeout(() => { c.stdout.end(so); setTimeout(() => c.emit("close", 0), 5); }, 5); return c; };
  const l1 = await browse("lora", "D:\\Loras", { platform: "win32", env: { SystemRoot: "C:\\Windows" }, spawnImpl: stand("D:\\Loras\\style.gguf") });
  const l2 = await browse("lora", "", { platform: "win32", env: { SystemRoot: "C:\\Windows" }, spawnImpl: stand("D:\\Loras\\readme.txt") });
  const l3 = await browse("lora", "", { platform: "linux", env: {}, findZenity: () => "/usr/bin/zenity", spawnImpl: stand("") });
  const sent = Buffer.from(calls[0].args[calls[0].args.length - 1], "base64").toString("utf16le");
  check("LoRA's own picker: kind 'lora' says 'Choose a LoRA adapter (.gguf)' with 'LoRA adapters (*.gguf)|*.gguf|All files (*.*)|*.*' (not 'Choose a .gguf model'); a non-.gguf pick is refused; the LoRA Browse… uses it",
    JSON.stringify(KINDS) === JSON.stringify(["folder", "gguf", "lora", "file"]) && sent === PS.lora && /\$b\.Title='Choose a LoRA adapter \(\.gguf\)';\$b\.Filter='LoRA adapters \(\*\.gguf\)\|\*\.gguf\|All files \(\*\.\*\)\|\*\.\*'/.test(PS.lora)
    && !/Choose a \.gguf model/.test(PS.lora) && /Choose a LoRA adapter/.test(AS.lora) && calls[2].args.includes("--title=Choose a LoRA adapter (.gguf)")
    && l1.path === "D:\\Loras\\style.gguf" && l2.path === "" && /not a \.gguf/.test(l2.error) && l3.cancelled === true && /id="wLoraB" data-browse="lora" data-for="wLora"/.test(PAGE), JSON.stringify([l1, l2]));

  // ---- 2. Step 2 in plain words; Check again answers ----
  const at = (id) => PAGE.indexOf(`id="${id}"`);
  check("Step 2 says what to do: 'Choose your AI engine' and 'Pick how Vitreum runs models on your PC. New to local AI? Choose llama.cpp below and click Download & Install.' above the four cards (no bare 'Backend' label)",
    en["wiz.engineHead"] === "Choose your AI engine" && en["wiz.engineSub"] === "Pick how Vitreum runs models on your PC. New to local AI? Choose llama.cpp below and click Download & Install." && en["guide.engineInstall"] === "Download & Install"
    && at("w2") < at("wEngineHead") && at("wEngineHead") < at("wBackends") && !/<span class="flabel" data-i18n="set\.backend">Backend<\/span><div class="becards/.test(PAGE), "");
  const g = SCRIPT_WIZARD_GUIDE;
  check("Check again answers: the button turns 'Checking…' and off, the check takes at least 350 ms, and the box then says 'Checked at <time> — <what it found>' (e.g. 'Ollama still isn't installed.' / 'LM Studio's server isn't responding yet.')",
    /if \(b\.dataset\.g === "check"\) wizCheckAgain\(b\);/.test(g) && /b\.disabled = true; b\.textContent = t\("guide\.checking"\);\n  await wizGuide\(\{ quiet: true, minMs: 350, stamp: true \}\);/.test(g)
    && /if \(o\.minMs && Date\.now\(\) - t0 < o\.minMs\) await new Promise/.test(g) && /t\("guide\.checkedAt", \{ time: new Date\(\)\.toLocaleTimeString\(\[\], \{ hour: "numeric", minute: "2-digit" \}\), what: t\(wizStateKey\(ty, s\.state\)\) \}\)/.test(g)
    && en["guide.checkedAt"] === "Checked at {time} \u2014 {what}" && en["guide.stOllamaMissing"] === "Ollama still isn't installed." && en["guide.stLmStopped"] === "LM Studio's server isn't responding yet."
    && ["Llama", "Ollama", "Lm"].every((w) => ["Missing", "Stopped", "Ready"].every((s) => typeof en["guide.st" + w + s] === "string")) && typeof en["guide.stUnknown"] === "string", "");

  // ---- 3. the hardware on steps 2 and 3; the selection line names the model ----
  check("hardware stays in view on steps 2 and 3 (one bar above the steps, hidden on 1 and 4)",
    at("wHw") > PAGE.indexOf('class="setbody wizbody"') && at("wHw") < at("w1") && /<div class="hwband" id="wHw" role="status" hidden><\/div>/.test(PAGE)
    && /\$\("wHw"\)\.hidden = n !== 2 && n !== 3;/.test(SCRIPT_WIZARD) && cssRules(CSS_DIALOGS).some((r) => r.sel === ".hwband[hidden]" && /display:none/.test(r.body)), "");
  check("the line above the models always names the chosen model (Pass 4B.2: 'Preview: …' until it is there, 'Ready ✓ …' once it is) and is empty until one is picked; the recommended box no longer repeats its own settings",
    /\{ name: m\.label, what: m\.summary\.join\(", "\)/.test(SCRIPT_WIZARD_MODELS) && /\{name\}/.test(en["cat.previewLine"]) && /\{name\}/.test(en["cat.readyLine"]) && en["cat.recSets"] === undefined && !/cat\.recSets/.test(SCRIPT_WIZARD_MODELS)
    && /msg\("wAuto", ""\); \$\("wPicked"\)\.textContent = "";/.test(SCRIPT_WIZARD), "");

  // ---- 4. one card looks selected, never two ----
  const els = {}, $ = (id) => (els[id] = els[id] || { value: "", textContent: "", hidden: false, innerHTML: "", style: {}, classList: { toggle() {} }, addEventListener() {}, querySelector: () => null });
  let cards = "card builder not found";
  try {
    const wiz = { type: "llamacpp", pick: null, busyId: "", cat: catalogFor({ gpus: [{ idx: 0, totalMB: 24576, freeMB: 24576 }, { idx: 1, totalMB: 24576, freeMB: 24576 }], ramGB: 64 }) };
    const make = new Function("$", "t", "esc", "wiz", "msg", "api", "postJson", "wizGate", "wizCheckModel", "wizGuideJob", "wizGuide", "wizKey",
      SCRIPT_WIZARD_MODELS.replace(/^\/\/.*$/m, "") + "\nreturn { wizCard };");
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const { wizCard } = make($, (k) => k, esc, wiz, () => {}, async () => ({}), async () => ({}), () => {}, () => {}, () => {}, () => {}, (x) => String(x || "").toLowerCase());
    const rec = wiz.cat.models.find((m) => m.badge === "recommended"), other = wiz.cat.models.find((m) => m.badge !== "recommended" && m.badge !== "more");
    const count = () => wiz.cat.models.map(wizCard).filter((h) => /class='mcard [^']*\bon\b/.test(h)).length;
    wiz.pick = rec; const a = count(), recOn = /class='mcard fit-recommended on'/.test(wizCard(rec));
    wiz.pick = other; const b = count(), recAfter = wizCard(rec), otherHtml = wizCard(other);
    cards = { a, b, recOn, recStillOn: /\bon\b'/.test(recAfter.slice(0, 60)), otherOn: /class='mcard [^']*\bon'/.test(otherHtml) && /class='msel/.test(otherHtml), recSel: /class='msel/.test(recAfter) };
    cards.ok = a === 1 && b === 1 && recOn && !cards.recStillOn && cards.otherOn && !cards.recSel;
  } catch (e) { cards = e.message; }
  const css = cssRules(CSS_DIALOGS), body = (sel) => css.filter((r) => r.sel === sel).map((r) => r.body).join(";");
  check("one card looks selected, never two: picking another model moves the highlight and 'Selected ✓' to it; 'Recommended' is only a quiet outlined pill and its box is plain (no accent border or wash of its own)",
    cards.ok === true && /background:none/.test(body(".fit-recommended .fit")) && !/border|box-shadow|background/.test(css.filter((r) => /fit-recommended(?! \.fit)/.test(r.sel)).map((r) => r.body).join())
    && /var\(--c-line/.test(body(".recbox")) && /background:none/.test(body(".recbox")) && /border-color:var\(--c-accent/.test(body(".mcard.on")) && /color-mix/.test(css.filter((r) => r.sel === ".mcard.on").map((r) => r.body).join()), JSON.stringify(cards));

  // ---- 5. step 3: a clear Browse, no folder scan ----
  check("step 3: 'Already have a model on this PC?' with 'Browse for a .gguf model…' near the top and the picked file's name beside it; no 'Look in folder' / 'Scan for .gguf'; 'Advanced: model file path & optional LoRA' with Browse… by both; room at the bottom",
    en["wiz.have"] === "Already have a model on this PC?" && en["wiz.browseGguf"] === "Browse for a .gguf model\u2026" && en["wiz.own"] === "Advanced: model file path & optional LoRA"
    && at("wGgufB") < at("wCatWrap") && at("wGgufB") < at("wPicked") && !/id="wDir"|id="wScan"/.test(PAGE) && !/\$\("wScan"\)/.test(SCRIPT_WIZARD)
    && /id="wGgufPathB" data-browse="gguf" data-for="wGguf"/.test(PAGE) && /\$\("wPicked"\)\.textContent = p\.split/.test(SCRIPT_WIZARD_STEPS) && /padding-bottom:40px/.test(body(".wizbody")), "");
}

export { pass4b1Tests };
