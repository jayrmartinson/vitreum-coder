// workshop_cards.mjs — the prompt cards on disk: Workshop\prompt_cards.json (Nov 20, 2026; before that they lived only in
// one browser's localStorage, key wl.cards). Part of the Workshop Lead.
//   GET /api/cards  -> { exists, cards }             (exists: false the first time; the page then imports its own copy once)
//   PUT /api/cards  <- { cards, importOnly? }        (the whole deck, replaced; importOnly: refused with 409 if the file is there)
// Rules: at most 60 cards; a title at most 60 characters, the words at most 4,000, as text; any other field is dropped;
// the request at most 300 KB. Before a save the old file is copied to prompt_cards.bak.json, then the new one is
// written to prompt_cards.json.tmp and renamed over it, so a crash never leaves half a file. The Coder's tools can read
// the file but never write it (the fence). Nothing here touches the browser's own copy.
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { APP_DIR } from "./workshop_config.mjs";
import { t } from "./workshop_i18n.mjs";

const CARDS_FILE = path.join(APP_DIR, "prompt_cards.json");
const MAX_CARDS = 60, MAX_TITLE = 60, MAX_TEXT = 4000, MAX_BODY = 300 * 1024;
const backupOf = (file) => file.replace(/\.json$/i, "") + ".bak.json";

class CardsError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// a list from the page (or the file) -> clean cards { t, x }, or a CardsError saying which card is wrong
function cleanCards(list) {
  if (!Array.isArray(list)) throw new CardsError(t("cards.notList"));
  if (list.length > MAX_CARDS) throw new CardsError(t("cards.tooMany", { max: MAX_CARDS }));
  return list.map((c, i) => {
    const n = i + 1;
    if (!c || typeof c !== "object" || Array.isArray(c) || typeof c.x !== "string" || !c.x.trim() || (c.t !== undefined && typeof c.t !== "string")) throw new CardsError(t("cards.badCard", { n }));
    const title = c.t ?? "";
    if (title.length > MAX_TITLE) throw new CardsError(t("cards.titleLong", { n, max: MAX_TITLE }));
    if (c.x.length > MAX_TEXT) throw new CardsError(t("cards.textLong", { n, max: MAX_TEXT }));
    return { t: title, x: c.x };
  });
}
// the file holds { "version": 1, "cards": [ { "t": "…", "x": "…" } ] } (a bare list is read too)
function readCards(file = CARDS_FILE) {
  if (!existsSync(file)) return { exists: false, cards: [] };
  try {
    const raw = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
    return { exists: true, cards: cleanCards(Array.isArray(raw) ? raw : raw && raw.cards) };
  } catch (e) { return { exists: true, cards: null, error: t("cards.unreadable", { error: e.message }) }; }
}
function writeCards(list, { importOnly = false, file = CARDS_FILE } = {}) {
  const cards = cleanCards(list);
  if (importOnly && existsSync(file)) throw new CardsError(t("cards.exists"), 409);
  const text = JSON.stringify({ version: 1, cards }, null, 2) + "\n";
  if (existsSync(file)) copyFileSync(file, backupOf(file));
  const tmp = file + ".tmp";
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
  return cards;
}
// one request -> { status, body }; the server's route only reads the body and sends this back (the self-test calls it directly)
function cardsApi(method, bodyText = "", file = CARDS_FILE) {
  if (method === "GET") return { status: 200, body: readCards(file) };
  if (method !== "PUT") return { status: 405, body: { error: "GET or PUT only" } };
  if (Buffer.byteLength(String(bodyText), "utf8") > MAX_BODY) return { status: 413, body: { error: t("cards.tooBig", { kb: MAX_BODY / 1024 }) } };
  let b; try { b = JSON.parse(bodyText); } catch { return { status: 400, body: { error: "bad request" } }; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { status: 400, body: { error: "bad request" } };
  try { return { status: 200, body: { ok: true, cards: writeCards(b.cards, { importOnly: b.importOnly === true, file }) } }; }
  catch (e) { return e instanceof CardsError ? { status: e.status, body: { error: e.message } } : { status: 500, body: { error: e.message } }; }
}
// reads at most MAX_BODY + 1 bytes and lets the rest go by, so a too-big request still gets its 413 answer
function readCapped(req, cap = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on("data", (c) => { n += c.length; if (n <= cap + 1) parts.push(c); });
    req.on("end", () => resolve(n > cap ? "x".repeat(cap + 1) : Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}

export { CARDS_FILE, CardsError, MAX_BODY, MAX_CARDS, MAX_TEXT, MAX_TITLE, backupOf, cardsApi, cleanCards, readCapped, readCards, writeCards };
