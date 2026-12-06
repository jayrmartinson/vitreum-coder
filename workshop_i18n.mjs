// workshop_i18n.mjs — the words on the page in the settings' language: Workshop\locales\<code>.json, any missing word
// taken from en.json, one key at a time. Part of the Workshop Lead (Nov 20, 2026).
//  - a language code is only ever a plain code like "en" or "pt-BR" (letters, digits, dashes), so it can't name a file
//    outside Workshop\locales\; an unknown or broken one falls back to English
//  - listLocales() lists every <code>.json in the folder, so a language picker fills itself (Day 2)
//  - only text values are used; anything else in a language file is left out
//  - the page gets the whole dictionary inline (no extra file to load), escaped so it can't close its <script>
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { APP_DIR, CONFIG } from "./workshop_config.mjs";

const LOCALES_DIR = path.join(APP_DIR, "locales");
const CODE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const KEY_RE = /^[a-z][\w.-]{0,80}$/;

function readLocale(code, dir = LOCALES_DIR) {
  if (typeof code !== "string" || !CODE_RE.test(code)) return null;
  try {
    const raw = JSON.parse(readFileSync(path.join(dir, `${code}.json`), "utf8").replace(/^\uFEFF/, ""));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return Object.fromEntries(Object.entries(raw).filter(([k, v]) => KEY_RE.test(k) && typeof v === "string" && v.length <= 4000));
  } catch { return null; }
}
function listLocales(dir = LOCALES_DIR) {
  let names = [];
  try { names = readdirSync(dir); } catch { return []; }
  const out = [];
  for (const f of names) {
    const m = f.match(/^(.+)\.json$/); if (!m || !CODE_RE.test(m[1])) continue;
    const d = readLocale(m[1], dir); if (!d) continue;
    out.push({ code: m[1], name: d["locale.name"] || m[1] });
  }
  return out.sort((a, b) => (a.code === "en" ? -1 : b.code === "en" ? 1 : a.code.localeCompare(b.code)));
}
// { lang: the language actually used, dict: English underneath, the chosen language on top }
function loadLocale(lang = CONFIG.language, dir = LOCALES_DIR) {
  const en = readLocale("en", dir) || {};
  const want = lang !== "en" ? readLocale(lang, dir) : null;
  return Object.freeze({ lang: want ? lang : "en", dict: Object.freeze({ ...en, ...(want || {}) }) });
}
function tr(dict, key, vars) {
  let s = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] !== undefined && vars[n] !== null ? String(vars[n]) : m));
  return s;
}
const LOCALE = loadLocale();
const t = (key, vars) => tr(LOCALE.dict, key, vars);
// the dictionary as a script value: < > & and the two line separators escaped, so nothing in it can end the <script>
const safeJson = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export { CODE_RE, LOCALE, LOCALES_DIR, listLocales, loadLocale, readLocale, safeJson, t, tr };
