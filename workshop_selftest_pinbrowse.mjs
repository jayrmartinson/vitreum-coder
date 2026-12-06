// workshop_selftest_pinbrowse.mjs — the self-test, part 19 (Nov 23, 2026): "Browse…" in the Pin a file popover.
// The server side runs against the real fence with a pretend picker (no window ever opens); the page side runs the
// page's own code against a pretend page. Made-up paths only; nothing on disk is read or written.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { FENCE } from "./workshop_config.mjs";
import { FenceError, fence, fenceOk, rel } from "./workshop_fence.mjs";
import { pinBrowse, startDir } from "./workshop_pin_browse.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cut = (src, start, end) => { const i = src.indexOf(start); if (i < 0) return ""; const j = src.indexOf(end, i); return j < 0 ? "" : src.slice(i, j + end.length); };

async function pinBrowseTests(check) {
  const root = FENCE.root, R = (p) => root + "\\" + p, comp = [...FENCE.companions][0] || "", Comp = comp ? comp[0].toUpperCase() + comp.slice(1) : "";
  const picker = (answer) => { const asked = []; return { asked, browse: async (kind, dir) => { asked.push([kind, dir]); return typeof answer === "function" ? answer() : answer; } }; };
  const go = async (picked, allowDesk, typed = "") => { const p = picker({ supported: true, path: picked }); const r = await pinBrowse({ typed }, { browse: p.browse, fence, rel, FenceError, root, allowDesk, isDir: () => null }); return { r, asked: p.asked }; };
  // 1. a file inside the workspace comes back as a clean relative pin; the picker is the plain "file" kind (any file)
  const a = await go(R("Program\\home.mjs"), false);
  check("pin browse: a file picked inside the workspace becomes a clean workspace-relative pin with forward slashes (Program/home.mjs); the picker is the 'file' kind (no .gguf filter)",
    a.r.ok === true && a.r.pin === "Program/home.mjs" && a.asked.length === 1 && a.asked[0][0] === "file", JSON.stringify(a));
  // 2. the fence decides, exactly as a turn does, with the same words a turn would show
  const paths = [R("Program\\home.mjs"), R("Workshop\\Sessions\\t1.json"), R("Archive\\deleted-threads\\t1.json"), R("Workshop\\workshop_config.json")]
    .concat(comp ? [R(Comp + "\\Desk\\notes.md"), R(Comp + "\\Journal\\day.md"), R(Comp + "\\voice.mjs")] : []).concat(["\\\\server\\share\\x.txt"]);
  const rows = [];
  for (const p of paths) for (const desk of [false, true]) {
    const { r } = await go(p, desk); let want; try { want = { ok: true, pin: rel(fence(p, { allowDesk: desk })) }; } catch (e) { want = { ok: false, error: `Pin ${p} not attached: ${e.message}` }; }
    rows.push({ p, desk, same: JSON.stringify(r) === JSON.stringify(want), agrees: r.ok === fenceOk(p, { allowDesk: desk }) });
  }
  const refused = rows.filter((x) => !x.same || !x.agrees);
  check(`pin browse: what may be pinned is decided by the existing fence alone, the same call a turn makes (${rows.length} cases: Sessions, deleted threads, ${comp ? "a Desk with the box on and off, a Journal, " : ""}a network path…); a refusal is not pinned and reads exactly like the turn's "Pin … not attached: <reason>"`,
    refused.length === 0 && rows.some((x) => x.agrees && !x.desk) && rows.filter((x) => !fenceOk(x.p, { allowDesk: x.desk })).length >= 3, JSON.stringify(refused.slice(0, 2)));
  const run = readFileSync(path.join(HERE, "workshop_run.mjs"), "utf8"), mine = readFileSync(path.join(HERE, "workshop_pin_browse.mjs"), "utf8");
  check("pin browse: no new rule: the refusal text is the turn's own template, and the turn still checks every pin again when it runs",
    run.includes("label: `Pin ${pin} not attached: ${e.message}`") && mine.includes("error: `Pin ${r.path} not attached: ${e.message}`") && /const abs = fence\(m\[1\], \{ allowDesk: ctx\.allowDesk \}\);/.test(run), "");
  // 3. cancel / no picker / a picker error pass straight through
  const c1 = await pinBrowse({}, { browse: picker({ supported: true, cancelled: true }).browse, fence, rel, FenceError, root, allowDesk: false });
  const c2 = await pinBrowse({}, { browse: picker({ supported: false }).browse, fence, rel, FenceError, root, allowDesk: false });
  check("pin browse: Cancel in the picker, or no picker on this computer, pins nothing and says so plainly ({cancelled} / {supported:false})",
    c1.cancelled === true && !c1.ok && c2.supported === false && !c2.ok, JSON.stringify([c1, c2]));
  // 4. where the picker opens
  // the private places are "there" too, so the root comes back because the fence says no, not because nothing was found
  const dirs = { [R("Program")]: true, [R("Program\\home.mjs")]: false, [R("Program\\sub")]: true, [R("Workshop\\Sessions")]: true, [R("Workshop\\Sessions\\t1.json")]: false,
    [R("Archive\\deleted-threads")]: true, ...(comp ? { [R(Comp + "\\Journal")]: true, [R(Comp + "\\Journal\\day.md")]: false } : {}) };
  const isDir = (p) => (p in dirs ? dirs[p] : null), sd = (typed) => startDir(typed, { fence, root, allowDesk: false, isDir });
  const sDesk = comp ? sd(R(Comp + "\\Journal\\day.md")) : root;
  check("pin browse: the picker opens in the folder of the typed path (a :start-end range ignored; a folder as itself; a missing file's folder), else at the workspace root, and never inside a folder the fence closes",
    sd("") === root && sd("Program/home.mjs:320-360") === R("Program") && sd("Program/home.mjs") === R("Program") && sd("Program/sub") === R("Program\\sub") && sd("Program/new.mjs") === R("Program")
    && sd("Nowhere/at/all.txt") === root && sd("Workshop/Sessions/t1.json") === root && sd("Workshop/Sessions") === root && sd("Archive/deleted-threads") === root && sd("\\\\server\\x") === root && sDesk === root, [sd("Program/home.mjs:320-360"), sd("Program/new.mjs"), sd("Workshop/Sessions/t1.json")].join(" | "));
  const srv = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8");
  check("pin browse: POST /api/pin/browse uses the same picker as the wizard and Settings → LoRA (workshop_wizard_browse.mjs), the Desk rule of /api/run, and the workspace root",
    /import \{ BrowseError, browse \} from "\.\/workshop_wizard_browse\.mjs";/.test(srv) && /u\.pathname === "\/api\/pin\/browse"/.test(srv)
    && srv.includes("const allowDesk = b && b.allowDesk === true && FENCE.companions.size > 0 && !getHarness(live()).isExternal;") && srv.includes("allowDesk: job.allowDesk === true && FENCE.companions.size > 0 && !harness.isExternal")
    && /pinBrowse\(b, \{ browse, fence, rel, FenceError, root: FENCE\.root, allowDesk \}\)/.test(srv), "");

  // 5. the page: the button, and what a pick does
  check("pin browse (page): a Browse… button right beside the pin box inside the popover, hidden until Settings says this computer has a picker (canBrowse)",
    /<div class="pinpop" id="pinPop" hidden>\s*<div class="pinrow"><input id="pinIn" aria-label="File to pin" placeholder="src\/index\.js  or  src\/index\.js:120-160   \(Enter to add\)"><button type="button" class="sbtn browse" id="pinB" hidden data-i18n="wiz\.browse">Browse…<\/button><\/div>\s*<div class="qps">(?:<span data-i18n="bench\.quick">)?Quick:(?:<\/span>)? <span id="quick"><\/span><\/div>/.test(PAGE)
    && /\$\("pinB"\)\.hidden = !\(SET && SET\.canBrowse\);/.test(SCRIPT_DECK), "");
  const rules = cssRules(CSS_COMPOSER), body = (s) => rules.filter((r) => r.sel === s).map((r) => r.body).join(";");
  check("pin browse (page): the box keeps the row and shrinks before anything overflows, the button keeps its own width (no jump, no overlap from 820 to 1920 px)",
    /display:flex/.test(body(".pinrow")) && /min-width:0/.test(body(".pinrow")) && /flex:1 1 auto/.test(body(".pinrow input")) && /min-width:0/.test(body(".pinrow input")) && /width:auto/.test(body(".pinrow input")), body(".pinrow input"));
  const code = cut(SCRIPT_DECK, '$("pinBtn").addEventListener("click", async () => {', "\n});\n") + cut(SCRIPT_DECK, '$("pinB").onclick = async () => {', "\n};\n");
  const page = (answer, { SET = { canBrowse: true }, desk = false, typed = "Program/home.mjs:5-9", fail = null } = {}) => {
    const el = {}; const $ = (id) => (el[id] ||= { id, value: "", textContent: "", hidden: true, disabled: false, checked: false, focused: 0, focus() { this.focused++; } });
    $("pinPop").hidden = false; $("pinB").textContent = "Browse…"; $("pinIn").value = typed; $("desk").checked = desk;
    const added = [], said = [], asked = [], ctx = { SET };
    const btn = { addEventListener: (ev, f) => { ctx.open = f; } };
    const api = new Function("$0", "t", "post", "addPin", "state", "ctx", "loadSettings",
      "const $ = (id) => id === 'pinBtn' ? $0.btn : $0(id); let SET = ctx.SET;\n" + code + "\nreturn { open: ctx.open, get SET() { return SET; } };")(
      Object.assign($, { btn }), (k) => ({ "wiz.browsing": "Waiting for the picker…" })[k] || k,
      async (p, b) => { asked.push([p, b, $("pinB").disabled, $("pinB").textContent]); if (fail) throw fail; return answer; }, (v) => added.push(v), (s) => said.push(s), ctx, async () => { ctx.loaded = true; return {}; });
    return { $, added, said, asked, api, ctx };
  };
  const p1 = page({ ok: true, pin: "Program/rooms.mjs" }, { desk: true }); await p1.api.open(); await p1.$("pinB").onclick();
  check("pin browse (page): a pick goes through the very same pin-add step as Enter (addPin), the box is cleared, and the request carries what is typed and the Desk box",
    p1.$("pinB").hidden === false && p1.asked.length === 1 && p1.asked[0][0] === "/api/pin/browse" && p1.asked[0][1].typed === "Program/home.mjs:5-9" && p1.asked[0][1].allowDesk === true
    && p1.asked[0][2] === true && p1.asked[0][3] === "Waiting for the picker…" && p1.added.join() === "Program/rooms.mjs" && p1.$("pinIn").value === "" && p1.$("pinB").disabled === false && p1.$("pinB").textContent === "Browse…" && p1.said.length === 0,
    JSON.stringify(p1.asked));
  const p2 = page({ ok: false, error: "Pin X not attached: private." }); await p2.$("pinB").onclick();
  const p3 = page({ supported: true, cancelled: true }); await p3.$("pinB").onclick();
  const p4 = page(null, { fail: new Error("HTTP 500") }); await p4.$("pinB").onclick();
  check("pin browse (page): a file the fence refuses is NOT pinned (the refusal is said on the status line); Cancel changes nothing; a failed request is said; the typed text stays; the button always comes back",
    p2.added.length === 0 && p2.said.join() === "Pin X not attached: private." && p3.added.length === 0 && p3.said.length === 0 && p4.added.length === 0 && p4.said.join() === "HTTP 500"
    && [p2, p3, p4].every((x) => x.$("pinIn").value === "Program/home.mjs:5-9" && x.$("pinB").disabled === false && x.$("pinB").textContent === "Browse…"), JSON.stringify([p2.said, p4.said]));
  const n1 = page({}, { SET: { canBrowse: false } }); await n1.api.open();
  const n2 = page({}, { SET: null }); await n2.api.open();
  const n3 = page({ supported: false }); await n3.$("pinB").onclick();
  check("pin browse (page): hidden where there is no picker (canBrowse false), fetched once from Settings when they haven't been opened yet, and hidden if the picker turns out not to be there",
    n1.$("pinB").hidden === true && n2.ctx.loaded === true && n2.$("pinB").hidden === true && n3.$("pinB").hidden === true && n3.added.length === 0, "");
  check("pin browse (page): typing, Enter, :start-end ranges and the Quick buttons are untouched (the same addPin, keydown and pin button code as before)",
    SCRIPT_DECK.includes('function addPin(v) { v = String(v || "").trim(); if (v && pins.indexOf(v) < 0 && pins.length < 12) pins.push(v); renderPins(); }')
    && SCRIPT_DECK.includes('$("pinBtn").onclick = () => { const open = $("pinPop").hidden; $("pinPop").hidden = !open; $("pinBtn").setAttribute("aria-expanded", open ? "true" : "false"); if (open) $("pinIn").focus(); };')
    && SCRIPT_DECK.includes('$("pinIn").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addPin($("pinIn").value); $("pinIn").value = ""; } else if (e.key === "Escape") { $("pinBtn").onclick(); $("task").focus(); } };'), "");
}

export { pinBrowseTests };
