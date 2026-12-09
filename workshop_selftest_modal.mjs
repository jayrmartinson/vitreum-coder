// workshop_selftest_modal.mjs — the self-test for the page's own questions (vConfirm / vPrompt / vAlert, Dec 8, 2026).
// The page parts, a scan of the page's one script for any browser confirm( / prompt( / alert( left, and the real modal
// script run against a tiny made-up document (no browser): plain-text titles, the danger focus, the queue, Enter and Esc.
import { readFileSync, readdirSync } from "node:fs";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_MODAL } from "./workshop_page_script_modal.mjs";
import { CSS_MODAL } from "./workshop_page_css_modal.mjs";
const EN = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));   // v1.1 i18n: the English the keys hold

// a made-up document, just enough for the modal script: elements that remember children, text, listeners and focus
function fakeDocument() {
  const doc = { active: null, made: [] };
  doc.createElement = (tag) => {
    const set = new Set();
    const e = { tagName: String(tag).toUpperCase(), children: [], attrs: {}, listeners: {}, className: "", id: "", textContent: "", value: "", open: false, selected: false,
      classList: { toggle: (c, on) => { if (on) set.add(c); else set.delete(c); }, contains: (c) => set.has(c) },
      setAttribute(k, v) { this.attrs[k] = String(v); }, appendChild(c) { this.children.push(c); return c; }, append(...cs) { this.children.push(...cs); },
      replaceChildren() { this.children = []; }, addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
      removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); },
      focus() { doc.active = this; }, select() { this.selected = true; }, showModal() { this.open = true; }, close() { this.open = false; } };
    doc.made.push(e); return e;
  };
  doc.body = doc.createElement("body");
  return doc;
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const key = (k, target) => { const e = { key: k, target, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }; return e; };

async function modalTests(check) {
  // ---- the page ----
  const script = (PAGE.match(/<script>([\s\S]*?)<\/script>/) || ["", ""])[1];
  // the core, shelf and memory parts stay together (workshop_selftest_memlight.mjs); the dialog comes right after them, before every part that asks
  const modalAt = script.indexOf(SCRIPT_MODAL), askers = ["// ---- the prompt card deck", "// ---- Brain Profiles (Dec 5, 2026)", "// ---- Multi-Project Workspaces (Dec 7, 2026): the project pill",
    "// ---- Settings → Advanced ----", "// ---- Settings → General → Coder Models"].map((m) => script.indexOf(m));
  check("modal page: the page loads the dialog's script (after the core, shelf and memory parts, before every part that asks a question) and its styles",
    PAGE.includes(SCRIPT_MODAL) && PAGE.includes(CSS_MODAL) && modalAt > script.indexOf("// ---- the shelf, the card beside it, and the Library ----") && askers.every((x) => x > modalAt), `${modalAt} ${askers}`);
  const left = [...script.matchAll(/(^|[^\w.$])(window\.)?(confirm|prompt|alert)\s*\(/g)].map((m) => script.slice(Math.max(0, m.index - 30), m.index + 30));
  check("modal page: no browser confirm( / prompt( / alert( is left anywhere in the page's script (window.* or bare)", !left.length, JSON.stringify(left));
  check("modal page: vConfirm, vPrompt and vAlert are defined, open with showModal(), and put every text in with textContent (never innerHTML)",
    /window\.vConfirm = \(opts\) => ask\("confirm", opts\);/.test(SCRIPT_MODAL) && /window\.vPrompt = \(opts\) => ask\("prompt", opts\);/.test(SCRIPT_MODAL)
    && /window\.vAlert = \(opts\) => ask\("alert", opts\);/.test(SCRIPT_MODAL) && /\.showModal\(\)/.test(SCRIPT_MODAL) && /\.textContent = String\(text\)/.test(SCRIPT_MODAL)
    && !/innerHTML/.test(SCRIPT_MODAL) && /dialog\.v-modal::backdrop\{/.test(CSS_MODAL) && /\.v-ok\.danger\{background:var\(--c-danger/.test(CSS_MODAL) && !/animation|@keyframes/.test(CSS_MODAL), "");
  check("modal page: the call sites ask with the page's own dialog (Remove model, Rename and Remove project, the unsaved models, Update llama.cpp, Undo, the optimizer)",
    /await vConfirm\(\{ title: t\("models\.rmTitle"\)[\s\S]{0,200}?confirmLabel: t\("adv\.remove"\), danger: true/.test(script) && /await vPrompt\(\{ title: t\("proj\.renTitle"\)[^\n]*confirmLabel: t\("shelf\.rename"\)/.test(script)
    && /await vConfirm\(\{ title: t\("proj\.remTitle"\)[\s\S]{0,300}?confirmLabel: t\("adv\.remove"\), danger: true/.test(script) && /await vConfirm\(\{ title: t\("models\.unsavedTitle"\)/.test(script)
    && /await vConfirm\(\{ title: t\("adv\.engineUpdate"\)/.test(script) && /await vConfirm\(\{ title: t\("undo\.title"\)[^\n]*danger: true/.test(script) && /await vConfirm\(\{ title: t\("opt\.applyTitle"\)/.test(script)
    && [["models.rmTitle", "Remove model"], ["proj.renTitle", "Rename project"], ["proj.remTitle", "Remove project"], ["models.unsavedTitle", "Unsaved model changes"], ["adv.engineUpdate", "Update llama.cpp"],
      ["undo.title", "Undo last turn"], ["opt.applyTitle", "Apply the optimizer's settings"], ["adv.remove", "Remove"], ["shelf.rename", "Rename"]].every(([k, v]) => EN[k] === v)
    && /Your \.gguf file on disk will NOT be deleted\./.test(EN["models.rmMsg"]) && /Its code folder on disk is NOT touched/.test(EN["proj.remDetail"]), "");
  // ---- every language file (v1.1 i18n, Dec 8, 2026): the same keys in the same order, the same {placeholders}, LF, no BOM;
  // and every key the page asks for (t("…"), data-i18n…="…", the dialog's word("…")) is in en.json ----
  const LOC = new URL("./locales/", import.meta.url), names = readdirSync(LOC).filter((f) => f.endsWith(".json")).sort();
  const raw = Object.fromEntries(names.map((f) => [f, readFileSync(new URL(f, LOC), "utf8")])), dicts = Object.fromEntries(names.map((f) => [f, JSON.parse(raw[f])]));
  const enKeys = Object.keys(dicts["en.json"]), phs = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const odd = names.filter((f) => raw[f].charCodeAt(0) === 0xfeff || raw[f].includes("\r") || Object.keys(dicts[f]).join("\n") !== enKeys.join("\n") || enKeys.some((k) => phs(dicts[f][k]) !== phs(dicts["en.json"][k])));
  const asked = [...new Set([...PAGE.matchAll(/\bt\("([a-zA-Z0-9_.]+)"|data-i18n(?:-[a-z]+)?="([a-zA-Z0-9_.]+)"|word\("([a-zA-Z0-9_.]+)"/g)].map((m) => m[1] || m[2] || m[3]).filter((k) => !k.endsWith(".")))];
  const lack = asked.filter((k) => !(k in dicts["en.json"]));
  check(`i18n: all ${names.length} language files have the same ${enKeys.length} keys in the same order and the same {placeholders} (LF, no BOM); all ${asked.length} keys the page asks for are in en.json`,
    names.length === 13 && !odd.length && !lack.length && enKeys.length >= 790 && asked.length > 300, JSON.stringify({ odd, lack: lack.slice(0, 10) }));

  // ---- the real script, run against a made-up document ----
  const win = {}, doc = fakeDocument();
  new Function("window", "document", SCRIPT_MODAL)(win, doc);
  const nasty = "<img src=x onerror=alert(1)> & 'Model'";
  const p1 = win.vConfirm({ title: nasty, message: "Remove it?", detail: "The file stays.", confirmLabel: "Remove", danger: true });
  const d = doc.made.find((e) => e.tagName === "DIALOG"), [t1, b1, f1] = d.children, [cancel1, ok1] = f1.children;
  const p2 = win.vPrompt({ title: "Rename project", value: "  Old name  ", placeholder: "Project name", confirmLabel: "Rename" });   // asked while the first is open: waits
  check("modal: one <dialog id=vModal> opened with showModal(); a title with markup stays plain text; danger: red Remove, focus on Cancel",
    !!d && d.id === "vModal" && d.className === "v-modal" && d.open && doc.body.children.includes(d) && t1.textContent === nasty && b1.children.map((x) => x.textContent).join("|") === "Remove it?|The file stays."
    && ok1.textContent === "Remove" && /\bdanger\b/.test(ok1.className) && d.classList.contains("danger") && cancel1.textContent === "Cancel" && doc.active === cancel1
    && doc.made.filter((e) => e.tagName === "DIALOG").length === 1, JSON.stringify({ title: t1 && t1.textContent, active: doc.active && doc.active.className }));
  ok1.onclick(); const r1 = await p1; await tick();
  const [t2, b2] = d.children, input = b2.children.find((e) => e.tagName === "INPUT");
  check("modal: a question asked meanwhile waits its turn; Confirm gives true; the prompt opens next with its value selected and focused",
    r1 === true && d.open && t2.textContent === "Rename project" && !!input && input.value === "  Old name  " && input.selected && doc.active === input && input.placeholder === "Project name", "");
  input.value = "  New name  "; d.listeners.keydown[0](key("Enter", input));
  const r2 = await p2; await tick();
  const p3 = win.vPrompt({ title: "Again" }); await tick();
  const esc = key("Escape", d); d.listeners.keydown[0](esc); const r3 = await p3; await tick();
  const p4 = win.vConfirm({ title: "Sure?" }); await tick(); d.listeners.cancel[0](key("Escape", d)); const r4 = await p4; await tick();
  const p5 = win.vConfirm({ title: "Plain" }); await tick(); const [, , f5] = d.children; const okFocused = doc.active === f5.children[1]; f5.children[0].onclick(); const r5 = await p5; await tick();
  const p6 = win.vAlert({ title: "Done", message: "Saved." }); await tick(); const [, , f6] = d.children; const alertButtons = f6.children.map((x) => x.textContent).join("|"); f6.children[0].onclick(); const r6 = await p6;
  check("modal: Enter in a prompt gives the trimmed text; Esc gives null (and stops there); the browser's cancel and Cancel give false; an alert has one OK and gives true",
    r2 === "New name" && r3 === null && esc.stopped && esc.prevented && r4 === false && okFocused && r5 === false && alertButtons === "OK" && r6 === true && !d.open,
    JSON.stringify({ r2, r3, r4, r5, r6, alertButtons }));
}

export { modalTests };
