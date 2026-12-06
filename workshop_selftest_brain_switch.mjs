// workshop_selftest_brain_switch.mjs — 11. the self-test: the Brain Profiles switch fix (Dec 5, 2026). The active dot follows
// the live brain's model (then the remembered profile, backend.preset, the first preset), and a swap is staged in the LCD's
// list and thrown with the knife switch. The page's own code runs on a made-up page: no brain, no server, no files.
import { activeProfileId, livePresetKey, normalizeProfiles, profilesForPage } from "./workshop_brain_profiles.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_BRAIN } from "./workshop_page_script_brain.mjs";
import { RAW, presetOf } from "./workshop_selftest_brain_profiles.mjs";
import { PAGE } from "./workshop_page.mjs";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const cut = (src, a, b) => { const i = src.indexOf(a); if (i < 0) return ""; const j = src.indexOf(b, i + a.length); return src.slice(i, j < 0 ? src.length : j + b.length); };

async function brainSwitchTests(check) {
  // ---- switch fix (Dec 5, 2026), 1) and 2): the active dot follows the live brain, then the settings ----
  const live = (model, ctx) => ({ ok: true, model, ctx }), vlist = (c) => normalizeProfiles(c.profiles, c.backend.presets);
  const s0 = { ...RAW(), activeProfile: "preset:S0", backend: { ...RAW().backend, preset: "S0" } };
  check("profiles live 1: the live brain's model file (Q4's) wins over backend.preset S0 and a remembered preset:S0 -> preset:Q4 (any case, any folder)",
    activeProfileId(s0, vlist(s0), live("made-up-q4.gguf")) === "preset:Q4" && profilesForPage(s0, live("MADE-UP-Q4.GGUF")).activeProfile === "preset:Q4" && profilesForPage(s0, live("D:\\Elsewhere\\made-up-q4.gguf")).activeProfile === "preset:Q4" && profilesForPage(s0, live("made-up-q4.gguf")).livePreset === "Q4", JSON.stringify(profilesForPage(s0, live("made-up-q4.gguf"))));
  const aliased = { ...s0, backend: { ...s0.backend, presets: s0.backend.presets.map((p) => (p.key === "Q4" ? { ...p, alias: "Coder-Big" } : p.key === "Q1" ? { ...p, alias: "made-up-q4.gguf" } : p)) } };
  check("profiles live 1: a preset's alias is matched first (case-insensitive, exact), before any model file name", livePresetKey(aliased.backend.presets, live("coder-big")) === "Q4" && livePresetKey(aliased.backend.presets, live("made-up-q4.gguf")) === "Q1", livePresetKey(aliased.backend.presets, live("coder-big")));
  const savedQ = { ...s0, profiles: [{ id: "small", name: "Small", backend: "llamacpp", preset: "Q1" }, { id: "big", name: "Big", backend: "llamacpp", preset: "Q4" }, { id: "big-cold", name: "Big cold", backend: "llamacpp", preset: "Q4", sampling: { temp: 0.2 } }], activeProfile: "small" };
  check("profiles live 1: with saved profiles, the one on the live preset is picked (the remembered one first when two share it)", activeProfileId(savedQ, vlist(savedQ), live("made-up-q4.gguf")) === "big" && activeProfileId({ ...savedQ, activeProfile: "big-cold" }, vlist(savedQ), live("made-up-q4.gguf")) === "big-cold", activeProfileId(savedQ, vlist(savedQ), live("made-up-q4.gguf")));
  const shared = [presetOf("A", "64k", {}), presetOf("B", "48k", {}), presetOf("C", "split", {})].map((p, i) => ({ ...p, model: i < 2 ? "Q:\\Models\\made-up-shared.gguf" : "Q:\\Models\\made-up-split-00001-of-00002.gguf", ctx: [65536, 49152, 32768][i] }));
  check("profiles live 1: two presets on one model file are told apart by the live context size; a split model matches by its first part or its plain name",
    livePresetKey(shared, live("made-up-shared.gguf", 65536)) === "A" && livePresetKey(shared, live("made-up-shared.gguf", 49152)) === "B" && livePresetKey(shared, live("made-up-shared.gguf", 0), ["B"]) === "B"
      && livePresetKey(shared, live("made-up-split-00001-of-00002.gguf")) === "C" && livePresetKey(shared, live("made-up-split.gguf")) === "C", "");
  const off = { ok: false, model: null };
  check("profiles offline 2: brain off -> the remembered activeProfile, else backend.preset, else the first preset; a model no preset names counts as off",
    activeProfileId({ ...s0, activeProfile: "preset:Q1" }, vlist(s0), off) === "preset:Q1" && activeProfileId({ ...s0, activeProfile: "" }, vlist(s0), off) === "preset:S0"
      && activeProfileId({ ...s0, activeProfile: "nobody" }, vlist(s0), off) === "preset:S0" && activeProfileId({ ...s0, activeProfile: "", backend: { ...s0.backend, preset: "" } }, vlist(s0), off) === "preset:Q4"
      && activeProfileId({ ...s0, activeProfile: "" }, vlist(s0), live("some-other-model.gguf")) === "preset:S0" && activeProfileId({ ...s0, activeProfile: "" }, vlist(s0), null) === "preset:S0",
    [activeProfileId({ ...s0, activeProfile: "preset:Q1" }, vlist(s0), off), activeProfileId({ ...s0, activeProfile: "" }, vlist(s0), off)].join());
  check("profiles offline 2: Ollama and other kinds still follow the settings' kind and model, not the llama.cpp presets", activeProfileId({ ...savedQ, profiles: [{ id: "olla", backend: "ollama", model: "m:8b" }], activeProfile: "", backend: { ...savedQ.backend, type: "ollama", model: "m:8b" } }, normalizeProfiles([{ id: "olla", backend: "ollama", model: "m:8b" }], []), live("made-up-q4.gguf")) === "olla", "");

  // ---- switch fix 3) and 4): the page's own staged-swap code, its scene() and the switch's click, on a made-up page ----
  const STAGED = cut(SCRIPT_BRAIN, "// ---- the staged swap ----", "// ---- end of the staged swap ----"), SCENE = cut(SCRIPT_CORE, "function scene() {", "\n}\n"), CLICK = cut(SCRIPT_CORE, '$("stopBrain").onclick = async () => {', "\n};\n");
  const LCD = cut(SCRIPT_CORE, "function lcdSet(a, b) {", "\n") + cut(SCRIPT_CORE, "function lcdPut(a, b) {", "\n");
  const mkPage = (profiles, active, { lampOn = true, fail = null } = {}) => {
    const els = {}, posts = [], said = [];
    const $ = (id) => els[id] ||= (() => { const cls = new Set(), attrs = {}; return { id, hidden: id === "brainPop", disabled: false, textContent: "", title: "", dataset: {}, style: { setProperty() {} }, focus() {},
      classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) },
      setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null), removeAttribute: (k) => { delete attrs[k]; } }; })();
    const t = (k, v) => k + (v && v.name ? ":" + v.name : "");
    const post = async (url, body) => { posts.push({ url, body, thrown: $("stopBrain").classList.contains("thrown"), held: $("stopBrain").disabled && $("lcd").getAttribute("aria-disabled") === "true", lcdSwapping: $("lcd").classList.contains("swapping"), tape: $("brkText").textContent, lcdWarm: $("lcd").classList.contains("warming"), lcdText: [$("lcd1").textContent, $("model").textContent] }); if (fail) throw new Error(fail); return { ok: true, profile: { id: body.id }, stoppedBrain: true, startedBrain: true }; };
    const document = { body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {} } } };
    const api = async () => { throw new Error("the made-up page has no other route"); };
    const env = new Function("$", "t", "post", "state", "poll", "brainPopClose", "api", "document", "PROFILES0", "active0", "brainOk0",
      "let PROFILES = PROFILES0, activeProf = active0, swapping = false, pendingSwap = null, swapErrUntil = 0, armT = null, cutAt = 0, bootAt = 0, brainOk = brainOk0, running = null, leadBusy = false, thread = null, brainLine = 'CODER', lcdLive = ['CODER  LIVE', 'made-up model 64k'], brainLoading = false, warmTarget = '', lcdDown = false;\n"
      + SCENE + "\n" + LCD + "\n" + STAGED + "\n" + CLICK + "\nscene();\nreturn { brainPick, scene, lcdSet, get pendingSwap() { return pendingSwap; }, get activeProf() { return activeProf; }, get bootAt() { return bootAt; }, get swapping() { return swapping; },"
      + " set brainOk(v) { brainOk = v; }, set brainLoading(v) { brainLoading = v; }, set cutAt(v) { cutAt = v; }, set bootAt(v) { bootAt = v; } };")(
      $, t, post, (x) => said.push(x), () => {}, () => { $("brainPop").hidden = true; }, api, document, profiles, active, lampOn);
    const opt = (id, disabled = false) => ({ dataset: { id }, getAttribute: (k) => (k === "aria-disabled" ? String(disabled) : null) });
    return { env, $, posts, said, opt };
  };
  const PRO = [{ id: "preset:Q4", name: "Q4 · Big", backend: "llamacpp", preset: "Q4", virtual: true }, { id: "preset:S0", name: "S0 · Scout", backend: "llamacpp", preset: "S0", virtual: true }];
  check("profiles staged 3: the made-up page has the real staged-swap code, scene() and the switch's click to run", STAGED.length > 500 && SCENE.length > 100 && CLICK.includes("if (pendingSwap) return throwSwap();"), "a piece was not found in SCRIPT_CORE");
  {
    const g = mkPage(PRO, "preset:S0"), b = g.$("stopBrain");
    g.env.brainPick(g.opt("preset:Q4"));
    const staged = g.env.pendingSwap && g.env.pendingSwap.id === "preset:Q4" && b.classList.contains("swap-armed") && !g.posts.length && g.$("brkText").textContent === "brain.swapArmed:Q4";
    const t0 = Date.now(); const done = await b.onclick(); const took = Date.now() - t0, sent = g.posts[0] || {};
    check("profiles staged 3: picking another profile only stages it (pendingSwap set, the switch armed 'Swap to Q4 — throw switch', no /api/brain/swap yet)", staged, JSON.stringify({ pending: g.env.pendingSwap, tape: g.$("brkText").textContent, posts: g.posts.length }));
    check("profiles staged 3: throwing the switch sends POST /api/brain/swap { id } once, with the blade down (.thrown), the switch and the LCD held, the tape saying 'Swapping to Q4…'",
      g.posts.length === 1 && sent.url === "/api/brain/swap" && sent.body.id === "preset:Q4" && sent.thrown === true && sent.held === true && sent.lcdSwapping === true && sent.tape === "brain.swapThrowing:Q4", JSON.stringify(g.posts));
    check("profiles staged 3: after the swap the blade is back up (no .thrown), nothing held, the new profile active, the lamp booting, the throw shown at least 350 ms",
      !b.classList.contains("thrown") && !b.classList.contains("swapping") && !b.classList.contains("swap-armed") && !b.disabled && g.$("lcd").getAttribute("aria-disabled") === null && !g.env.swapping && g.env.pendingSwap === null && g.env.activeProf === "preset:Q4" && g.env.bootAt > 0 && took >= 340 && !!done,
      JSON.stringify({ thrown: b.classList.contains("thrown"), disabled: b.disabled, active: g.env.activeProf, took }));
  }
  {
    const g = mkPage(PRO, "preset:S0", { lampOn: false });
    g.env.brainPick(g.opt("preset:Q4"));
    check("profiles staged 3: with the brain off the armed switch says 'Start Q4 — throw switch'", g.$("brkText").textContent === "brain.swapStart:Q4" && !g.posts.length, g.$("brkText").textContent);
  }
  {
    const g = mkPage(PRO, "preset:S0", { fail: "made-up refusal" }), b = g.$("stopBrain");
    g.env.brainPick(g.opt("preset:Q4")); await b.onclick();
    check("profiles staged 3: a failed swap lets the switch go (blade up, not held), says 'Swap failed' on the tape and the reason in the status line", g.posts.length === 1 && !b.classList.contains("thrown") && !b.classList.contains("swapping") && !b.disabled && g.$("brkText").textContent === "brain.swapFailedShort" && g.said.some((x) => /^brain\.swapFailed/.test(x)) && g.env.activeProf === "preset:S0" && g.env.pendingSwap === null,
      JSON.stringify({ tape: g.$("brkText").textContent, said: g.said }));
  }
  {
    const g = mkPage(PRO, "preset:S0"), b = g.$("stopBrain");
    g.env.brainPick(g.opt("preset:Q4")); g.env.brainPick(g.opt("preset:S0"));
    const canceled = g.env.pendingSwap === null && !b.classList.contains("swap-armed") && g.$("brkText").textContent === "brain.stop" && g.said.includes("brain.swapCanceled") && !g.posts.length;
    check("profiles staged 4: picking the active profile again cancels the staged swap (switch and tape back to 'Stop brain click twice', nothing sent)", canceled, JSON.stringify({ pending: g.env.pendingSwap, tape: g.$("brkText").textContent }));
    await b.onclick();
    check("profiles staged 4: with nothing staged the switch is the old two-click stop again (the first click only arms it: 'CLICK AGAIN TO CUT', nothing sent)", b.classList.contains("armed") && g.$("brkText").textContent === "brain.armed" && !g.posts.length, g.$("brkText").textContent);
    b.classList.remove("armed");
    const g2 = mkPage(PRO, "preset:S0");
    g2.env.brainPick(g2.opt("preset:Q4", true));
    check("profiles staged 4: a profile the list shows as unavailable (a task running, its preset gone) is never staged", g2.env.pendingSwap === null && !g2.$("stopBrain").classList.contains("swap-armed"), "");
  }

  // ---- switch feedback (Dec 5, 2026): the LCD says what is staged and when a brain is warming; the pulses honour reduced motion ----
  const lcdOf = (g) => [g.$("lcd1").textContent, g.$("model").textContent].join(" | "), cls = (g, c) => g.$("lcd").classList.contains(c);
  check("feedback: the made-up page has the real lcdSet / lcdPut (the LCD's live reading kept, then painted)", LCD.includes("function lcdSet(a, b) { lcdLive = [a, b]; lcdPaint(); }") && LCD.includes("function lcdPut(a, b) {") && STAGED.includes("function lcdPaint() {"), LCD.slice(0, 120));
  {
    const g = mkPage(PRO, "preset:S0"), live0 = lcdOf(g);
    g.env.brainPick(g.opt("preset:Q4"));
    const staged = lcdOf(g), on = cls(g, "staged");
    g.env.brainPick(g.opt("preset:S0"));
    check("feedback 1: staging Q4 adds .staged to #lcd and the LCD reads 'STAGED: Q4' / 'THROW SWITCH TO SWAP'; canceling takes .staged off and the live reading is back at once",
      live0 === "CODER  LIVE | made-up model 64k" && on && staged === "lcd.staged:Q4 | lcd.throwSwap" && !cls(g, "staged") && lcdOf(g) === live0, JSON.stringify({ live0, staged, on, after: lcdOf(g) }));
    const off = mkPage(PRO, "preset:S0", { lampOn: false });
    off.env.brainPick(off.opt("preset:Q4"));
    check("feedback 1: with the brain stopped the staged LCD says 'THROW SWITCH TO START'", cls(off, "staged") && lcdOf(off) === "lcd.staged:Q4 | lcd.throwStart", lcdOf(off));
  }
  {
    const g = mkPage(PRO, "preset:S0");
    g.env.brainPick(g.opt("preset:Q4")); await g.$("stopBrain").onclick();
    const sent = g.posts[0] || {}, afterSwap = { warm: cls(g, "warming"), staged: cls(g, "staged"), text: lcdOf(g) };
    g.env.brainOk = true; g.env.lcdSet("CODER  LIVE", "made-up Q4 model 64k"); g.env.scene();
    check("feedback 2: during the swap #lcd carries .warming and reads 'WARMING' / 'warming up Q4...' (staged gone); after it, still .warming while the new brain boots",
      sent.lcdWarm === true && sent.lcdText && sent.lcdText.join(" | ") === "CODER  lcd.warming | lcd.warmingTo:Q4" && afterSwap.warm && !afterSwap.staged && afterSwap.text === "CODER  lcd.warming | lcd.warmingTo:Q4", JSON.stringify({ sent: sent.lcdText, afterSwap }));
    check("feedback 2: .warming clears as soon as the brain answers (brain.ok), and the live reading shows", !cls(g, "warming") && lcdOf(g) === "CODER  LIVE | made-up Q4 model 64k", lcdOf(g));
  }
  {
    const g = mkPage(PRO, "preset:S0", { lampOn: false });
    const cold = cls(g, "warming");
    g.env.brainLoading = true; g.env.scene();
    const loading = { warm: cls(g, "warming"), text: lcdOf(g) };
    g.env.brainLoading = false; g.env.bootAt = Date.now(); g.env.scene();
    const booting = cls(g, "warming");
    g.env.brainOk = true; g.env.scene();
    const up = cls(g, "warming");
    g.env.brainOk = false; g.env.brainLoading = true; g.env.cutAt = Date.now(); g.env.scene();
    check("feedback 2: a brain that is off is not warming; brain.loading warms the LCD ('warming up...'), booting after a start does too, brain.ok or a cut ends it",
      !cold && loading.warm && loading.text === "CODER  lcd.warming | lcd.warmingUp" && booting && !up && !cls(g, "warming"), JSON.stringify({ cold, loading, booting, up }));
  }
  const pageCss = PAGE.slice(PAGE.indexOf("<style>"), PAGE.indexOf("</style>"));
  check("feedback 3: the warming backlight and the armed switch's glow move only opacity, smoothly (2 s and 1.6 s, ease-in-out; the glow .35 to 1), and reduced motion stops both in every look, keeping a clear steady highlight",
    /@keyframes lcdWarm\{0%,100%\{opacity:\.15\}50%\{opacity:\.85\}\}/.test(pageCss) && /@keyframes swapGlow\{0%,100%\{opacity:\.35\}50%\{opacity:1\}\}/.test(pageCss)
      && /\.lcd\.warming::after\{animation:lcdWarm 2s ease-in-out infinite\}/.test(pageCss) && /\.breaker\.swap-armed \.kglow\{animation:swapGlow 1\.6s ease-in-out infinite\}/.test(pageCss) && /:root:not\(\[data-theme=lab\]\) \.breaker\.swap-armed::after\{[^}]*animation:swapGlow 1\.6s ease-in-out infinite!important\}/.test(pageCss)
      && /\.breaker\.swap-armed \.kglow\{inset:-16% -80%;/.test(pageCss)
      && pageCss.includes("@media (prefers-reduced-motion:reduce){.lcd.warming::after{animation:none;opacity:.5}.breaker.swap-armed .kglow{animation:none;opacity:.85}:root:not([data-theme=lab]) .lcd.warming::after{animation:none!important;opacity:.7}:root:not([data-theme=lab]) .breaker.swap-armed::after{animation:none!important;opacity:.9}}")
      && pageCss.indexOf("@media (prefers-reduced-motion:reduce){.lcd.warming::after") > pageCss.indexOf(":root:not([data-theme=lab]) .breaker.swap-armed::after{content:")
      && /\.lcd\.staged::after\{opacity:\.9;/.test(pageCss) && !/\.lcd\.swapping \.lcdglass\{animation/.test(pageCss), "a pulse or its reduced-motion rule is missing");
  check("feedback 3: the clean looks get their two pulses only by name (the LCD's ::after and the armed switch's ring), never by lifting their no-animation rule for anything else",
    (pageCss.match(/animation:[a-zA-Z]+ [\d.]+s ease-in-out infinite!important/g) || []).length === 2 && /:root:not\(\[data-theme=lab\]\) \.breaker\.swap-armed\{position:relative\}/.test(pageCss), "");
  // the switch never fades: no rule anywhere on the page lowers the opacity of the switch, its housing or its tape while it is
  // thrown, disabled or swapping (the live blade .kimg.on is the one meant to go to 0 when thrown), the thrown blade (knife_off)
  // is shown at 1, and the two blade pictures cut over rather than blend
  const cssRules = [...pageCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const fades = cssRules.filter((r) => r.sel.split(",").some((x) => /\.breaker|#stopBrain/.test(x) && /\.swapping|:disabled|\.thrown/.test(x) && !/\.kimg\.on/.test(x)) && /(^|;)\s*opacity:\s*(0|0?\.\d+)\s*(;|$)/.test(r.body));
  check("switch opacity: #stopBrain stays fully opaque when thrown, disabled or swapping (opacity:1 on the switch, its housing .ks and its tape), and nothing on the page fades it in those states",
    pageCss.includes("#stopBrain,#stopBrain:disabled,#stopBrain.thrown,#stopBrain.swapping,#stopBrain:is(:disabled,.thrown,.swapping) .ks,#stopBrain:is(:disabled,.thrown,.swapping) .bv{opacity:1}") && !fades.length
      && /#stopBrain:disabled\{cursor:default\}/.test(pageCss) && /#stopBrain\.swapping\{cursor:progress\}/.test(pageCss), fades.map((r) => r.sel + "{" + r.body + "}").join(" | "));
  check("switch opacity: thrown, the painted knife_off blade shows at full opacity, and the blade pictures cut over (no crossfade that leaves both half see-through)",
    /\.breaker\.thrown \.kimg\.off,body\[data-lamp=off\] \.breaker:not\(\.armed\) \.kimg\.off\{opacity:1\}/.test(pageCss) && /\.kimg\{position:absolute;inset:0;background:center\/100% 100% no-repeat\}/.test(pageCss)
      && !cssRules.some((r) => /\.kimg/.test(r.sel) && /transition(-duration)?:\s*(opacity|[\d.]+s)/.test(r.body)), cssRules.filter((r) => /\.kimg/.test(r.sel)).map((r) => r.sel + "{" + r.body + "}").join(" | "));
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8").replace(/^\uFEFF/, "")), keys = ["lcd.staged", "lcd.throwSwap", "lcd.throwStart", "lcd.warmingTo"];
  const ph = (x) => (String(x).match(/\{\w+\}/g) || []).sort().join(), files = readdirSync(path.join(HERE, "locales")).filter((f) => f.endsWith(".json"));
  const lost = files.flatMap((f) => { const d = JSON.parse(readFileSync(path.join(HERE, "locales", f), "utf8").replace(/^\uFEFF/, "")); return keys.filter((k) => typeof d[k] !== "string" || !d[k] || ph(d[k]) !== ph(en[k])).map((k) => f + ":" + k); });
  check("feedback: the LCD's four new words are in all 13 language files with the same {placeholders} ('STAGED: {name}', 'THROW SWITCH TO SWAP' / 'TO START')", files.length === 13 && !lost.length && en["lcd.staged"] === "STAGED: {name}" && en["lcd.throwSwap"] === "THROW SWITCH TO SWAP" && en["lcd.throwStart"] === "THROW SWITCH TO START", lost.join(", "));

}

export { brainSwitchTests };
