// workshop_selftest_pass5a.mjs — 16. the self-test, part 16 (Pass 5A, Nov 21, 2026): the card wheel off the shelf, in the
// bench's lower-right gutter and mirrored (a Cards drawer where it has no room); the narrow-window shelf drawer; the Custom
// look (six #RRGGBB colours checked on the server, WCAG contrast for the words on the accent colour, copy / import); and
// Delete in the Library (strict thread ids, the files moved into <archive>\deleted-threads, a folder the tools can't open).
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PAL, SCRIPT_PALETTE_KIT, paletteKit } from "./workshop_palette.mjs";
import { ConfigError, THEMES as CONFIG_THEMES, buildConfig } from "./workshop_config.mjs";
import { THEMES, THEME_IDS, CSS_THEMES } from "./workshop_themes.mjs";
import { PAGE, renderPage } from "./workshop_page.mjs";
import { CSS_SHELF } from "./workshop_page_css_shelf.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_SHELF } from "./workshop_page_script_shelf.mjs";   // the Library's code moved here on Nov 23, 2026
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";
import { SCRIPT_PALETTE } from "./workshop_page_script_palette.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { DELETED_THREADS, deleteThread, listThreads } from "./workshop_threads.mjs";
import { ARCHIVE, SESSIONS } from "./workshop_consts.mjs";
import { fenceOk } from "./workshop_fence.mjs";
import { runTool } from "./workshop_tools_more.mjs";
import { cssRules } from "./workshop_selftest_looks.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOOD = { bg: "#101820", surface: "#18232E", text: "#e8eef3", accent: "#f2aa4c", line: "#2e3d4c", ok: "#5fd39a" };
// every one must be refused: words, short hex, rgb(), url(), a way out of the rule, a missing or an extra colour, not an object
const BAD = [{ ...GOOD, bg: "red" }, { ...GOOD, bg: "#fff" }, { ...GOOD, bg: "#12345g" }, { ...GOOD, surface: "rgb(1,2,3)" }, { ...GOOD, text: "url(x)" },
  { ...GOOD, accent: "#123456;}body{display:none" }, { ...GOOD, line: "#123456 " }, { ...GOOD, ok: "</style><script>" }, { ...GOOD, ok: 1193046 },
  (({ ok, ...rest }) => rest)(GOOD), { ...GOOD, extra: "#000000" }, [GOOD.bg], "not json", null];
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return f(); };

async function pass5aTests(check) {
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  const markup = PAGE.slice(PAGE.indexOf('<body class="fresh"'), PAGE.indexOf("<script>"));
  const shelf = cssRules(CSS_SHELF), body = (sel) => shelf.filter((r) => r.sel === sel).map((r) => r.body).join(";");

  // ---- 1. the card wheel: off the shelf, in the bench's lower-right gutter, mirrored, a Cards drawer where there is no room ----
  const side = markup.slice(markup.indexOf('<aside id="side"'), markup.indexOf("</aside>")), mainM = markup.slice(markup.indexOf("<main>"), markup.indexOf("</main>"));
  check("card wheel: moved out of the bookshelf (the top plank keeps only the magnifying glass) into the bench, after the message box",
    !/roloBtn|roloimg/.test(side) && /id="magBtn"/.test(side) && /<\/div>\s*<button type="button" class="rolo" id="roloBtn"[^>]*><i class="roloimg"><\/i><\/button>\s*$/.test(mainM.trim())
    && mainM.indexOf('id="roloBtn"') > mainM.indexOf('class="dockwrap"') && (PAGE.match(/id="roloBtn"/g) || []).length === 1, "");
  check("card wheel: anchored to the lower-right corner, centred under the knife switch's column (the bulb and Stop brain above it), sized from the switch",
    /right:calc\(12px \+ \(var\(--kw\) - var\(--rw\)\)\/2\)/.test(body(".rolo")) && /bottom:18px/.test(body(".rolo")) && /width:var\(--rw\)/.test(body(".rolo")) && !/left:/.test(body(".rolo"))
    && /--rw:clamp\(56px,var\(--kw\),120px\)/.test(body("main")), body(".rolo"));
  check("card wheel: mirrored (scaleX(-1)) on its picture only, also while hovered, focused or pressed; the button (hit area, tooltip) is never flipped",
    /transform:scaleX\(-1\)/.test(body(".roloimg")) && /transform:scaleX\(-1\) translateY\(-1px\) scale\(1\.04\)/.test(body(".rolo:hover .roloimg,.rolo:focus-visible .roloimg"))
    && /transform:scaleX\(-1\)/.test(body(".rolo:active .roloimg")) && !/scaleX/.test(body(".rolo") + body(".mag,.rolo")) && /title="Prompt cards/.test(mainM), "");
  check("card wheel: the message box keeps clear of it above 1024px (the gutter is reserved, fresh bench and open thread alike)",
    /@media \(min-width:1025px\)\{\s*:root\[data-theme=lab\] body\.fresh \.dockwrap\{padding-inline:max\(32px,var\(--wgut\)\)\}\s*:root\[data-theme=lab\] body:not\(\.fresh\) \.dockwrap\{padding-right:max\(var\(--padr\),var\(--wgut\)\)\}\s*:root\[data-theme=lab\] \.cardsdwr\{display:none\}/.test(CSS_SHELF)
    && /--wgut:calc\(12px \+ \(var\(--kw\) \+ var\(--rw\)\)\/2 \+ 14px\)/.test(body("main")), "");
  check("card wheel: at 1024px and narrower it steps aside and a Cards drawer beside Library opens the same deck (also the clean looks' way in); focus goes back to whichever opened it",
    /@media \(max-width:1024px\)\{:root\[data-theme=lab\] \.rolo\{display:none\}\}/.test(CSS_SHELF) && /id="libBtn"[^\n]*\n\s*<button id="cardsBtn" type="button" class="dwr cardsdwr" aria-haspopup="dialog"[^>]*><span class="dlabel" data-i18n="rolo\.short">Cards<\/span><\/button>/.test(markup)
    && /\$\("roloBtn"\)\.onclick = \$\("cardsBtn"\)\.onclick = \(e\) => \{ e\.stopPropagation\(\); deckFrom = e\.currentTarget; openDeck\(\); \};/.test(SCRIPT_DECK)
    && /\(deckFrom && deckFrom\.offsetParent \? deckFrom : \$\("task"\)\)\.focus\(\)/.test(SCRIPT_DECK) && /:root:not\(\[data-theme=lab\]\) \.rolo\{display:none\}/.test(CSS_THEMES)
    && !/:is\(\.mag,\.rolo\)/.test(CSS_THEMES) && en["rolo.short"] === "Cards", "");

  // ---- 2. narrow windows: no sideways nudge, the shelf as a drawer ----
  check("layout: the knife switch's glow and the bulb's halo are clipped at the right edge (.plate, main overflow-x:clip), so the page can't be nudged sideways",
    shelf.some((r) => r.sel === ".plate,main" && /overflow-x:clip/.test(r.body)), "");
  check("layout: at 860px and narrower the shelf starts closed, closes when the window narrows, after a thread is opened from it and on a click on the dimmed bench; none of that overwrites the wide window's choice",
    /const NARROW = matchMedia\("\(max-width:860px\)"\);/.test(SCRIPT_CORE) && /function setSide\(open, keep\) \{[^\n]*if \(!keep\) LS\.set\("wl\.side"/.test(SCRIPT_CORE)
    && /setSide\(!NARROW\.matches && LS\.get\("wl\.side", "1"\) === "1", true\);/.test(SCRIPT_CORE) && /\$\("sideBtn"\)\.onclick = \(\) => setSide\(document\.body\.classList\.contains\("collapsed"\), NARROW\.matches\);/.test(SCRIPT_CORE)
    && /NARROW\.addEventListener\("change", \(e\) => setSide\(!e\.matches && LS\.get\("wl\.side", "1"\) === "1", true\)\);/.test(SCRIPT_DECK)
    && /if \(NARROW\.matches\) setSide\(false, true\);/.test(SCRIPT_DECK) && !/setSide\(false\);/.test(SCRIPT_DECK + SCRIPT_CORE)
    && /@media \(max-width:860px\)\{body:not\(\.collapsed\) main::after\{content:"";position:absolute;inset:0;z-index:30;background:rgba\(0,0,0,\.45\)\}\}/.test(CSS_SHELF), "");

  // ---- 3. the Custom look: the colour maths ----
  const r2 = (x) => Math.round(x * 100) / 100;
  check("palette: WCAG contrast is right (black/white 21:1, #777777 on white 4.48:1, a colour with itself 1:1; luminance 0 and 1)",
    r2(PAL.contrast("#000000", "#ffffff")) === 21 && r2(PAL.contrast("#777777", "#ffffff")) === 4.48 && PAL.contrast("#2d5b88", "#2d5b88") === 1 && PAL.lum("#000000") === 0 && PAL.lum("#ffffff") === 1,
    [PAL.contrast("#000000", "#ffffff"), PAL.contrast("#777777", "#ffffff")].join(" "));
  // every grey from black to white and 4,096 colours across the cube: the better of black and white always reaches 4.5:1
  const accents = [];
  for (let v = 0; v < 256; v++) accents.push("#" + v.toString(16).padStart(2, "0").repeat(3));
  for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) accents.push("#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join(""));
  const worst = Math.min(...accents.map((a) => PAL.contrast(a, PAL.onColor(a))));
  check(`palette: the words on the accent colour are pure black or white, whichever reads better (yellow → black, deep blue → white); over ${accents.length} accents the worst is still at least 4.5:1`,
    PAL.onColor("#ffee00") === "#000000" && PAL.onColor("#2d5b88") === "#ffffff" && accents.every((a) => PAL.contrast(a, PAL.onColor(a)) >= Math.max(PAL.contrast(a, "#ffffff"), PAL.contrast(a, "#000000"))) && worst >= 4.5,
    `worst ${worst.toFixed(2)}`);
  let refused = 0, firstLeak = "";
  for (const b of BAD) { try { PAL.check(b); if (!firstLeak) firstLeak = JSON.stringify(b); } catch { refused++; } }
  const okP = PAL.check(GOOD);
  check(`palette: only strict #RRGGBB passes; all ${BAD.length} bad palettes (words, #fff, rgb(), url(), "…;}", "</style>", a number, a missing or extra colour, a list, text) are refused`,
    refused === BAD.length && okP.surface === "#18232e" && Object.keys(okP).join() === PAL.KEYS.join() && PAL.KEYS.join() === "bg,surface,text,accent,line,ok", firstLeak);
  const css = PAL.css(GOOD);
  check("palette: the one CSS rule made from it holds only #rrggbb values, two fixed rgba() shadows and fixed words (nothing typed by anyone reaches it)",
    /^:root\[data-theme=custom\]\{(--c-[a-z0-9-]+:(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,\.\d+\));)+--serif:var\(--sans\);color-scheme:(dark|light)\}$/.test(css) && PAL.vars(okP).length === 16
    && /--c-on-accent:#000000/.test(css) && /color-scheme:dark/.test(css) && /color-scheme:light/.test(PAL.css(PAL.PRESETS["clean-light"])), css.slice(0, 120));
  const pageKit = new Function(SCRIPT_PALETTE_KIT + "\nreturn PAL;")();
  check("palette: the page runs the very same code as the server (its source is put into the page script; same results), with no backticks or ${ in it",
    PAGE.includes(SCRIPT_PALETTE_KIT) && !/[`]|\$\{/.test(paletteKit.toString()) && Object.keys(PAL.PRESETS).every((k) => pageKit.css(PAL.PRESETS[k]) === PAL.css(PAL.PRESETS[k]))
    && pageKit.css(GOOD) === css && JSON.stringify(pageKit.report(GOOD)) === JSON.stringify(PAL.report(GOOD)), "");
  check("palette: 'Start from…' offers every built-in look's own colours (lab, clean-dark, clean-light, terminal), each a valid palette",
    Object.keys(PAL.PRESETS).join() === "lab,clean-dark,clean-light,terminal" && Object.values(PAL.PRESETS).every((p) => { try { return JSON.stringify(PAL.check(p)) === JSON.stringify(p); } catch { return false; } }), "");

  // ---- 4. the Custom look: settings, page, builder ----
  const cfgOf = (o) => { try { return buildConfig(o, "/home/me/vitreum/Workshop"); } catch (e) { return e; } };
  const dflt = cfgOf({}), withC = cfgOf({ theme: "custom", customPalette: GOOD });
  const badCfg = BAD.filter((b) => b !== null).map((b) => cfgOf({ customPalette: b }));
  check("settings: 'custom' is a look in both lists; customPalette defaults to the Obsidian Bench colours, is kept lower-case, and every bad one stops with a reason (ConfigError → 400 from PUT /api/config)",
    CONFIG_THEMES.includes("custom") && THEME_IDS.includes("custom") && THEMES.find((x) => x.id === "custom")?.nameKey === "theme.custom"
    && JSON.stringify(dflt.customPalette) === JSON.stringify(PAL.PRESETS["clean-dark"]) && withC.theme === "custom" && withC.customPalette.surface === "#18232e"
    && badCfg.every((e) => e instanceof ConfigError && /customPalette/.test(e.message)) && cfgOf({ customPalette: null }) instanceof ConfigError === false, badCfg.find((e) => !(e instanceof ConfigError)) ? "one was accepted" : "");
  const pg = renderPage({ token: "x".repeat(48), theme: "custom", palette: GOOD }), pgBad = renderPage({ token: "x".repeat(48), theme: "custom", palette: { ...GOOD, bg: "red;}</style><script>alert(1)</script>" } });
  check("page: sent with data-theme=\"custom\" and the palette's rule in <style id=palCss>; a palette that fails the check puts nothing there (no way out of the <style>)",
    /<html lang="en" data-theme="custom" data-skin="" data-vdiff="1">/.test(pg) && pg.includes('</style><style id="palCss">' + css + '</style><style id="skinCss"></style></head>') && pgBad.includes('<style id="palCss"></style>') && !/alert\(1\)/.test(pgBad)
    && renderPage({ token: "x".repeat(48), theme: "lab" }).includes('<style id="palCss"></style>'), "");
  check("builder: in Settings and in step 1 of the wizard a Custom card; picking it shows six swatches (picker + #RRGGBB box each), 'Start from…', the contrast line, Copy palette and Import palette",
    /id="sPalRow" hidden><span class="flabel" data-i18n="pal\.title">Custom colours<\/span><div class="palbox" id="sPal"><\/div>/.test(PAGE) && /id="wPalRow" hidden><span class="flabel" data-i18n="pal\.title">Custom colours<\/span><div class="palbox" id="wPal"><\/div>/.test(PAGE)
    && /const LOOKS = \["lab", "clean-dark", "clean-light", "terminal", "custom"\];/.test(SCRIPT_SETTINGS) && /palBuild\(\$\("sPal"\), \(\) => setDraft\.customPalette/.test(SCRIPT_SETTINGS) && /palBuild\(\$\("wPal"\), \(\) => wiz\.d\.customPalette/.test(SCRIPT_WIZARD)
    && /type='color' data-k='/.test(SCRIPT_PALETTE) && /class='palhex' data-h='/.test(SCRIPT_PALETTE) && /data-p='from'/.test(SCRIPT_PALETTE) && /data-p='copy'/.test(SCRIPT_PALETTE) && /data-p='import'/.test(SCRIPT_PALETTE)
    && /PAL\.check\(imp\.querySelector\("textarea"\)\.value\.trim\(\)\)/.test(SCRIPT_PALETTE) && /copyText\(JSON\.stringify\(get\(\)\)\)/.test(SCRIPT_PALETTE)
    && ["pal.bg", "pal.surface", "pal.text", "pal.accent", "pal.line", "pal.ok"].map((k) => en[k]).join("|") === "Background|Surface / Panel|Primary text|Accent|Border / Muted|Success / Live", "");
  check("builder: every change shows at once (<style id=palCss> rewritten from checked colours); a #RRGGBB box that isn't one is marked and ignored; Cancel / closing the wizard puts the saved colours back; the palette is sent only when it changed",
    /\$\("palCss"\)\.textContent = css;/.test(SCRIPT_PALETTE) && /good = \/\^#\[0-9a-fA-F\]\{6\}\$\/\.test\(v\); el\.classList\.toggle\("bad", !good\);/.test(SCRIPT_PALETTE)
    && /if \(revert && SET\) \{ applyTheme\(SET\.config\.theme\); palPreview\(SET\.config\.customPalette\); \}/.test(SCRIPT_SETTINGS) && /applyTheme\(SET\.config\.theme\); palPreview\(SET\.config\.customPalette\);/.test(SCRIPT_WIZARD)
    && /\.\.\.\(palSame\(d\.customPalette, SET\.config\.customPalette\) \? \{\} : \{ customPalette: d\.customPalette \}\)/.test(SCRIPT_SETTINGS) && /if \(!palSame\(d\.customPalette, SET\.config\.customPalette\)\) patch\.customPalette = d\.customPalette;/.test(SCRIPT_WIZARD), "");

  // ---- 5. Delete in the Library ----
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl5a-")), sess = path.join(tmp, "Sessions"), bin = path.join(tmp, "Archive", "deleted-threads");
  mkdirSync(sess, { recursive: true });
  const mk = (id, up) => writeFileSync(path.join(sess, `${id}.json`), JSON.stringify({ v: 2, id, title: id, created: up, updated: up, turns: [{ n: 1, task: id, report: "", mode: "inspect", status: "done" }] }));
  mk("t-old", "2026-11-01T00:00:00Z"); mk("t-new", "2026-11-20T00:00:00Z"); writeFileSync(path.join(sess, "t-new.record.jsonl"), "{}\n"); writeFileSync(path.join(tmp, "outside.json"), "{}");
  const errs = []; for (const bad of ["../outside", "..\\outside", "a/b", "a\\b", "", "t-new.json", " t-new", "t-new\n", null, 12, "%2e%2e"]) { try { deleteThread(bad, sess, bin); errs.push("moved " + bad); } catch (e) { errs.push(/not a thread id/.test(e.message) ? "ok" : e.message); } }
  const moved = deleteThread("t-new", sess, bin), left = listThreads(sess).map((x) => x.id);
  mk("t-new", "2026-11-21T00:00:00Z"); const moved2 = deleteThread("t-new", sess, bin);
  let missing = false; try { deleteThread("t-missing", sess, bin); } catch { missing = true; }
  check("delete: ids are letters, digits, _ and - only (../, ..\\, a/b, \"\", t-new.json, spaces, newlines, numbers all refused before any file is touched)",
    errs.every((x) => x === "ok") && existsSync(path.join(tmp, "outside.json")), errs.filter((x) => x !== "ok").join("; "));
  check("delete: the thread and its word-for-word record move into <archive>\\deleted-threads (nothing erased; a second one of the same name gets -2), and it leaves the list",
    moved === path.join(bin, "t-new.json") && existsSync(moved) && existsSync(path.join(bin, "t-new.record.jsonl")) && !existsSync(path.join(sess, "t-new.json")) && !existsSync(path.join(sess, "t-new.record.jsonl"))
    && moved2 === path.join(bin, "t-new-2.json") && existsSync(moved2) && left.join() === "t-old" && missing && readdirSync(bin).length === 3, readdirSync(bin).join(" "));
  const other = path.join(tmp, "Other"); mkdirSync(other); writeFileSync(path.join(other, "t-x.json"), "{}");
  const dflt2 = deleteThread("t-x", other);
  check("delete: only the real Sessions folder empties into the real archive (<archive>\\deleted-threads); any other folder (a test's) keeps its own Deleted\\ beside it",
    dflt2 === path.join(other, "Deleted", "t-x.json") && DELETED_THREADS.toLowerCase() === (ARCHIVE + "\\deleted-threads").toLowerCase()
    && /return json\(200, \{ movedTo: deleteThread\(b\.id\) \}\);/.test(readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8")) && SESSIONS.length > 0, dflt2);
  rmSync(tmp, { recursive: true, force: true });
  const H = (p) => "D:\\Demo\\" + p, tctx = { mode: "build", allowDesk: true, archives: [], changed: new Set(), steps: [], tests: [] };
  const rf = await runTool("read_file", { path: H("Archive\\deleted-threads\\t-new.record.jsonl") }, tctx), sc = await runTool("search_code", { pattern: "x", folder: H("Archive\\deleted-threads") }, tctx);
  check("fence: <archive>\\deleted-threads is closed to the tools like Sessions (read_file, search_code, and list_files/search skip it), even with the Desk open; the dated backup folders stay open",
    !fenceOk(H("Archive\\deleted-threads")) && !fenceOk(H("Archive\\Deleted-Threads\\x.json")) && !fenceOk(H("Archive\\deleted-threads\\x.json"), { allowDesk: true }) && fenceOk(H("Archive\\2026-11-21-pass5a-ui-polish\\x.mjs"))
    && fenceOk(H("Archive\\deleted-threads-notes.md")) && rf.blocked === true && /deleted-threads holds deleted Workshop threads/.test(rf.content) && sc.blocked === true, rf.content);
  check("delete (page): Delete? [Yes, delete] [Cancel] with Cancel focused, naming the folder; after a delete the shelf and the Library refresh at once, and if the open thread went, the newest one left opens (or a clear bench)",
    /box\.querySelector\("\[data-a=cancel\]"\)\.focus\(\);/.test(SCRIPT_SHELF) && /t\("lib\.delSure", \{ where: I18N\.vars\.deletedThreads \}\)/.test(SCRIPT_SHELF)
    && /const was = !!thread && thread\.id === th\.id;/.test(SCRIPT_SHELF) && /threads = threads\.filter\(\(x\) => x\.id !== th\.id\); renderList\(\);/.test(SCRIPT_SHELF)
    && /await loadThreads\(\); if \(was\) \{ if \(threads\[0\]\) openThread\(threads\[0\]\.id\); else newTask\(\); \}/.test(SCRIPT_SHELF)
    && en["lib.delYes"] === "Yes, delete" && en["lib.delNo"] === "Cancel" && /\{where\}/.test(en["lib.delSure"]) && /deletedThreads: DELETED_THREADS,/.test(readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8")), "");

  // ---- 6. for real: a fresh copy, booted in a throwaway folder: the palette over HTTP, and Delete's id check over HTTP ----
  const tmp2 = mkdtempSync(path.join(os.tmpdir(), "wl5b-")), wdir = path.join(tmp2, "fresh", "Workshop");
  mkdirSync(path.join(wdir, "locales"), { recursive: true });
  for (const f of readdirSync(HERE)) if (/^workshop_.*\.mjs$|^launch_workshop_brain\.cjs$/.test(f)) copyFileSync(path.join(HERE, f), path.join(wdir, f));
  copyFileSync(path.join(HERE, "locales", "en.json"), path.join(wdir, "locales", "en.json"));
  const port = await new Promise((res) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  const child = spawn(process.execPath, [path.join(wdir, "workshop_lead.mjs"), `--port=${port}`], { cwd: path.join(tmp2, "fresh"), windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const up = await until(() => /is open on http:\/\/127\.0\.0\.1:\d+/.test(log) || child.exitCode !== null, 15000);
  const put = [], del = []; let saved = null, html = "";
  try {
    if (up && child.exitCode === null) {
      const token = ((await (await fetch(`http://127.0.0.1:${port}/`)).text()).match(/const TOKEN = "([0-9a-f]{48})"/) || [])[1], hd = { "x-lead-token": token, "Content-Type": "application/json" };
      for (const b of BAD.filter((x) => x !== null)) put.push((await fetch(`http://127.0.0.1:${port}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { customPalette: b } }) })).status);
      const noneYet = !existsSync(path.join(wdir, "workshop_config.json"));
      const ok = await fetch(`http://127.0.0.1:${port}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { theme: "custom", customPalette: GOOD } }) });
      saved = { status: ok.status, noneYet, file: existsSync(path.join(wdir, "workshop_config.json")) ? JSON.parse(readFileSync(path.join(wdir, "workshop_config.json"), "utf8")) : null };
      html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
      for (const id of ["../workshop_config", "..\\..\\x", "a/b", "", "x.json", 7]) del.push((await fetch(`http://127.0.0.1:${port}/api/session/delete`, { method: "POST", headers: hd, body: JSON.stringify({ id }) })).status);
    }
  } catch (e) { log += `\n(fetch: ${e.message})`; }
  finally { try { child.kill(); } catch {} }
  check(`palette over HTTP: every bad palette is refused with 400 and nothing is written; a good one is saved (lower-case) and the next page is sent in the Custom look with its colours`,
    put.length === BAD.length - 1 && put.every((s) => s === 400) && saved?.noneYet === true && saved?.status === 200 && saved?.file?.theme === "custom" && saved?.file?.customPalette?.surface === "#18232e"
    && /data-theme="custom"/.test(html) && html.includes('<style id="palCss">' + css + "</style>"), `${put.join(",")} ${JSON.stringify(saved && { s: saved.status, n: saved.noneYet, t: saved.file?.theme, p: saved.file?.customPalette })} ${(html.match(/data-theme="[^"]*"|<style id="palCss">[^<]{0,60}/g) || []).join(" ")} ${log.slice(-200)}`);
  check("delete over HTTP: /api/session/delete refuses every id that is not letters, digits, _ and - with 400 (../, ..\\, a/b, empty, x.json, a number)",
    del.length === 6 && del.every((s) => s === 400) && existsSync(path.join(wdir, "workshop_config.json")), del.join(","));
  await until(() => child.exitCode !== null || child.signalCode !== null, 3000);
  rmSync(tmp2, { recursive: true, force: true });
}

export { pass5aTests };
