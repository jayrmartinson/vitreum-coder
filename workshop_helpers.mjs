// workshop_helpers.mjs — 2. small helpers: text cutting, secrets redaction, the Shelf recall, archive copies, node --check, unified diff
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { constants as FS, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { CONFIG, IS_WIN, PROGRAM, W } from "./workshop_consts.mjs";
import { activeProject } from "./workshop_projects.mjs";

// ======================================================================================================================
// 2. SMALL HELPERS
// ======================================================================================================================
const pad = (n) => String(n).padStart(2, "0");
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hms = (d) => `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const nice = (d) => d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const cut = (s, n) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n) + `\n… (${s.length - n} more characters cut)` : s; };
const headTail = (s, n, head = 0.5) => { s = String(s ?? ""); if (s.length <= n) return s; const h = Math.floor(n * head); return s.slice(0, h) + `\n… (${s.length - n} characters cut from the middle) …\n` + s.slice(-(n - h)); };
const tail = (s, n) => { s = String(s ?? ""); return s.length > n ? `(… ${s.length - n} earlier characters cut)\n` + s.slice(-n) : s; };
const estTokens = (s) => Math.ceil(String(s || "").length / 3.2);
const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? (n / 1024).toFixed(1) + " KB" : n + " B");
const isBinary = (buf) => buf.subarray(0, 8192).includes(0);
const SECRET_RES = [
  /\b(xai-|sk-|sk_|hf_|ghp_|gho_|github_pat_|AIza)[A-Za-z0-9_\-]{12,}/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g,                                          // Telegram bot tokens
  /(Bearer\s+)[A-Za-z0-9._\-]{16,}/gi,
];
const redact = (s) => SECRET_RES.reduce((t, re) => t.replace(re, (m, p1) => (p1 && /bearer/i.test(p1) ? p1 : m.slice(0, 4)) + "…[hidden]"), String(s ?? ""));

function roomsCfg() { return JSON.parse(readFileSync(W.join(PROGRAM, "rooms.json"), "utf8").replace(/^\uFEFF/, "")); }
let LIB = null;
// the optional memory librarian (<code>\librarian.mjs) does the Shelf search. A fresh install without it, or recall switched off in
// the settings, simply has no recall: the turn says "Shelf recall unavailable (…)" and goes on without it
const LIBRARIAN = W.join(PROGRAM, "librarian.mjs"), ROOMS = W.join(PROGRAM, "rooms.json");
const recallAvailable = () => existsSync(LIBRARIAN) && existsSync(ROOMS);
function recallMissing() {
  if (!CONFIG.recall.enabled) return "Shelf recall is switched off in workshop_config.json (recall.enabled)";
  if (!recallAvailable()) return `the memory librarian is not installed (${LIBRARIAN} and ${ROOMS})`;
  return null;
}
// a project switch lets go of the librarian: it is stopped, and the next search loads it again (Node keeps one copy of the
// module itself; each search names the active project's folder and index)
function resetLib() { try { LIB?.stopLibrarian?.(); } catch {} LIB = null; }
async function lib() { if (!LIB) LIB = await import(IS_WIN ? pathToFileURL(LIBRARIAN).href : new URL(`../${CONFIG.folders.code}/librarian.mjs`, import.meta.url).href); return LIB; }

// one Shelf search at a time; the librarian (and reranker) are stopped straight after, so both cards are free again
let recallChain = Promise.resolve();
function withRecallLock(fn) {
  const run = recallChain.then(fn);
  recallChain = run.catch(() => {});
  return run;
}
function recallShelf(query, results = 5) {                                      // results: 2 in Compact Mode (workshop_compact.mjs)
  return withRecallLock(async () => {
    const missing = recallMissing();
    if (missing) throw new Error(missing);
    const L = await lib();
    try { return String(await L.searchMemory(roomsCfg(), activeProject().memConfig.base, activeProject().memConfig.mem, String(query).slice(0, 600), results)); }
    finally { try { L.stopLibrarian(); } catch {} }
  });
}
const cardsIn = (out) => [...String(out).matchAll(/^— (.+?), from line (\d+)/gm)].map((m) => `${m[1]} line ${m[2]}`);

function nodeCheck(file) {
  return new Promise((r) => execFile(process.execPath, ["--check", file], { timeout: 30000, windowsHide: true },
    (err, so, se) => r({ ok: !err, out: String(se || so || (err && err.message) || "").trim() })));
}
function moduleType(dir) {                                                       // nearest package.json "type" (for .js)
  for (let d = dir, i = 0; i < 12; i++) {
    const f = W.join(d, "package.json");
    if (existsSync(f)) { try { return JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")).type || "commonjs"; } catch { return "commonjs"; } }
    const up = W.dirname(d); if (up === d) break; d = up;
  }
  return "commonjs";
}
async function precheckNew(abs, content) {                                      // a brand-new code file is checked before it lands
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-check-"));
  try {
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ type: moduleType(W.dirname(abs)) }));
    const f = path.join(dir, W.basename(abs));
    writeFileSync(f, content, "utf8");
    return await nodeCheck(f);
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

function archiveCopy(abs) {
  const d = new Date();
  const dir = W.join(activeProject().archiveDir, `${dayOf(d)}-workshop`);            // the Demo: Archive\ (a project: its own)
  mkdirSync(dir, { recursive: true });
  let dest = W.join(dir, `${hms(d)}-${W.basename(abs)}`), k = 2;
  while (existsSync(dest)) dest = W.join(dir, `${hms(d)}-${k++}-${W.basename(abs)}`);
  copyFileSync(abs, dest, FS.COPYFILE_EXCL);
  if (!readFileSync(dest).equals(readFileSync(abs))) throw new Error(`The archive copy at ${dest} does not match the original; nothing was changed.`);
  return dest;
}
function restore(arch, abs) {
  copyFileSync(arch, abs);
  return readFileSync(arch).equals(readFileSync(abs));
}

// unified diff (prefix/suffix trimmed, then LCS on the middle; very large middles fall back to a plain block)
function unifiedDiff(a, b, name, ctxN = 3) {
  const A = a.split(/\r?\n/), B = b.split(/\r?\n/);
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let ea = A.length, eb = B.length; while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
  const mA = A.slice(s, ea), mB = B.slice(s, eb), ops = [];
  for (let i = 0; i < s; i++) ops.push([" ", i, i]);
  if (mA.length * mB.length <= 4e6 && mA.length && mB.length) {
    const n = mA.length, m = mB.length, dp = new Uint32Array((n + 1) * (m + 1)), at = (i, j) => i * (m + 1) + j;
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[at(i, j)] = mA[i] === mB[j] ? dp[at(i + 1, j + 1)] + 1 : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (mA[i] === mB[j]) { ops.push([" ", s + i, s + j]); i++; j++; }
      else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) { ops.push(["-", s + i, -1]); i++; }
      else { ops.push(["+", -1, s + j]); j++; }
    }
    while (i < n) ops.push(["-", s + i++, -1]);
    while (j < m) ops.push(["+", -1, s + j++]);
  } else {
    mA.forEach((_, i) => ops.push(["-", s + i, -1]));
    mB.forEach((_, j) => ops.push(["+", -1, s + j]));
  }
  for (let k = 0; k < A.length - ea; k++) ops.push([" ", ea + k, eb + k]);
  const changed = ops.map((o, i) => (o[0] !== " " ? i : -1)).filter((i) => i >= 0);
  if (!changed.length) return { text: "", added: 0, removed: 0 };
  const out = [`--- a/${name}`, `+++ b/${name}`];
  let added = 0, removed = 0, k = 0;
  while (k < changed.length) {
    let lo = Math.max(0, changed[k] - ctxN), hi = Math.min(ops.length - 1, changed[k] + ctxN);
    while (k + 1 < changed.length && changed[k + 1] - ctxN <= hi + 1) { k++; hi = Math.min(ops.length - 1, changed[k] + ctxN); }
    k++;
    const hunk = ops.slice(lo, hi + 1);
    const aStart = (hunk.find((o) => o[1] >= 0)?.[1] ?? 0) + 1, bStart = (hunk.find((o) => o[2] >= 0)?.[2] ?? 0) + 1;
    const aLen = hunk.filter((o) => o[0] !== "+").length, bLen = hunk.filter((o) => o[0] !== "-").length;
    out.push(`@@ -${aStart},${aLen} +${bStart},${bLen} @@`);
    for (const o of hunk) {
      if (o[0] === "-") { removed++; out.push("-" + A[o[1]]); }
      else if (o[0] === "+") { added++; out.push("+" + B[o[2]]); }
      else out.push(" " + A[o[1]]);
    }
  }
  const lines = out.length > 600 ? [...out.slice(0, 600), `… (${out.length - 600} more diff lines cut)`] : out;
  return { text: lines.join("\n"), added, removed };
}

export { LIB, recallAvailable, recallMissing, resetLib, archiveCopy, cardsIn, cut, dayOf, estTokens, fmtSize, headTail, hms, isBinary, lib, nice, nodeCheck, precheckNew, recallShelf, redact, restore, tail, unifiedDiff, withRecallLock, roomsCfg };
