// workshop_selftest_memlight.mjs — the self-test, part 17 (Nov 23, 2026): the memory light under the message box
// (workshop_page_script_memory.mjs), fed by the "memory" object of GET /api/status; and the shelf part moved out of core.
// Runs the light's own code against a made-up run of the keeper (no brain, no keeper, no files).
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_SHELF } from "./workshop_page_script_shelf.mjs";
import { SCRIPT_MEMORY } from "./workshop_page_script_memory.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { CSS_THEMES } from "./workshop_themes.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const mem = (state = "idle", pending = 0, built = 0, rolled = 0) => ({ state, pendingCards: pending, sessions: 9, builtThisRun: built, rolledUpThisRun: rolled, lastRunAt: null, lastNote: "", lastError: "" });

// the light's code with a pretend page: two elements, the English words, and a clock the test moves by hand
function harness(en) {
  const el = { memPill: { hidden: true, className: "mempill", title: "" }, memText: { textContent: "" } };
  const timers = new Map(); let nextId = 1;
  const t = (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] !== undefined ? String(v[n]) : m));
  const api = new Function("$", "t", "setTimeout", "clearTimeout", SCRIPT_MEMORY + "\nreturn { memShow, memNext, MEM_DONE_MS };")(
    (id) => el[id], t, (f, ms) => { const id = nextId++; timers.set(id, { f, ms }); return id; }, (id) => timers.delete(id));
  const look = () => ({ hidden: el.memPill.hidden, cls: el.memPill.className, text: el.memText.textContent, title: el.memPill.title });
  const fire = () => { const all = [...timers.entries()]; timers.clear(); for (const [, x] of all) x.f(); return all.map(([, x]) => x.ms); };
  return { ...api, look, fire, timers };
}

async function memlightTests(check) {
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  const h = harness(en), steps = [];
  const at = (label, m) => { h.memShow(m); steps.push([label, h.look()]); return h.look(); };
  const s1 = at("page opens, keeper idle with old work", mem("idle", 0, 4));
  const s2 = at("carding, 3 to file", mem("carding", 3, 4));
  const s3 = at("carding, 1 to file", mem("carding", 1, 6));
  const s4 = at("idle, the run saved 3", mem("idle", 0, 7)), timerMs = [...h.timers.values()].map((x) => x.ms);
  const s5 = at("next poll, nothing new", mem("idle", 0, 7));
  const fired = h.fire(), s6 = h.look();
  check("memory light: hidden when the page opens on an idle keeper (work done before is not announced)", s1.hidden === true && s1.cls === "mempill", JSON.stringify(s1));
  check("memory light: while carding it shows 'Updating memory… (n to file)' with the pending count, as a busy light",
    !s2.hidden && s2.cls === "mempill busy" && s2.text === "Updating memory… (3 to file)" && s3.text === "Updating memory… (1 to file)" && s2.title === en["mem.tipBusy"], JSON.stringify([s2, s3]));
  check("memory light: when the run ends it says 'Memory updated' for 5 seconds (counting the whole run: 3 cards), the next quiet poll leaves it, then it hides",
    !s4.hidden && s4.cls === "mempill done" && s4.text === "Memory updated" && /new memory cards: 3 · older sessions archived and rolled up: 0/.test(s4.title)
    && timerMs.join() === "5000" && h.MEM_DONE_MS === 5000 && !s5.hidden && s5.cls === "mempill done" && fired.join() === "5000" && s6.hidden === true && s6.cls === "mempill", JSON.stringify(steps.slice(3)) + JSON.stringify(s6));
  const r1 = at("rolling up", mem("rolling-up", 0, 7)), r2 = at("yielded to a live turn", mem("yielding", 0, 7)), r3 = at("idle, nothing saved", mem("idle", 0, 7));
  check("memory light: rolling up shows 'Archiving & updating memory…'; a run cut short by a live turn (yielding, then idle with nothing new) just hides, claiming nothing",
    r1.text === "Archiving & updating memory…" && r1.cls === "mempill busy" && r2.hidden && r3.hidden && h.timers.size === 0, JSON.stringify([r1, r2, r3]));
  const d1 = at("idle, +2 rolled up (busy never seen)", mem("idle", 0, 7, 2)), d2 = at("paused for the night", mem("paused", 0, 7, 2)), d3 = at("busy again", mem("carding", 2, 7, 2));
  check("memory light: a run that fell between two polls is still noticed from the counters; 'paused' keeps a showing 'Memory updated'; new work replaces it at once (its timer cleared)",
    !d1.hidden && d1.text === "Memory updated" && /rolled up: 2/.test(d1.title) && !d2.hidden && d2.cls === "mempill done" && d3.cls === "mempill busy" && h.timers.size === 0, JSON.stringify([d1, d2, d3]));
  const n1 = at("status without memory", null), n2 = at("Lead restarted (counts back to 0)", mem("idle", 0, 0, 0)), n3 = at("then 1 card", mem("idle", 0, 1, 0));
  const g = harness(en); g.memShow(mem("idle", 0, 2)); g.memShow({ ...mem("idle"), builtThisRun: "x", rolledUpThisRun: -5 }); const g1 = g.look(); g.memShow({ state: "<b>carding</b>", builtThisRun: 0 }); const g2 = g.look();
  check("memory light: no memory object (or the Lead not answering) hides it; a restart that resets the counters is a new baseline, not an update; odd values never show it",
    n1.hidden && n2.hidden && !n3.hidden && n3.text === "Memory updated" && g1.hidden && g2.hidden, JSON.stringify([n1, n2, n3, g1, g2]));
  const p1 = harness(en); p1.memShow(mem("carding", 0, 0)); const p1l = p1.look(); p1.memShow(mem("idle", 0, 2)); const p2l = p1.look();
  check("memory light: a page opened in the middle of a run shows it ('Updating memory…' with no count when none is pending), then counts from there",
    p1l.text === "Updating memory…" && p2l.text === "Memory updated" && /cards: 2/.test(p2l.title), JSON.stringify([p1l, p2l]));
  // where it lives and how it looks
  const strip = (PAGE.match(/<div class="understrip">[\s\S]*?<\/div><\/div>|<div class="understrip">.*?keyPref[^>]*><\/button><\/div>/) || [""])[0];
  check("memory light: in the strip under the message box, between the status line and 'Ctrl+Enter sends', hidden to begin with, announced politely (role=status)",
    /<div id="state" role="status"><\/div><div id="memPill" class="mempill" role="status" aria-live="polite" hidden><i class="mled" aria-hidden="true"><\/i><span id="memText"><\/span><\/div><button type="button" class="keypref" id="keyPref"/.test(PAGE)
    && (PAGE.match(/id="memPill"/g) || []).length === 1, strip.slice(0, 160));
  check("memory light: fed by every status poll (memShow(j.memory)) and hidden when the Lead stops answering; the server sends the keeper's status as 'memory'",
    /memShow\(j\.memory\);/.test(SCRIPT_CORE) && /\} catch \(e\) \{ memShow\(null\);/.test(SCRIPT_CORE)
    && /memory: keeper \? keeper\.status\(\) : null/.test(readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8")), "");
  const rc = cssRules(CSS_COMPOSER), rb = (sel) => rc.filter((r) => r.sel === sel).map((r) => r.body).join(";"), rt = cssRules(CSS_THEMES), tb = (sel) => rt.filter((r) => r.sel === sel).map((r) => r.body).join(";");
  check("memory light: a small chip in the page's flow (never fixed or floating, so it covers nothing), with display:none while hidden; the Lab's amber light pulses, green when done",
    /flex:none/.test(rb(".mempill")) && /margin:1px 0 0 auto/.test(rb(".mempill")) && !/position:(fixed|absolute)/.test(rb(".mempill")) && /display:none/.test(rb(".mempill[hidden]"))
    && /animation:memPulse/.test(rb(".mempill.busy .mled")) && /var\(--verdi2\)/.test(rb(".mempill.done")) && /@keyframes memPulse/.test(CSS_COMPOSER), rb(".mempill"));
  check("memory light: the clean looks use their own colours (accent while working, success after) and never pulse; reduced motion stops the Lab's pulse too",
    /var\(--c-accent\)/.test(tb(":root:not([data-theme=lab]) .mled")) && /var\(--c-ok\)/.test(tb(":root:not([data-theme=lab]) .mempill.done .mled")) && /background:none/.test(tb(":root:not([data-theme=lab]) .mempill"))
    && rt.some((r) => /^:root:not\(\[data-theme=lab\]\) \*/.test(r.sel) && /animation:none!important/.test(r.body)) && /@media \(prefers-reduced-motion:reduce\)\{\*\{animation:none!important/.test(CSS_COMPOSER), "");
  const used = [...SCRIPT_MEMORY.matchAll(/t\("(mem\.[\w]+)"/g)].map((x) => x[1]);
  check("memory light: every word comes from the dictionary (mem.carding, mem.cardingN, mem.rolling, mem.done, mem.tipBusy, mem.tipDone); no English typed into the script",
    used.length === 6 && used.every((k) => typeof en[k] === "string" && en[k].length) && !/textContent = "[A-Z]/.test(SCRIPT_MEMORY) && !/title = "[A-Z]/.test(SCRIPT_MEMORY), used.filter((k) => !en[k]).join(" "));
  // the shelf part moved out of core (core had reached 34 KB)
  const kb = (f) => statSync(path.join(HERE, f)).size;
  const order = ["SCRIPT_CORE", "SCRIPT_SHELF", "SCRIPT_MEMORY", "SCRIPT_DECK"].map((x) => readFileSync(path.join(HERE, "workshop_page.mjs"), "utf8").indexOf(x + ","));
  check("core split: the shelf, its card and the Library now live in workshop_page_script_shelf.mjs, sent right after core in the same <script>; core is well under 34 KB again",
    /^\/\/ ---- the shelf, the card beside it, and the Library ----/.test(SCRIPT_SHELF) && /async function threadAct\(btn, th, box\)/.test(SCRIPT_SHELF) && !/function renderList\(|function threadAct\(|function renderLib\(/.test(SCRIPT_CORE)
    && PAGE.includes(SCRIPT_CORE + "\n" + SCRIPT_SHELF + "\n" + SCRIPT_MEMORY) && order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1]))
    && kb("workshop_page_script_core.mjs") < 30 * 1024 && kb("workshop_page_script_shelf.mjs") < 34 * 1024, `${kb("workshop_page_script_core.mjs")} ${kb("workshop_page_script_shelf.mjs")}`);
}

export { memlightTests };
