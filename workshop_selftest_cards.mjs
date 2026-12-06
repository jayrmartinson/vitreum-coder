// workshop_selftest_cards.mjs — 11. the self-test, part 5 (Nov 20, 2026): the prompt cards on disk (the store, the route,
// and the page's own deck code run against the store) and the languages. Throwaway folders only; no brain.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import { Readable } from "node:stream";
import { MAX_BODY, backupOf, cardsApi, readCapped } from "./workshop_cards.mjs";
import { LOCALE, listLocales, loadLocale, readLocale, safeJson, tr } from "./workshop_i18n.mjs";
import { I18N_SLOT, PAGE, renderPage } from "./workshop_page.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { startServer } from "./workshop_server.mjs";
import { APP_DIR } from "./workshop_config.mjs";
import { THEMES } from "./workshop_themes.mjs";

async function cardsTests(check) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-cards-"));
  try {
    const file = path.join(dir, "prompt_cards.json"), bak = backupOf(file), read = () => (existsSync(file) ? readFileSync(file, "utf8") : null);
    const readBak = () => (existsSync(bak) ? readFileSync(bak, "utf8") : null);
    const put = (body) => cardsApi("PUT", typeof body === "string" ? body : JSON.stringify(body), file);
    // ---- the store ----
    const g0 = cardsApi("GET", "", file);
    check("cards: no file yet -> exists: false", g0.status === 200 && g0.body.exists === false && Array.isArray(g0.body.cards) && !g0.body.cards.length, JSON.stringify(g0));
    const p1 = put({ cards: [{ t: "One", x: "first card" }, { t: "Two", x: "second card", html: "<b>", extra: 1 }], importOnly: true });
    const f1 = read(), j1 = JSON.parse(f1 || "{}");
    check("cards: the first import makes the file (version 1), drops unknown fields, leaves no .tmp and no backup", p1.status === 200 && j1.version === 1 && j1.cards.length === 2
      && JSON.stringify(j1.cards[1]) === '{"t":"Two","x":"second card"}' && !existsSync(file + ".tmp") && !existsSync(bak), JSON.stringify(p1));
    const p2 = put({ cards: [{ t: "Other tab", x: "would clobber" }], importOnly: true });
    check("cards: a second import is refused with 409 and the file is untouched", p2.status === 409 && read() === f1 && /already exists/.test(p2.body.error), JSON.stringify(p2));
    const p3 = put({ cards: [{ t: "One", x: "first card" }, { t: "Three", x: "third" }, { x: "no title" }] });
    check("cards: a save replaces the deck; the old file is kept in prompt_cards.bak.json; no .tmp left", p3.status === 200 && readBak() === f1
      && JSON.parse(read()).cards.length === 3 && JSON.parse(read()).cards[2].t === "" && !existsSync(file + ".tmp"), JSON.stringify(p3));
    const f3 = read(), bak3 = readBak();
    const bads = [["not JSON", "{oops"], ["a list as the body", "[]"], ["cards not a list", { cards: "x" }], ["61 cards", { cards: Array.from({ length: 61 }, (_, i) => ({ t: "c" + i, x: "y" })) }],
      ["a 61-character title", { cards: [{ t: "t".repeat(61), x: "y" }] }], ["4,001 characters of words", { cards: [{ t: "t", x: "y".repeat(4001) }] }],
      ["words that are a number", { cards: [{ t: "t", x: 5 }] }], ["empty words", { cards: [{ t: "t", x: "   " }] }], ["a null card", { cards: [null] }], ["a title that is a list", { cards: [{ t: ["t"], x: "y" }] }]];
    for (const [what, body] of bads) { const r = put(body); check(`cards: refused (400), file and backup untouched: ${what}`, r.status === 400 && read() === f3 && readBak() === bak3 && typeof r.body.error === "string", JSON.stringify(r)); }
    const big = put("x".repeat(MAX_BODY + 1));
    check("cards: more than 300 KB is refused (413), file untouched", big.status === 413 && read() === f3 && /300 KB/.test(big.body.error), JSON.stringify(big));
    check("cards: only GET and PUT", cardsApi("POST", "{}", file).status === 405 && cardsApi("DELETE", "", file).status === 405 && read() === f3, "");
    const tooMany = put({ cards: Array.from({ length: 61 }, () => ({ t: "a", x: "b" })) });
    check("cards: the refusals say what is wrong in plain words", tooMany.body.error === "At most 60 cards." && /Card 1's title is longer than 60 characters/.test(put({ cards: [{ t: "t".repeat(61), x: "y" }] }).body.error), tooMany.body.error);
    const g3 = cardsApi("GET", "", file);
    check("cards: reading back gives exactly what was saved", g3.body.exists === true && JSON.stringify(g3.body.cards) === JSON.stringify(JSON.parse(f3).cards), JSON.stringify(g3.body));
    const huge = await readCapped(Readable.from([Buffer.alloc(200 * 1024, 120), Buffer.alloc(200 * 1024, 120)]));
    const small = await readCapped(Readable.from([Buffer.from('{"cards":[]}')]));
    check("cards: the route reads a too-big request to its end (so it can answer 413) without keeping it", huge.length === MAX_BODY + 1 && cardsApi("PUT", huge, file).status === 413 && small === '{"cards":[]}', huge.length);
    check("cards: the server has the /api/cards route, behind the page token, through cardsApi", /u\.pathname === "\/api\/cards"[\s\S]{0,200}cardsApi\(req\.method/.test(String(startServer))
      && String(startServer).indexOf('"/api/cards"') > String(startServer).indexOf('x-lead-token'), "route not found where expected");
    writeFileSync(file, "{ broken", "utf8");
    const gb = cardsApi("GET", "", file);
    check("cards: a broken file is reported (exists, no cards, a reason), not treated as missing", gb.body.exists === true && gb.body.cards === null && /could not be read/.test(gb.body.error), JSON.stringify(gb.body));

    // ---- the page's own deck code, run against the store in a fresh throwaway folder ----
    const dd = mkdtempSync(path.join(os.tmpdir(), "workshop-deck-")), dfile = path.join(dd, "prompt_cards.json");
    const tFn = SCRIPT_CORE.match(/^function t\(k, v\) \{.*\}$/m)[0];
    const deckJs = SCRIPT_DECK.slice(SCRIPT_DECK.indexOf("// ---- the prompt card deck"), SCRIPT_DECK.indexOf("function renameInline("));
    const page = (browser) => {
      const log = { puts: 0, gets: 0, ls: [] }, el = () => ({ textContent: "", innerHTML: "", hidden: true, value: "", dataset: {}, focus() {}, querySelector() { return null; }, addEventListener() {}, setAttribute() {} }), els = {};
      const ctx = vm.createContext({
        console, JSON, Promise, Error, Object, Array, String,
        I18N: { lang: "en", dict: LOCALE.dict, vars: { cardsFile: "Workshop\\prompt_cards.json" } },
        $: (id) => (els[id] ||= el()), esc: (s) => String(s), hideCard() {}, state() {}, fitBox() {}, taClicked: false,
        LS: { get: (k, d) => (k === "wl.cards" && browser ? JSON.stringify(browser) : d), set: (k) => log.ls.push("set " + k), del: (k) => log.ls.push("del " + k) },
        api: async (p, o = {}) => { const m = o.method || "GET"; m === "PUT" ? log.puts++ : log.gets++; const r = cardsApi(m, o.body || "", dfile); return { ok: r.status < 300, status: r.status, json: async () => JSON.parse(JSON.stringify(r.body)) }; },
      });
      vm.runInContext(tFn + "\n" + deckJs.replace(/\ncardsLoad\(\);[^\n]*\n?$/, "\n"), ctx);
      return { ctx, log, run: (code) => vm.runInContext(code, ctx) };
    };
    const mine = [{ t: "Mine", x: "my own card" }, { t: "Mine 2", x: "another one" }];
    const A = page(mine); await A.run("cardsLoad()");
    const fa = JSON.parse(readFileSync(dfile, "utf8"));
    check("deck (the page's code): the first load copies this browser's cards into the file, once, and says so; the browser's copy is not touched",
      JSON.stringify(fa.cards) === JSON.stringify(mine) && A.log.puts === 1 && !A.log.ls.length && /now saved in Workshop\\prompt_cards\.json/.test(A.run("deckSaid")), JSON.stringify({ fa, log: A.log }));
    const B = page([{ t: "Stale", x: "an older browser copy" }]); await B.run("cardsLoad()");
    check("deck: a later page reads the file and does not import again", B.log.puts === 0 && JSON.stringify(B.run("cardsGet()")) === JSON.stringify(mine), JSON.stringify(B.log));
    const before = readFileSync(dfile, "utf8");
    check("deck: a change is saved to the file in order; the old file goes to the backup", B.run('cardsSet([...cardsGet(), { t: "New", x: "a new card" }])') === true, "cardsSet refused");
    B.run('cardsSet(cardsGet().slice(1))'); await B.run("saveChain");
    const fb = JSON.parse(readFileSync(dfile, "utf8"));
    check("deck: two quick saves land in order (the last one wins), with a backup", fb.cards.map((c) => c.t).join() === "Mine 2,New" && B.log.puts === 2 && existsSync(backupOf(dfile)) && readFileSync(backupOf(dfile), "utf8") !== before, fb.cards.map((c) => c.t).join());
    rmSync(dfile); rmSync(backupOf(dfile), { force: true });
    const S = page(null); await S.run("cardsLoad()");
    const fs0 = JSON.parse(readFileSync(dfile, "utf8"));
    check("deck: with no browser cards the six starters are written, the Logbook card last", fs0.cards.length === 6 && fs0.cards[5].t === "Record a Logbook entry" && /Logbooks\\<domain>\.md/.test(fs0.cards[5].x) && S.run("deckSaid") === "", fs0.cards.map((c) => c.t).join());
    rmSync(dfile);
    const X = page([{ t: "Tab X", x: "x" }]), Y = page([{ t: "Tab Y", x: "y" }]);
    await Promise.all([X.run("cardsLoad()"), Y.run("cardsLoad()")]);
    const fxy = JSON.parse(readFileSync(dfile, "utf8"));
    check("deck: two tabs loading at once: one imports, the other gets 409, reads the file and shows the same cards", fxy.cards.length === 1 && JSON.stringify(X.run("cardsGet()")) === JSON.stringify(fxy.cards)
      && JSON.stringify(Y.run("cardsGet()")) === JSON.stringify(fxy.cards) && X.log.puts + Y.log.puts === 2, JSON.stringify({ fxy, x: X.log, y: Y.log }));
    writeFileSync(dfile, "{ broken", "utf8");
    const Z = page(mine); await Z.run("cardsLoad()");
    const zSet = Z.run('cardsSet([{ t: "x", x: "y" }])');
    check("deck: a broken card file is never overwritten from the page; it says the file could not be read and shows the browser's copy", zSet === false && Z.log.puts === 0 && readFileSync(dfile, "utf8") === "{ broken"
      && /Couldn't read the cards/.test(Z.run("deckErr")) && JSON.stringify(Z.run("cardsGet()")) === JSON.stringify(mine), Z.run("deckErr"));
    rmSync(dd, { recursive: true, force: true });
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

async function wordsTests(check) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-locales-")), loc = path.join(dir, "locales");
  try {
    const en = readLocale("en");
    check("words: Workshop\\locales\\en.json loads, and the Demo runs in English", !!en && en["deck.title"] === "Prompt cards" && LOCALE.lang === "en" && LOCALE.dict["deck.title"] === "Prompt cards", JSON.stringify(LOCALE.lang));
    const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
    const used = [...new Set([...scripts.matchAll(/\bt\("([\w.-]+)"/g)].map((m) => m[1]).concat([...PAGE.matchAll(/data-i18n(?:-title|-aria|-ph)?="([\w.-]+)"/g)].map((m) => m[1])))];
    // a key put together while running ("lamp." + the lamp's state, a look's name, a kind of brain) is checked in full
    const fixed = used.filter((k) => !k.endsWith(".")), dyn = ["off", "boot", "idle", "run", "lit"].map((x) => "lamp." + x)
      .concat(THEMES.flatMap((x) => [x.nameKey, x.noteKey]), ["llamacpp", "ollama", "lmstudio", "openai"].flatMap((x) => ["be." + x, "be." + x + "Note"]));
    const missing = fixed.concat(dyn).filter((k) => !en || !(k in en));
    check(`words: every word the page asks for is in en.json (${fixed.length} named, ${dyn.length} put together)`, fixed.length >= 150 && !missing.length, missing.join(", "));
    const { mkdirSync } = await import("node:fs");
    mkdirSync(loc);
    writeFileSync(path.join(loc, "en.json"), JSON.stringify({ "locale.name": "English", a: "A", b: "B {who}", c: "C" }));
    writeFileSync(path.join(loc, "de.json"), JSON.stringify({ "locale.name": "Deutsch", a: "Ä", c: 5, "Bad Key": "x" }));
    writeFileSync(path.join(loc, "fr.json"), "{ broken");
    writeFileSync(path.join(loc, "bad name.json"), "{}"); writeFileSync(path.join(loc, "x.txt"), "{}"); writeFileSync(path.join(loc, "..json"), "{}");
    writeFileSync(path.join(dir, "evil.json"), JSON.stringify({ a: "EVIL" }));
    const de = loadLocale("de", loc);
    check("words: a missing word falls back to English, key by key; only text values are used", de.lang === "de" && de.dict.a === "Ä" && de.dict.b === "B {who}" && de.dict.c === "C" && !("Bad Key" in de.dict), JSON.stringify(de));
    const odd = ["xx", "fr", "../evil", "..\\evil", "en/../evil", "EN", "", null, "de.json", "/etc/passwd", "de-", "a".repeat(9)];
    const leaked = odd.filter((c) => { const l = loadLocale(c, loc); return l.lang !== "en" || Object.values(l.dict).includes("EVIL"); });
    check(`words: an unknown, broken or path-like language falls back to English and never reads outside locales\\ (${odd.length} tries)`, !leaked.length && readLocale("../evil", loc) === null, JSON.stringify(leaked));
    const list = listLocales(loc);
    check("words: listLocales() lists the usable language files, English first, by their own names", JSON.stringify(list) === '[{"code":"en","name":"English"},{"code":"de","name":"Deutsch"}]', JSON.stringify(list));
    check("words: t() fills {names} and leaves unknown ones; a missing key shows the key", tr({ k: "Hi {name}, {missing}" }, "k", { name: "Sam" }) === "Hi Sam, {missing}" && tr({}, "no.key") === "no.key" && tr({ k: "{n}" }, "k", { n: 0 }) === "0", "");
    const j = safeJson({ dict: { x: "</script><img src=x onerror=alert(1)>&\u2028" } });
    const np = renderPage({ token: "T", i18n: j });
    check("words: the dictionary goes into the page as escaped JSON; nothing in it can close the script", !/[<>&\u2028]/.test(j) && JSON.parse(j).dict.x.startsWith("</script>")
      && (np.match(/<\/script>/g) || []).length === 1 && np.includes("const I18N = " + j + ";") && PAGE.split(I18N_SLOT).length === 2, j);
    const live = renderPage({ token: "T", i18n: safeJson({ lang: LOCALE.lang, dict: LOCALE.dict, vars: {} }) });
    check("words: the Demo's page carries the English dictionary", /const I18N = \{"lang":"en","dict":\{/.test(live) && live.includes('"deck.title":"Prompt cards"'), live.slice(live.indexOf("const I18N"), live.indexOf("const I18N") + 80));
    check("words: the language files live in Workshop\\locales\\ beside the app", existsSync(path.join(APP_DIR, "locales", "en.json")), path.join(APP_DIR, "locales"));
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

export { cardsTests, wordsTests };
