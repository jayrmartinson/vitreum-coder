// workshop_memory_keeper.mjs -- Self-maintaining background Shelf memory for Vitreum / Workshop Lead.
// Runs quietly while idle:
//   1. Keeps contextual retrieval cards up to date incrementally (1-3 cards per idle tick, saved after every card).
//   2. Yields the GPU immediately via AbortController the millisecond a live coding turn starts (or Stop Brain is clicked).
//   3. Rolls up older 20_session_*.md summaries once a project grows past MAX_SESSIONS, ALWAYS copying and verifying raw
//      files in Archive\shelf-rollups\YYYY-MM-DD\ BEFORE writing the milestone summary or trimming Shelf\.
//   4. Pauses automatically whenever The Night holds any GPU (night-cards.json at any hour) plus a 2:50-3:10 AM startup buffer.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ARCHIVE, DEMO, IS_WIN, PROGRAM, W, WORKSHOP, WORKSHOP_FWD, WORKSHOP_MEM } from "./workshop_consts.mjs";
import { dayOf, lib, recallMissing, roomsCfg, withRecallLock } from "./workshop_helpers.mjs";
import { brainInfo, chat } from "./workshop_coder.mjs";

const DEFAULT_IDLE_MS = 90_000;
const DEFAULT_POLL_MS = 20_000;
const DEFAULT_BATCH = 3;
const DEFAULT_MAX_SESSIONS = 30;
const DEFAULT_KEEP_RECENT = 15;
const MAX_RETRIES_PER_KEY = 2;


function maskBacktickedThink(text) {
  const saved = [];
  const masked = String(text || "").replace(/`[^`\r\n]*<\/?think>[^`\r\n]*`/gi, (m) => {
    const id = saved.push(m) - 1;
    return "\u0000BTK_" + id + "\u0000";
  });
  return {
    masked,
    restore: (s) => String(s || "").replace(/\u0000BTK_(\d+)\u0000/g, (_, i) => saved[Number(i)] ?? ""),
  };
}

function stripReasoningPreamble(reply, labelRe = null) {
  const { masked, restore } = maskBacktickedThink(reply);
  let s = masked.replace(/<think>[\s\S]*?<\/think>/gi, "");
  if (/<\/think>/i.test(s)) {
    const endIdx = s.search(/<\/think>/i);
    const lblIdx = labelRe ? s.search(new RegExp(labelRe.source, labelRe.flags.replace("g", ""))) : -1;
    if (lblIdx < 0 || endIdx < lblIdx) {
      const head = lblIdx >= 0 ? s.slice(0, lblIdx) : s;
      const tail = lblIdx >= 0 ? s.slice(lblIdx) : "";
      s = head.split(/<\/think>/i).pop() + tail;
    }
  }
  return { masked: s, restore };
}

// Strict parser for contextual card replies: never grabs "- Card ..." bullets from inside THINKING:,
// and never splits on or deletes literal backticked `</think>` / `<think>` mentions inside the card.
function parseCardReply(reply) {
  const labelRe = /(?:^|\n)[ \t]*(?:#{1,4}[ \t]*)?(?:\*{1,2})?CARD[ \t]*(?:\*{1,2})?[ \t]*:[ \t]*(?:\*{1,2})?[ \t]*/gi;
  const { masked: s, restore } = stripReasoningPreamble(reply, labelRe);

  let lastMatch = null;
  let m;
  while ((m = labelRe.exec(s)) !== null) lastMatch = m;

  let raw = "";
  if (lastMatch) {
    const start = lastMatch.index + lastMatch[0].length;
    const rest = s.slice(start);
    const stop = rest.search(/\n[ \t]*(?:#{1,4}[ \t]*)?(?:\*{1,2})?(?:LEDGER_UPDATE|SUPERSEDES|THINKING)(?:\*{1,2})?[ \t]*:(?:\*{1,2})?/i);
    raw = stop >= 0 ? rest.slice(0, stop) : rest;
  } else {
    raw = s.replace(/^[\s\S]*?(?:^|\n)[ \t]*(?:\*{1,2})?THINKING(?:\*{1,2})?[ \t]*:[\s\S]*?(?=\n\n|$)/i, "");
  }

  const cleanedMasked = raw.replace(/<\/?think>/gi, "").replace(/\s+/g, " ").trim();
  const ok = isCleanCard(cleanedMasked);
  const card = restore(cleanedMasked);
  return { ok, card };
}

// Atomic index pruning helpers for Index\cards.json and Index\catalog.json
function writeJsonAtomic(filePath, obj) {
  const tmp = filePath + ".tmp";
  writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  renameSync(tmp, filePath);
}

function pruneIndexKeys(indexDir, relKeys) {
  const drop = new Set(relKeys || []);
  let cardsRemoved = 0, catalogRemoved = 0;
  if (!indexDir || !drop.size) return { cardsRemoved, catalogRemoved };
  const cardsPath = path.join(indexDir, "cards.json");
  if (existsSync(cardsPath)) {
    try {
      const cards = JSON.parse(readFileSync(cardsPath, "utf8"));
      for (const k of drop) {
        if (Object.prototype.hasOwnProperty.call(cards, k)) { delete cards[k]; cardsRemoved++; }
      }
      if (cardsRemoved > 0) writeJsonAtomic(cardsPath, cards);
    } catch {}
  }
  const catPath = path.join(indexDir, "catalog.json");
  if (existsSync(catPath)) {
    try {
      const cat = JSON.parse(readFileSync(catPath, "utf8"));
      if (cat && cat.files && typeof cat.files === "object") {
        for (const k of drop) {
          if (Object.prototype.hasOwnProperty.call(cat.files, k)) { delete cat.files[k]; catalogRemoved++; }
        }
        if (catalogRemoved > 0) writeJsonAtomic(catPath, cat);
      }
    } catch {}
  }
  return { cardsRemoved, catalogRemoved };
}

function pruneMissingShelfFromIndex(workshopDir = WORKSHOP, shelfDir = path.join(workshopDir, "Shelf"), indexDir = path.join(workshopDir, "Index")) {
  const missing = new Set();
  const checkKeys = (keys) => {
    for (const k of keys) {
      if (!/^Shelf\//.test(k)) continue;
      if (!existsSync(path.join(shelfDir, k.slice(6)))) missing.add(k);
    }
  };
  const cardsPath = path.join(indexDir, "cards.json");
  if (existsSync(cardsPath)) {
    try { checkKeys(Object.keys(JSON.parse(readFileSync(cardsPath, "utf8")) || {})); } catch {}
  }
  const catPath = path.join(indexDir, "catalog.json");
  if (existsSync(catPath)) {
    try {
      const cat = JSON.parse(readFileSync(catPath, "utf8"));
      if (cat && cat.files && typeof cat.files === "object") checkKeys(Object.keys(cat.files));
    } catch {}
  }
  const res = pruneIndexKeys(indexDir, missing);
  return { ...res, removedKeys: [...missing].sort() };
}

function isCleanCard(card) {
  if (!card || card.length < 45 || card.length > 1200) return false;
  if (/<think>|THINKING:|LEDGER_UPDATE:|SUPERSEDES:|KNOWN FINAL ARCHITECTURE/i.test(card)) return false;
  if (/^(?:#\d+|\[\d{2}_LOGBOOK|-\s*Card\s+#|Card\s+#\d+|Crucially,)/i.test(card)) return false;
  if (/[\u4e00-\u9fff]/.test(card)) return false;
  return true;
}

// Pure check so tests can verify any clock hour without touching live receipts.
function evaluateNightPause(now, activeEntry) {
  if (activeEntry) return "The Night is using a GPU (" + (activeEntry.what || "night job") + ")";
  const h = now.getHours(), m = now.getMinutes();
  const inStartBuffer = (h === 2 && m >= 50) || (h === 3 && m < 10);
  if (inStartBuffer) return "Waiting for The Night to start (2:50 AM - 3:10 AM)";
  return null;
}

// Optional Night check (only active on a Demo install where Program\nightcards.mjs exists)
let nightMod = undefined;
async function checkNightPause(nowFn = () => new Date()) {
  if (nightMod === undefined) {
    const p = W.join(PROGRAM, "nightcards.mjs");
    if (existsSync(p)) {
      try {
        nightMod = await import(IS_WIN ? pathToFileURL(p).href : p);
        try {
          const cfg = roomsCfg();
          nightMod.setNightFile(W.join(cfg.receiptsDir || W.join(DEMO, "Receipts"), "night-cards.json"));
        } catch {}
      } catch { nightMod = null; }
    } else {
      nightMod = null;
    }
  }
  if (!nightMod) return null;
  const active = nightMod.nightOnCard("0") || nightMod.nightOnCard("1") || nightMod.nightOnCard("2") || nightMod.nightOnCard("3");
  return evaluateNightPause(nowFn(), active);
}

// Sync <root>\Logbooks\*.md into Workshop\Shelf\ only if they exist and changed.
// Preserves existing NN_LOGBOOK_<STEM>.md numbering in Shelf\ so existing indexes never churn.
function syncHouseDomainLogs(houseDir = DEMO, shelfDir = path.join(WORKSHOP, "Shelf")) {
  const logDir = path.join(houseDir, "Logbooks");
  if (!existsSync(logDir)) return 0;
  const existingByStem = new Map();
  if (existsSync(shelfDir)) {
    for (const f of readdirSync(shelfDir)) {
      const m = f.match(/^\d{2}_LOGBOOK_([A-Z0-9_]+)\.md$/i);
      if (m) existingByStem.set(m[1].toUpperCase(), f);
    }
  }
  let synced = 0;
  const files = readdirSync(logDir).filter((f) => /\.md$/i.test(f)).sort();
  for (const f of files) {
    const src = path.join(logDir, f);
    try { if (!statSync(src).isFile()) continue; } catch { continue; }
    const stem = f.replace(/\.md$/i, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
    if (!stem) continue;
    const dstName = existingByStem.get(stem) || `10_LOGBOOK_${stem}.md`;
    mkdirSync(shelfDir, { recursive: true });
    const dst = path.join(shelfDir, dstName);
    const content = readFileSync(src, "utf8");
    if (!existsSync(dst) || readFileSync(dst, "utf8") !== content) {
      const tmp = dst + ".tmp";
      writeFileSync(tmp, content, "utf8");
      renameSync(tmp, dst);
      synced++;
    }
  }
  return synced;
}

// Crash-safe Archive-Before-Rollup for Shelf\20_session_*.md
async function rollupOldSessions({
  shelfDir = path.join(WORKSHOP, "Shelf"),
  archiveRoot = ARCHIVE,
  maxSessions = DEFAULT_MAX_SESSIONS,
  keepRecent = DEFAULT_KEEP_RECENT,
  summarizeFn,
  signal,
  now = () => new Date(),
  dropCardsFn = null,
} = {}) {
  if (!existsSync(shelfDir)) return { rolled: 0 };
  const sessions = readdirSync(shelfDir)
    .filter((f) => /^20_session_.*\.md$/i.test(f))
    .sort();
  if (sessions.length <= maxSessions) return { rolled: 0 };

  const batchCount = Math.max(1, sessions.length - Math.max(1, keepRecent));
  const batch = sessions.slice(0, batchCount);

  // Step 1: Copy EVERY raw session file to an untouched dated archive folder and verify exact bytes
  const stamp = dayOf(now());
  const baseDir = path.join(archiveRoot, "shelf-rollups");
  let archDir = path.join(baseDir, stamp);
  let suffix = 2;
  while (existsSync(archDir) && batch.some((f) => existsSync(path.join(archDir, f)))) {
    archDir = path.join(baseDir, stamp + "-" + suffix++);
  }
  mkdirSync(archDir, { recursive: true });

  const combinedParts = [];
  for (const name of batch) {
    const src = path.join(shelfDir, name);
    const dst = path.join(archDir, name);
    copyFileSync(src, dst);
    if (!existsSync(dst)) throw new Error("Archive verification failed (missing): " + dst);
    const srcBuf = readFileSync(src);
    const dstBuf = readFileSync(dst);
    if (srcBuf.length !== dstBuf.length || !srcBuf.equals(dstBuf)) {
      throw new Error("Archive verification failed (byte mismatch): " + name);
    }
    combinedParts.push("=== " + name + " ===\n" + srcBuf.toString("utf8").slice(0, 3500));
  }

  if (signal?.aborted) return { rolled: 0, aborted: true, archiveDir: archDir };

  // Step 2: Summarize archived batch into a .tmp milestone file (can abort cleanly at any millisecond)
  const rawSummary = String(await summarizeFn(batch, combinedParts.join("\n\n"), signal) || "").trim();
  if (signal?.aborted) return { rolled: 0, aborted: true, archiveDir: archDir };
  if (rawSummary.length < 60) throw new Error("Rollup summary was too short to commit safely.");

  const existingRollups = readdirSync(shelfDir).filter((f) => /^18_rollup_.*\.md$/i.test(f)).length;
  const rollupName = "18_rollup_" + stamp + "_" + String(existingRollups + 1).padStart(2, "0") + ".md";
  const rollupPath = path.join(shelfDir, rollupName);
  const tmpPath = rollupPath + ".tmp";

  const finalDoc = [
    "# Rolled-Up Session Milestone (" + stamp + ", " + batch.length + " sessions)",
    "",
    rawSummary,
    "",
    "## Archived Raw Sessions",
    "Archived untouched (" + batch.length + " files) before rollup at: " + archDir,
    ...batch.map((f) => "- " + f),
    "",
  ].join("\n");

  writeFileSync(tmpPath, finalDoc, "utf8");
  if (!existsSync(tmpPath) || statSync(tmpPath).size < 100) {
    try { unlinkSync(tmpPath); } catch {}
    throw new Error("Rollup temp file check failed.");
  }

  // Final abort check before committing
  if (signal?.aborted) {
    try { unlinkSync(tmpPath); } catch {}
    return { rolled: 0, aborted: true, archiveDir: archDir };
  }

  // Step 3: Atomic rename into Shelf, THEN remove only the verified-archived raw copies from Shelf
  renameSync(tmpPath, rollupPath);
  if (!existsSync(rollupPath) || statSync(rollupPath).size < 100) {
    throw new Error("Rollup commit verification failed.");
  }

  for (const name of batch) {
    try { unlinkSync(path.join(shelfDir, name)); } catch {}
  }
  if (typeof dropCardsFn === "function") {
    dropCardsFn(batch.map((f) => "Shelf/" + f));
  }
  return { rolled: batch.length, rollupFile: "Shelf/" + rollupName, archiveDir: archDir };
}

async function defaultGenerateCard({ rel, pieceNum, totalPieces, surrounding, piece, signal }) {
  const sys =
    "You are a concise engineering memory archivist. Write one dense, factual contextual card in plain English (no Chinese characters) explaining what this piece covers, which files/settings/rules it involves, and why. " +
    "Output ONLY one line starting with 'CARD:' followed by 2 to 4 clear sentences. Do not include THINKING or bulleted scratchpad notes.";
  const user =
    "File: " + rel + " (piece " + pieceNum + " of " + totalPieces + ")\n\n" +
    "=== SURROUNDING CONTEXT ===\n" + surrounding.slice(0, 5000) + "\n\n" +
    "=== CURRENT PIECE ===\n" + piece + "\n\nWrite 'CARD: ...' now:";
  const res = await chat(
    [{ role: "system", content: sys }, { role: "user", content: user }],
    null,
    { signal, thinking: "", emit: () => {} },
    { maxTokens: 900 }
  );
  return parseCardReply(res.text);
}

async function defaultSummarizeRollup(batch, combined, signal) {
  const sys =
    "You condense older engineering session summaries into one clean milestone note. " +
    "Keep ONLY architectural 'why' decisions, hard constraints, non-obvious bug root causes, and files changed. Drop routine edits and fluff. Plain English Markdown only.";
  const user =
    "Summarize these " + batch.length + " older Workshop sessions into concise sections (## Decisions & Why, ## Constraints & Bug Root Causes, ## Key Files Touched):\n\n" +
    combined.slice(0, 24000);
  const res = await chat(
    [{ role: "system", content: sys }, { role: "user", content: user }],
    null,
    { signal, thinking: "", emit: () => {} },
    { maxTokens: 1500 }
  );
  return res.text;
}

function createMemoryKeeper(opts = {}) {
  const idleMs = Number(opts.idleMs ?? DEFAULT_IDLE_MS);
  const pollMs = Number(opts.pollMs ?? DEFAULT_POLL_MS);
  const batchSize = Number(opts.batchSize ?? DEFAULT_BATCH);
  const maxSessions = Number(opts.maxSessions ?? DEFAULT_MAX_SESSIONS);
  const keepRecent = Number(opts.keepRecent ?? DEFAULT_KEEP_RECENT);
  const workshopDir = opts.workshopDir || WORKSHOP;
  const workshopFwd = opts.workshopFwd || WORKSHOP_FWD;
  const shelfDir = opts.shelfDir || path.join(workshopDir, "Shelf");
  const archiveRoot = opts.archiveRoot || ARCHIVE;
  const isBusy = opts.isBusy || (() => false);
  const nowFn = opts.now || (() => new Date());
  const checkBrain = opts.checkBrain || brainInfo;
  const checkNight = opts.checkNight || (() => checkNightPause(nowFn));
  const genCard = opts.generateCard || defaultGenerateCard;
  const sumRollup = opts.summarizeRollup || defaultSummarizeRollup;
  const syncLogs = opts.syncLogs || (() => syncHouseDomainLogs(DEMO, shelfDir));
  const recallLock = opts.withRecallLock || withRecallLock;
  const loadLib = opts.loadLib || lib;
  const getCfg = opts.getCfg || roomsCfg;
  const missingLib = opts.recallMissing || (() => recallMissing());

  let timer = null;
  let stopped = false;
  let liveBusy = false;
  let activeAc = null;
  let inFlight = null;
  const retries = new Map();

  const st = {
    state: "idle",
    pendingCards: 0,
    sessions: 0,
    builtThisRun: 0,
    rolledUpThisRun: 0,
    lastRunAt: null,
    lastNote: "",
    lastError: "",
  };

  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function schedule(ms = idleMs) {
    if (stopped || liveBusy || isBusy()) return;
    clearTimer();
    timer = setTimeout(() => { timer = null; runCycle().catch(() => {}); }, ms);
    if (typeof timer.unref === "function") timer.unref();
  }

  function yieldNow(reason = "live turn started") {
    clearTimer();
    if (activeAc && !activeAc.signal.aborted) {
      st.state = "yielding";
      st.lastNote = "Yielded GPU: " + reason;
      try { activeAc.abort(new Error(reason)); } catch {}
    }
  }

  function beginLiveTurn() {
    liveBusy = true;
    yieldNow("live coding turn");
  }

  function endLiveTurn() {
    liveBusy = false;
    if (!stopped) schedule(idleMs);
  }

  function stop() {
    stopped = true;
    yieldNow("server stopping");
  }

  async function runCycle() {
    if (stopped || liveBusy || isBusy() || inFlight) return;
    const work = (async () => {
      const ac = new AbortController();
      activeAc = ac;
      try {
        // Respect Night schedule on Demo installs
        const nightReason = await checkNight();
        if (nightReason) {
          st.state = "paused";
          st.lastNote = nightReason;
          schedule(5 * 60_000);
          return;
        }

        // Never wake a sleeping brain automatically; only work when the user's brain is already online
        const bi = await checkBrain();
        if (!bi || !bi.ok || ac.signal.aborted || liveBusy || isBusy()) {
          st.state = "idle";
          st.lastNote = bi?.ok ? "" : "Waiting for Coder brain";
          schedule(idleMs);
          return;
        }

        try { syncLogs(); } catch {}

        // 1. Archive-before-rollup if session count exceeds threshold
        if (existsSync(shelfDir)) {
          const sCount = readdirSync(shelfDir).filter((f) => /^20_session_.*\.md$/i.test(f)).length;
          st.sessions = sCount;
          if (sCount > maxSessions) {
            st.state = "rolling-up";
            const L = missingLib() ? null : await loadLib().catch(() => null);
            const dropCards = L ? (rels) => {
              try {
                const c = L.loadCards(workshopFwd, WORKSHOP_MEM);
                for (const r of rels) delete c[r];
                L.saveCards(workshopFwd, WORKSHOP_MEM, c);
              } catch {}
            } : null;
            const res = await rollupOldSessions({
              shelfDir, archiveRoot, maxSessions, keepRecent,
              summarizeFn: sumRollup, signal: ac.signal, now: nowFn, dropCardsFn: dropCards,
            });
            if (res.aborted || ac.signal.aborted) { st.state = "idle"; return; }
            if (res.rolled > 0) {
              st.rolledUpThisRun += res.rolled;
              st.lastNote = "Archived and rolled up " + res.rolled + " old sessions";
            }
          }
        }

        if (ac.signal.aborted || liveBusy || isBusy()) { st.state = "idle"; return; }

        // 2. Incremental contextual carding (if librarian is installed & recall enabled)
        if (missingLib() || !existsSync(shelfDir)) {
          st.state = "idle";
          st.pendingCards = 0;
          return;
        }

        try { pruneMissingShelfFromIndex(workshopDir, shelfDir, path.join(workshopDir, "Index")); } catch {}

        const L = await loadLib();
        const shelfFiles = readdirSync(shelfDir)
          .filter((f) => f.endsWith(".md") && f !== "09_LOGBOOK.md")
          .sort()
          .map((f) => "Shelf/" + f);

        const cards = L.loadCards(workshopFwd, WORKSHOP_MEM);
        const queue = [];
        for (const rel of shelfFiles) {
          const { text, chunks } = L.fileChunks(workshopFwd, WORKSHOP_MEM, rel);
          const fc = cards[rel] || {};
          for (let i = 0; i < chunks.length; i++) {
            const ch = chunks[i];
            const k = L.cardKey(ch);
            const cur = String(fc[k] || "");
            const id = rel + "#" + k;
            if ((!cur || cur.length < 15) && (retries.get(id) || 0) < MAX_RETRIES_PER_KEY) {
              queue.push({ rel, text, chunks, i, ch, k, id });
            }
          }
        }

        st.pendingCards = queue.length;
        if (!queue.length) {
          st.state = "idle";
          st.lastRunAt = nowFn().toISOString();
          st.lastError = "";
          return;
        }

        st.state = "carding";
        let builtNow = 0;
        const take = queue.slice(0, batchSize);
        for (const item of take) {
          if (stopped || liveBusy || isBusy() || ac.signal.aborted) break;
          if (await checkNight()) break;

          const p0 = Math.max(0, item.ch.a - 4000);
          const p1 = Math.min(item.text.length, item.ch.b + 2500);
          const res = await genCard({
            rel: item.rel,
            pieceNum: item.i + 1,
            totalPieces: item.chunks.length,
            surrounding: item.text.slice(p0, p1),
            piece: item.text.slice(item.ch.a, item.ch.b),
            signal: ac.signal,
          });
          if (stopped || liveBusy || isBusy() || ac.signal.aborted) break;

          if (res && res.ok) {
            const fc = cards[item.rel] || (cards[item.rel] = {});
            fc[item.k] = res.card;
            L.saveCards(workshopFwd, WORKSHOP_MEM, cards);
            retries.delete(item.id);
            builtNow++;
            st.builtThisRun++;
            st.pendingCards = Math.max(0, st.pendingCards - 1);
            st.lastRunAt = nowFn().toISOString();
          } else {
            retries.set(item.id, (retries.get(item.id) || 0) + 1);
          }
        }

        // Re-embed cleanly via the shared recall lock and immediately stop librarian to free VRAM
        if (builtNow > 0 && !stopped && !liveBusy && !isBusy() && !ac.signal.aborted) {
          await recallLock(async () => {
            try { await L.updateCatalog(getCfg(), workshopFwd, WORKSHOP_MEM, () => {}); }
            finally { try { L.stopLibrarian(); } catch {} }
          });
          st.lastNote = "Updated " + builtNow + " contextual card" + (builtNow === 1 ? "" : "s");
        }

        st.state = "idle";
        st.lastError = "";
        if (st.pendingCards > 0 && !stopped && !liveBusy && !isBusy()) {
          schedule(pollMs);
        }
      } catch (e) {
        if (ac.signal.aborted || e?.name === "AbortError") {
          st.state = "idle";
        } else {
          st.state = "idle";
          st.lastError = String(e?.message || e).slice(0, 200);
          schedule(idleMs);
        }
      } finally {
        if (activeAc === ac) activeAc = null;
        inFlight = null;
      }
    })();
    inFlight = work;
    return work;
  }

  return {
    start() { if (!stopped) schedule(idleMs); },
    stop,
    yieldNow,
    beginLiveTurn,
    endLiveTurn,
    runCycle,
    status() { return { ...st }; },
  };
}

export { createMemoryKeeper, evaluateNightPause, isCleanCard, parseCardReply, pruneIndexKeys, pruneMissingShelfFromIndex, rollupOldSessions, stripReasoningPreamble, syncHouseDomainLogs };
