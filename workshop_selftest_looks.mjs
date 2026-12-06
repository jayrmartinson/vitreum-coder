// workshop_selftest_looks.mjs — 11. the self-test, part 6 (Day 2): the four looks (one page, the Lab's pictures only under
// [data-theme=lab], the clean looks' palettes and plain widgets), the theme switcher, hardware readings. No brain, no files.
import { PAL } from "./workshop_palette.mjs";
import { PAGE, renderPage } from "./workshop_page.mjs";
import { CSS_THEMES, THEMES, THEME_IDS } from "./workshop_themes.mjs";
import { hardwareInfo } from "./workshop_settings_api.mjs";
import { startServer } from "./workshop_server.mjs";

// the page's styles as rules: [{ sel, body, at }] (rules inside @media / @container carry their at-rule)
function cssRules(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  const walk = (s, at) => {
    let i = 0;
    while (i < s.length) {
      const j = s.indexOf("{", i); if (j < 0) break;
      const sel = s.slice(i, j).trim();
      if (sel.startsWith("@")) {
        let d = 0, k = j; for (; k < s.length; k++) { if (s[k] === "{") d++; else if (s[k] === "}" && --d === 0) break; }
        if (!/^@keyframes/.test(sel)) walk(s.slice(j + 1, k), sel);
        i = k + 1; continue;
      }
      const k = s.indexOf("}", j); out.push({ sel, body: s.slice(j + 1, k), at }); i = k + 1;
    }
  };
  walk(css, "");
  return out;
}
const splitSel = (sel) => { const out = []; let d = 0, cur = ""; for (const ch of sel) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { out.push(cur.trim()); cur = ""; } else cur += ch; } out.push(cur.trim()); return out; };

async function looksTests(check) {
  const style = PAGE.slice(PAGE.indexOf("<style>") + 7, PAGE.indexOf("</style>")), markup = PAGE.slice(PAGE.indexOf("</style>"), PAGE.indexOf("<script>"));
  const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  const rules = cssRules(style), pics = rules.filter((r) => r.body.includes("url(/assets/"));
  const stray = pics.filter((r) => r.at || !splitSel(r.sel).every((x) => x.startsWith(":where([data-theme=lab]) ")));
  check(`looks: every Lab picture (url(/assets/…)) is only in a [data-theme=lab] rule (${pics.length} rules)`, pics.length >= 25 && !stray.length, stray.map((r) => r.sel).join(" | "));
  check("looks: no Lab picture is in the markup any more (the bench wood and the two bulbs are CSS backgrounds now)", !/href=["']\/assets\//.test(markup) && !/<image\b/.test(markup)
    && (markup.match(/<foreignObject class="pb (dim|lit)"/g) || []).length === 2 && pics.some((r) => /\.wood$/.test(r.sel) && /bench_wood\.webp/.test(r.body)), "an <image> or an /assets/ link in the markup");
  check("looks: five themes, lab first (Pass 5A: custom last; its swatch is drawn from the user's own colours)", JSON.stringify(THEME_IDS) === '["lab","clean-dark","clean-light","terminal","custom"]' && THEMES.every((x) => x.swatch.length === (x.id === "custom" ? 0 : 3) && x.nameKey && x.noteKey), JSON.stringify(THEME_IDS));
  for (const id of THEME_IDS) {
    const html = renderPage({ token: "T", theme: id });
    check(`looks: the page renders with data-theme="${id}" and every placeholder filled`, html.startsWith(`<!doctype html><html lang="en" data-theme="${id}" data-skin="" data-vdiff="1">`) && !/__THEME__|__SKIN__|__VDIFF__|__LEAD_TOKEN__/.test(html), html.slice(0, 80));
  }
  const odd = ["pink", "", "Lab", '"><script>alert(1)</script>', null, "lab clean-dark"].map((x) => renderPage({ token: "T", theme: x }).slice(0, 60));
  check("looks: anything but the five names renders as lab (nothing else goes into the page)", odd.every((h) => h.includes('data-theme="lab"')), odd.join(" | "));
  const VARS = ["--c-bg", "--c-surface", "--c-surface2", "--c-code", "--c-text", "--c-muted", "--c-line", "--c-accent", "--c-on-accent", "--c-ok", "--c-warn", "--c-danger", "--c-led", "--c-led-off", "--c-track", "--c-shade"];
  for (const id of THEME_IDS.slice(1)) {
    // Pass 5A: the Custom look's rule is made from the user's six colours (workshop_palette.mjs), not written in the stylesheet
    const r = id === "custom" ? { body: PAL.css(PAL.PRESETS["clean-dark"]) } : rules.find((x) => x.sel === `:root[data-theme=${id}]` && x.body.includes("--c-bg")), missing = r ? VARS.filter((v) => !r.body.includes(v + ":")) : VARS;
    check(`looks: ${id} sets the whole palette (${VARS.length} colours)`, !missing.length, missing.join(" "));
  }
  const P = ":root:not([data-theme=lab])";
  const body = (sel) => (rules.find((r) => r.sel === sel) || {}).body || "";
  check("looks: the clean looks keep no room for the knife switch or the bulb (--kw, --kh, --V and the lane are 0)", /--kw:0px/.test(body(P + " body")) && /--kh:0px/.test(body(P + " body")) && /--V:0px/.test(body(P + " main")) && /--lane:0px/.test(body(P + " main")), body(P + " body"));
  check("looks: no flicker, bubbles or other animation in the clean looks; reduced motion honoured in every look", rules.some((r) => r.sel.startsWith(P + " *") && /animation:none!important/.test(r.body))
    && rules.some((r) => r.sel.startsWith(P + " :is(") && /\.blackout/.test(r.sel) && /\.bub/.test(r.sel) && /display:none!important/.test(r.body)) && rules.some((r) => /prefers-reduced-motion/.test(r.at) && /animation:none!important/.test(r.body)), "a rule is missing");
  const plain = [[".tube", "border-radius:50%"], [".pro", "grid-template-columns"], [".pbar i", "background:var(--c-accent)"], [".tclock::after", "content:attr(data-t)"], [".breaker .bv", "position:static"], [".plaque", "position:static"], [".dwr", "aspect-ratio:auto"], [".mag::after", "content:attr(aria-label)"]];
  const lostW = plain.filter(([s, d]) => !body(P + " " + s).includes(d));
  check("looks: the clean widgets are there (LED dots, the plain readout table with its bars, a plain timer, plain Stop button, thread list, labelled buttons)", !lostW.length, lostW.map((x) => x[0]).join(" "));
  check("looks: the clean Stop button says 'Click again to cut' / 'Start brain' from the page's own words (data-plain-armed / data-plain-off)", /content:attr\(data-plain-armed\)/.test(CSS_THEMES) && /content:attr\(data-plain-off\)/.test(CSS_THEMES)
    && /dataset\.plainArmed = t\("brain\.armedPlain"\)/.test(scripts) && /dataset\.plainOff = t\("brain\.offPlain"\)/.test(scripts), "missing");
  check("looks: one page and one script for every look: no look-specific branch in the script", (scripts.match(/["']lab["']/g) || []).length === 1 && /const LOOKS = \["lab", "clean-dark", "clean-light", "terminal", "custom"\];/.test(scripts) && !/data-theme=(lab|clean|terminal)/.test(scripts), (scripts.match(/.{0,40}["']lab["'].{0,40}/g) || []).join(" | "));
  check("looks: Settings shows a look at once, saves it with the settings (PUT /api/config) and keeps it in this browser if that fails; no palette button any more (Day 3A)",
    /applyTheme\(b\.dataset\.id\)/.test(scripts) && /theme: d\.theme/.test(scripts) && /LS\.set\("wl\.theme", setDraft\.theme\)/.test(scripts) && /document\.documentElement\.dataset\.theme = id/.test(scripts)
    && !/themeBtn|themePop/.test(markup + scripts) && /id="sThemes"/.test(PAGE), "the look is not wired as expected");
  check("looks: pseudo-elements are never hidden inside :is() (a browser would skip them silently)", !rules.some((r) => /:is\([^)]*::/.test(r.sel)), rules.filter((r) => /:is\([^)]*::/.test(r.sel)).map((r) => r.sel).join(" | "));
  check("page: no fixed brain or lead port in the page's words or markup (the LCD, the switch, the lamp follow the settings)", !/2850[56]/.test(markup) && !/2850[56]/.test(scripts.replace(/I18N = [^\n]*/, "")), (PAGE.match(/.{0,40}2850[56].{0,20}/g) || []).join(" | "));
  // ---- hardware: what the page is told, honestly ----
  const none = hardwareInfo([]), two = hardwareInfo([{ idx: 0, name: "Card A", used: 1000, free: 23000, total: 24000 }, { idx: 1, name: "Card B", used: 0, free: 24000, total: 24000 }], { 0: "Top" });
  check("hardware: no NVIDIA reading -> gpus: [] and nvidia: false (nothing made up); CPU threads and memory always", Array.isArray(none.gpus) && !none.gpus.length && none.nvidia === false && none.cpu.threads >= 1 && none.ram.totalGB > 0, JSON.stringify(none));
  check("hardware: real cards come through with their memory and labels", two.nvidia && two.gpus.length === 2 && two.gpus[0].freeMB === 23000 && two.gpus[0].label === "Top" && two.gpus[1].label === "", JSON.stringify(two.gpus));
  check("hardware: the Lead's nvidia-smi reading gives [] when it fails, and /api/hardware uses it", /settingsRoute\(req, u, json, gpus\)/.test(String(startServer)), "route not wired");
}

export { cssRules, looksTests, splitSel };
