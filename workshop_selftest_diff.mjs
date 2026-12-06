// workshop_selftest_diff.mjs — the self-test's part for visual diff cards (Pass B, Dec 5, 2026): the visualDiffs setting
// (default on, true/false only, saved and shown), <html data-vdiff>, the page's diff script run in a sandbox on made-up diffs
// (line numbers across hunks, +N / -M, the file name, escaping, a cut diff, a diff with no hunk, the Visual / Raw button), the
// card's styles, the Settings row and its words, and, for real, a fresh copy booted in a throwaway folder: PUT /api/config
// true -> false -> true and the page's data-vdiff following it. No brain, nothing of the app changed.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ConfigError, buildConfig } from "./workshop_config.mjs";
import { sanitized, saveConfig } from "./workshop_config_store.mjs";
import { PAGE, renderPage } from "./workshop_page.mjs";
import { SCRIPT_DIFF } from "./workshop_page_script_diff.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";
import { CSS_BENCH } from "./workshop_page_css_bench.mjs";
import { unifiedDiff } from "./workshop_helpers.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return f(); };
const KEYS = ["diff.visual", "diff.raw", "diff.toggleTip", "diff.added", "diff.removed", "set.visualDiffs", "set.visualDiffsNote"];
const MULTI = ["--- a/src/app.js", "+++ b/src/app.js", "@@ -1,3 +1,4 @@", " one", "-two", "+TWO", "+two-b", " three", "@@ -10,2 +11,3 @@ function x()", " ten", "+ten-b", " eleven", "\\ No newline at end of file"].join("\n");

// the page's own esc() and diffHtml() (from the core script), t() over en.json, and a document that only records listeners
function sandbox(en, vdiff) {
  const esc = (SCRIPT_CORE.match(/function esc\(s\) \{[^\n]*\}/) || [""])[0], diffHtml = (SCRIPT_CORE.match(/function diffHtml\(code\) \{\n[^\n]*\n\}/) || [""])[0];
  const listeners = [];
  const ctx = vm.createContext({ en, listeners, document: { documentElement: { dataset: vdiff === undefined ? {} : { vdiff } }, addEventListener: (type, fn) => listeners.push({ type, fn }) } });
  vm.runInContext(esc + "\n" + diffHtml + "\nfunction t(k, v) { let s = Object.prototype.hasOwnProperty.call(en, k) ? en[k] : k; if (v) s = s.replace(/\\{(\\w+)\\}/g, (m, n) => (v[n] != null ? String(v[n]) : m)); return s; }\n" + SCRIPT_DIFF, ctx);
  return { ctx, listeners, run: (code) => vm.runInContext(code, ctx), found: !!esc && !!diffHtml };
}

async function diffTests(check) {
  const en = JSON.parse(readFileSync(path.join(HERE, "locales", "en.json"), "utf8"));
  // ---- 1. the setting ----
  const cfgErr = (v) => { try { buildConfig({ visualDiffs: v }); return null; } catch (e) { return e instanceof ConfigError ? "refused" : e.message; } };
  check("settings: visualDiffs is on by default (an older file without it gets it on), takes true/false, and refuses anything else",
    buildConfig({}).visualDiffs === true && buildConfig({ visualDiffs: false }).visualDiffs === false && buildConfig({ visualDiffs: true }).visualDiffs === true
    && ["true", "false", 1, 0, "yes", {}, []].every((v) => cfgErr(v) === "refused") && sanitized(buildConfig({})).visualDiffs === true && sanitized(buildConfig({ visualDiffs: false })).visualDiffs === false, "");
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-vdiff-")), file = path.join(tmp, "workshop_config.json");
  try {
    const a = saveConfig({ visualDiffs: false }, { file, apply: false }), f1 = JSON.parse(readFileSync(file, "utf8"));
    let refused = false; try { saveConfig({ visualDiffs: "no" }, { file, apply: false }); } catch (e) { refused = e instanceof ConfigError; }
    const f2 = JSON.parse(readFileSync(file, "utf8")), b = saveConfig({ theme: "terminal" }, { file, apply: false }), c = saveConfig({ visualDiffs: true }, { file, apply: false });
    check("settings: a save writes visualDiffs as checked (false, then true), refuses \"no\" with nothing written, and keeps it through other changes",
      a.config.visualDiffs === false && f1.visualDiffs === false && refused && f2.visualDiffs === false && b.config.visualDiffs === false && c.config.visualDiffs === true && JSON.parse(readFileSync(file, "utf8")).visualDiffs === true, JSON.stringify(f2));
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // ---- 2. the page ----
  const on = renderPage({ token: "T" }), off = renderPage({ token: "T", visualDiffs: false }), odd = [null, 0, "0", "false", undefined].map((v) => renderPage({ token: "T", visualDiffs: v }));
  check("page: <html> carries data-vdiff=\"1\" (default and on) or \"0\" (only for false), so the first paint knows the choice",
    on.startsWith('<!doctype html><html lang="en" data-theme="lab" data-skin="" data-vdiff="1">') && off.startsWith('<!doctype html><html lang="en" data-theme="lab" data-skin="" data-vdiff="0">')
    && odd.every((p) => p.includes('data-vdiff="1">')) && !/__VDIFF__/.test(on + off) && PAGE.includes('data-vdiff="__VDIFF__">'), on.slice(0, 110));
  check("page: the diff script is in the one <script>, right before the deck's, and the deck's step hands its diff to renderDiffBlock",
    PAGE.includes(SCRIPT_DIFF) && PAGE.indexOf(SCRIPT_DIFF) < PAGE.indexOf(SCRIPT_DECK) && PAGE.indexOf(SCRIPT_DIFF) > PAGE.indexOf("<script") && /if \(s\.diff\) body \+= renderDiffBlock\(s\.diff\);/.test(SCRIPT_DECK)
    && !/<div class='k'>diff<\/div><pre class='diffpre'/.test(SCRIPT_DECK) && (PAGE.match(/<script\b/g) || []).length === 1, "");
  check("page: the diff script uses no inline handlers (one click listener on the document) and no outside address",
    !/\bon[a-z]+\s*=\s*['"]/i.test(SCRIPT_DIFF) && /document\.addEventListener\("click", /.test(SCRIPT_DIFF) && !/https?:\/\//.test(SCRIPT_DIFF), "");

  // ---- 3. the parser and the card, run for real in a sandbox ----
  const S = sandbox(en), V = (x) => JSON.parse(JSON.stringify(x));
  S.ctx.MULTI = MULTI;
  const p = V(S.run("parseDiff(MULTI)")), rows = p.rows.map((r) => `${r.k}:${r.o ?? ""}:${r.n ?? ""}`).join(" ");
  check("diff: the sandbox runs the page's own esc() and diffHtml() with the diff script", S.found && typeof S.run("renderDiffBlock") === "function", "");
  check("diff: two hunks: old and new line numbers count on from each @@ header (context both, - old only, + new only), +3 / -1, the file from +++ without b/",
    rows === "hunk:: ctx:1:1 del:2: add::2 add::3 ctx:3:4 hunk:: ctx:10:11 add::12 ctx:11:13 note::" && p.added === 3 && p.removed === 1 && p.hunks === 2 && p.file === "src/app.js"
    && p.rows[10].text === "\\ No newline at end of file" && p.rows[6].text === "@@ -10,2 +11,3 @@ function x()", rows);
  S.ctx.GONE = "--- a/old.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone";
  S.ctx.BARE = "@@ -5 +5 @@\n-x\n+y";
  S.ctx.TABS = "--- \"a/my file.md\"\t2026-12-05\n+++ \"b/my file.md\"\t2026-12-05\n@@ -1 +1 @@\n-a\n+b";
  const gone = V(S.run("parseDiff(GONE)")), bare = V(S.run("parseDiff(BARE)")), tabs = V(S.run("parseDiff(TABS)"));
  check("diff: the file name: +++ /dev/null falls back to --- (a/ stripped), quotes and a tab's date are dropped, no header at all gives \"diff\"",
    gone.file === "old.txt" && gone.removed === 1 && gone.rows[1].o === 1 && tabs.file === "my file.md" && bare.file === "diff" && bare.rows[1].o === 5 && bare.rows[2].n === 5, JSON.stringify([gone.file, tabs.file, bare.file]));
  const big = unifiedDiff(Array.from({ length: 700 }, (_, i) => "old " + i).join("\n"), Array.from({ length: 700 }, (_, i) => "new " + i).join("\n"), "big.txt");
  S.ctx.BIG = big.text;
  const bp = V(S.run("parseDiff(BIG)")), last = bp.rows[bp.rows.length - 1];
  check("diff: a diff the Lead cut at 600 lines (unifiedDiff's own '… (N more diff lines cut)') ends in a note row and is never counted as a line",
    /^… \(\d+ more diff lines cut\)$/.test(big.text.split("\n").pop()) && last.k === "note" && /more diff lines cut/.test(last.text) && bp.added + bp.removed === bp.rows.filter((r) => r.k === "add" || r.k === "del").length
    && bp.removed === 597 && bp.added === 0 && bp.file === "big.txt", JSON.stringify(last));
  S.ctx.CUT = MULTI.split("\n").slice(0, 6).join("\n") + "\n… (812 more characters cut)";
  const cp = V(S.run("parseDiff(CUT)"));
  check("diff: a diff cut mid-hunk (cut()'s '… (N more characters cut)') keeps its lines and shows the cut as a note", cp.rows.map((r) => r.k).join(",") === "hunk,ctx,del,add,note" && cp.added === 1 && cp.removed === 1, cp.rows.map((r) => r.k).join(","));

  const XSS = ["--- a/<img src=x onerror=alert(1)>&\"'.js", "+++ b/<script>alert(1)</script>&\"'.js", "@@ -1,2 +1,2 @@", "-<img src=x onerror=alert('y')> & \"q\"", "+<script>alert(\"x\")</script>", " a & b"].join("\n");
  S.ctx.XSS = XSS;
  const card = S.run("renderDiffBlock(XSS)"), stripped = card.replace(/<\/?(div|span|button|table|tbody|tr|td|pre)\b[^>]*>/g, "");
  check("diff: file names and code lines are escaped (<script>, <img onerror>, &, \" and ') in the card, its title and the raw view: no markup but the card's own",
    !/<script|<img/i.test(card) && !/[<>]/.test(stripped) && card.includes("&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;.js") && card.includes("title='&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;.js'")
    && card.includes("&lt;img src=x onerror=alert(&#39;y&#39;)&gt; &amp; &quot;q&quot;") && card.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;") && card.includes("a &amp; b"), card.slice(0, 200));
  const multiCard = S.run("renderDiffBlock(MULTI)");
  check("diff: the card (visual by default): header with the file, +3 and -1 badges, a Raw button; gutters with old/new numbers, hunk dividers; the raw view kept, hidden by its mode",
    multiCard.startsWith("<div class='vdiff' data-mode='visual'><div class='vdh'><span class='vdf' title='src/app.js'>src/app.js</span>") && multiCard.includes("<span class='vdb add' title='3 lines added'>+3</span>")
    && multiCard.includes("<span class='vdb del' title='1 lines removed'>-1</span>") && multiCard.includes("<button type='button' class='vdt' aria-pressed='false' title='" + en["diff.toggleTip"] + "'>Raw</button>")
    && multiCard.includes("<tr class='vc'><td class='lo'>10</td><td class='ln'>11</td><td class='sg'> </td><td class='cd'>ten</td></tr>") && multiCard.includes("<tr class='va'><td class='lo'></td><td class='ln'>12</td><td class='sg'>+</td><td class='cd'>ten-b</td></tr>")
    && multiCard.includes("<tr class='vd'><td class='lo'>2</td><td class='ln'></td><td class='sg'>-</td><td class='cd'>two</td></tr>") && (multiCard.match(/<tr class='vh'>/g) || []).length === 2
    && multiCard.includes("<pre class='diffpre vdr' style='white-space:pre'><span class='dl hdr'>--- a/src/app.js</span>"), multiCard.slice(0, 300));
  const plainOf = (raw) => "<div class='k'>diff</div><pre class='diffpre' style='white-space:pre'>" + S.run(`diffHtml(${JSON.stringify(raw)})`) + "</pre>";
  check("diff: with no @@ hunk (a message, a binary notice, nothing) the plain block is shown exactly as before, no card",
    ["Binary file changed (12 KB)", "", "just words\n<b>bold</b>"].every((raw) => { S.ctx.R = raw; return S.run("renderDiffBlock(R)") === plainOf(raw); }) && S.run("renderDiffBlock(null)") === plainOf(""), "");
  const Off = sandbox(en, "0"); Off.ctx.MULTI = MULTI;
  check("diff: with Visual diff cards off (data-vdiff=\"0\") a real diff is the classic plain block straight away, exactly as the deck drew it before",
    Off.run("renderDiffBlock(MULTI)") === "<div class='k'>diff</div><pre class='diffpre' style='white-space:pre'>" + Off.run("diffHtml(MULTI)") + "</pre>" && sandbox(en, "1").run(`renderDiffBlock(${JSON.stringify(MULTI)})`).startsWith("<div class='vdiff'"), "");
  // the button: one listener on the document flips only the clicked card, back and forth; other clicks do nothing
  const mk = () => { const c = { dataset: { mode: "visual" } }, b = { textContent: "Raw", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, closest: (s) => (s === ".vdiff" ? c : s === ".vdt" ? b : null) }; return { c, b }; };
  const one = mk(), two = mk(), click = S.listeners.filter((l) => l.type === "click");
  click.forEach((l) => l.fn({ target: one.b })); const afterOne = [one.c.dataset.mode, one.b.textContent, one.b.attrs["aria-pressed"], two.c.dataset.mode].join(",");
  click.forEach((l) => l.fn({ target: one.b })); const afterTwo = [one.c.dataset.mode, one.b.textContent, one.b.attrs["aria-pressed"]].join(",");
  let quiet = true; try { click.forEach((l) => { l.fn({ target: { closest: () => null } }); l.fn({ target: {} }); l.fn({ target: null }); }); } catch { quiet = false; }
  check("diff: one click listener on the document; Raw flips only that card to raw (button now says Visual, pressed), again flips it back; other clicks are ignored",
    click.length === 1 && afterOne === "raw,Visual,true,visual" && afterTwo === "visual,Raw,false" && quiet, `${afterOne} | ${afterTwo}`);

  // ---- 4. the card's look ----
  const vcss = CSS_BENCH.split("\n").filter((l) => /\.vd|vdin/.test(l)).join("\n");
  check("look: the card's styles use only the theme's colour names (no fixed colours, so every look and skin pack restyles it), its fade moves only opacity/transform, and raw/visual are switched by data-mode",
    vcss.length > 800 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(vcss) && /@keyframes vdin\{from\{opacity:0;transform:translateY\(3px\)\}to\{opacity:1;transform:none\}\}/.test(vcss)
    && /\.vdiff\[data-mode=visual\] \.vdr,\.vdiff\[data-mode=raw\] \.vdv\{display:none\}/.test(vcss) && /var\(--verdi\)/.test(vcss) && /var\(--ember\)/.test(vcss), (vcss.match(/#[0-9a-f]{3,8}\b|rgba?\(/i) || [""])[0]);

  // ---- 5. Settings and the words ----
  check("Settings: a Visual diff cards checkbox (#sVisualDiffs) right below the Skin pack row, with a note on line numbers, +/− counts and the Raw button",
    /id="sSkinRow">[\s\S]*?<\/div>\s*<div class="frow" id="sVisualDiffsRow"><label for="sVisualDiffs" data-i18n="set\.visualDiffs">Visual diff cards<\/label><input id="sVisualDiffs" type="checkbox"><span class="fnote" data-i18n="set\.visualDiffsNote">/.test(PAGE), "");
  check("Settings script: the box shows config.visualDiffs, the save sends it, and after saving <html data-vdiff> follows at once",
    /\$\("sVisualDiffs"\)\.checked = c\.visualDiffs !== false;/.test(SCRIPT_SETTINGS) && /setDraft\.visualDiffs = \$\("sVisualDiffs"\)\.checked;/.test(SCRIPT_SETTINGS) && /visualDiffs: d\.visualDiffs !== false,/.test(SCRIPT_SETTINGS)
    && /document\.documentElement\.dataset\.vdiff = j\.config\.visualDiffs === false \? "0" : "1";/.test(SCRIPT_SETTINGS), "");
  const loc = path.join(HERE, "locales"), files = readdirSync(loc).filter((f) => f.endsWith(".json")), lost = [], ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
  for (const f of files) { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); for (const k of KEYS) if (typeof d[k] !== "string" || !d[k].trim() || ph(d[k]) !== ph(en[k])) lost.push(`${f}:${k}`); }
  const asked = [...new Set([...SCRIPT_DIFF.matchAll(/(?<![\w.])t\(\s*(?:raw \? )?"([\w.]+)"/g), ...SCRIPT_DIFF.matchAll(/"(diff\.\w+)"/g)].map((m) => m[1]))].filter((k) => !(k in en));
  check(`words: all ${KEYS.length} diff.* / set.visualDiffs* words are in all ${files.length} language files with the same {placeholders}, and every one the diff script asks for exists`,
    files.length === 13 && !lost.length && !asked.length && en["diff.raw"] === "Raw" && en["diff.visual"] === "Visual", lost.concat(asked).join(", "));
  const kb = (f) => statSync(path.join(HERE, f)).size;
  check("sizes: the diff script, the deck and the bench styles at most 34 KB; workshop_page_script_core.mjs at most 30 KB",
    kb("workshop_page_script_diff.mjs") <= 34 * 1024 && kb("workshop_page_script_deck.mjs") <= 34 * 1024 && kb("workshop_page_css_bench.mjs") <= 34 * 1024 && kb("workshop_page_script_core.mjs") <= 30 * 1024,
    `${kb("workshop_page_script_diff.mjs")} ${kb("workshop_page_script_deck.mjs")} ${kb("workshop_page_script_core.mjs")}`);

  // ---- 6. for real: a fresh copy in a throwaway folder; PUT /api/config true -> false -> true ----
  const tmp2 = mkdtempSync(path.join(os.tmpdir(), "wl-vdiff-http-")), wdir = path.join(tmp2, "fresh", "Workshop");
  mkdirSync(path.join(wdir, "locales"), { recursive: true });
  for (const f of readdirSync(HERE)) if (/^workshop_.*\.mjs$|^launch_workshop_brain\.cjs$/.test(f)) copyFileSync(path.join(HERE, f), path.join(wdir, f));
  copyFileSync(path.join(HERE, "locales", "en.json"), path.join(wdir, "locales", "en.json"));
  writeFileSync(path.join(wdir, "workshop_config.json"), JSON.stringify({ workspaceName: "Diff Test" }, null, 2));     // an older file: no visualDiffs
  const port = await new Promise((res) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  const child = spawn(process.execPath, [path.join(wdir, "workshop_lead.mjs"), `--port=${port}`], { cwd: path.join(tmp2, "fresh"), windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const up = await until(() => /is open on http:\/\/127\.0\.0\.1:\d+/.test(log) || child.exitCode !== null, 15000);
  const R = { vd: [], put: [], file: [], cfg: [] };
  const vdOf = (h) => (String(h).match(/<html [^>]*data-vdiff="(\d)"/) || [])[1];
  try {
    if (up && child.exitCode === null) {
      const base = `http://127.0.0.1:${port}`, html0 = await (await fetch(`${base}/`)).text(), token = (html0.match(/const TOKEN = "([0-9a-f]{48})"/) || [])[1], hd = { "x-lead-token": token, "Content-Type": "application/json" };
      R.vd.push(vdOf(html0)); R.cfg.push((await (await fetch(`${base}/api/config`, { headers: hd })).json()).config?.visualDiffs);
      for (const v of [false, "off", true]) {
        const r = await fetch(`${base}/api/config`, { method: "PUT", headers: hd, body: JSON.stringify({ patch: { visualDiffs: v } }) });
        R.put.push(r.status); R.cfg.push((await r.json()).config?.visualDiffs);
        R.file.push(JSON.parse(readFileSync(path.join(wdir, "workshop_config.json"), "utf8")).visualDiffs);
        R.vd.push(vdOf(await (await fetch(`${base}/`)).text()));
      }
    }
  } catch (e) { log += `\n(fetch: ${e.message})`; }
  finally { try { child.kill(); } catch {} }
  await until(() => child.exitCode !== null || child.signalCode !== null, 3000);
  check("over HTTP: an older settings file starts with visual diffs on (data-vdiff=\"1\"); PUT visualDiffs false -> 200 and data-vdiff=\"0\"; \"off\" -> 400, nothing changed; true -> back to \"1\"",
    JSON.stringify(R.vd) === '["1","0","0","1"]' && JSON.stringify(R.put) === "[200,400,200]" && JSON.stringify(R.file) === "[false,false,true]" && R.cfg[0] === true && R.cfg[1] === false && R.cfg[3] === true,
    `${JSON.stringify(R)} ${log.slice(-300)}`);
  rmSync(tmp2, { recursive: true, force: true });
}

export { diffTests };
