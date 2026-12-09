// workshop_threads.mjs — 8. threads for the side list: list, rename, pin (inside Workshop\Sessions), delete (moved to <archive>\deleted-threads)
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { copyFileSync, constants, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ARCHIVE, W } from "./workshop_consts.mjs";
import { activeProject } from "./workshop_projects.mjs";
// the active project's folders (the Demo: Workshop\Sessions, Workshop\Shelf, Workshop\Index, Archive\deleted-threads; Dec 7, 2026)
const SD = () => activeProject().sessionsDir;
import { sessionSummary, shouldExportToShelf, summaryPath } from "./workshop_window.mjs";
import { asThread, autoTitle } from "./workshop_run.mjs";
import { pruneIndexKeys } from "./workshop_memory_keeper.mjs";

// ======================================================================================================================
// 8. THREADS (the side list): list, rename, pin, delete
// ======================================================================================================================
// Every one of these stays inside Workshop\Sessions\ (the self-test points them at a throwaway folder instead): the id
// must be letters, digits, _ and - only, so it can't climb out, and nothing is ever erased (delete moves the files
// into <archive>\deleted-threads\; Pass 5A, Nov 21, 2026 — before that it was Sessions\Deleted\).
// Pinning is kept in the thread's own file (pinned: true), so old files load as they are.
const THREAD_ID = /^[\w-]+$/;
function threadPathIn(dir, id) {
  if (typeof id !== "string" || !THREAD_ID.test(id)) throw new Error("That is not a thread id.");
  return path.join(dir, `${id}.json`);
}
function readThreadIn(dir, id) {
  const f = threadPathIn(dir, id);
  if (!existsSync(f)) throw new Error("That thread was not found (it may have been deleted).");
  return asThread(JSON.parse(readFileSync(f, "utf8")));
}
function saveThreadIn(dir, t) {
  const f = threadPathIn(dir, t.id), tmp = f + ".tmp";
  writeFileSync(tmp, JSON.stringify(t, null, 2), "utf8");
  renameSync(tmp, f);
}
const summaryLine = (report) => {                                               // the first line of "1. Summary", for the side list's search
  const m = String(report || "").match(/#+\s*1\.?\s*Summary[^\n]*\n+([^\n#][^\n]*)/i);
  return (m ? m[1] : "").replace(/[*_`]/g, "").trim().slice(0, 160);
};
function listThreads(dir = SD()) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir)) {
    if (!/^[\w-]+\.json$/.test(f)) continue;
    try {
      const t = asThread(JSON.parse(readFileSync(path.join(dir, f), "utf8"))), last = t.turns[t.turns.length - 1] || {};
      const preview = summaryLine(last.report);
      out.push({ id: t.id, title: t.title, created: t.created, updated: t.updated, turns: t.turns.length, mode: last.mode, status: last.status,
        changed: (t.changed || []).length, pinned: !!t.pinned, preview,
        find: [t.title, preview, ...t.turns.map((x) => autoTitle(x.task))].join(" · ").toLowerCase().slice(0, 1200) });
    } catch {}
  }
  return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated))).slice(0, 300);
}
function renameThread(id, title, dir = SD()) {
  const t = readThreadIn(dir, id), clean = String(title || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) throw new Error("The new name is empty.");
  t.title = clean; saveThreadIn(dir, t); return clean;
}
function pinThread(id, pinned, dir = SD(), opts = {}) {
  const t = readThreadIn(dir, id);
  if (pinned) { t.pinned = true; t.pinnedAt = new Date().toISOString(); } else { delete t.pinned; delete t.pinnedAt; }
  saveThreadIn(dir, t);
  const shelfDir = opts.shelfDir || (dir === SD() ? activeProject().shelfDir : null);
  const indexDir = opts.indexDir || (dir === SD() ? activeProject().indexDir : null);
  if (shelfDir) {
    const sum = path.join(shelfDir, `20_session_${id}.md`);
    if (shouldExportToShelf(t)) {
      const text = sessionSummary(t);
      if (text) {
        mkdirSync(shelfDir, { recursive: true });
        const tmp = sum + ".tmp";
        writeFileSync(tmp, text, "utf8");
        renameSync(tmp, sum);
      }
    } else {
      if (existsSync(sum)) { try { unlinkSync(sum); } catch {} }
      if (indexDir) { try { pruneIndexKeys(indexDir, [`Shelf/20_session_${id}.md`]); } catch {} }
    }
  }
  return !!pinned;
}
// "Delete" moves the thread into <archive>\deleted-threads\ (nothing is erased; Riley empties that folder himself).
// A move is a rename; if the archive is on another drive, a copy that is checked (same size) before the original goes.
const DELETED_THREADS = W.join(ARCHIVE, "deleted-threads");
function moveFile(from, to) {
  try { renameSync(from, to); return; } catch (e) { if (e.code !== "EXDEV") throw e; }
  copyFileSync(from, to, constants.COPYFILE_EXCL);
  if (statSync(to).size !== statSync(from).size) throw new Error("the copy in the archive came out short, so the thread was left where it was");
  unlinkSync(from);
}
// Only the real Sessions folder empties into the archive; any other folder (the self-test's throwaway one) keeps its own
// Deleted\ beside it, so a test can never put a file in the real archive.
function deleteThread(id, dir = SD(), bin = dir === SD() ? activeProject().deletedDir : path.join(dir, "Deleted"), opts = {}) {
  const f = threadPathIn(dir, id);
  if (!existsSync(f)) throw new Error("That thread was not found.");
  mkdirSync(bin, { recursive: true });
  let dest = path.join(bin, `${id}.json`), k = 2;
  while (existsSync(dest)) dest = path.join(bin, `${id}-${k++}.json`);
  moveFile(f, dest);
  const rec = path.join(dir, `${id}.record.jsonl`);                              // the word-for-word record goes with it
  if (existsSync(rec)) { try { moveFile(rec, dest.replace(/\.json$/, ".record.jsonl")); } catch {} }
  const shelfDir = opts.shelfDir || (dir === SD() ? activeProject().shelfDir : null);
  const indexDir = opts.indexDir || (dir === SD() ? activeProject().indexDir : null);
  if (shelfDir) {                                                                // move Shelf summary and prune index so recall stops finding it immediately
    const sum = opts.shelfDir ? path.join(shelfDir, `20_session_${id}.md`) : summaryPath(id);
    if (existsSync(sum)) { try { moveFile(sum, dest.replace(/\.json$/, ".summary.md")); } catch {} }
  }
  if (indexDir) {
    try { pruneIndexKeys(indexDir, [`Shelf/20_session_${id}.md`]); } catch {}
  }
  return dest;
}

export { DELETED_THREADS, deleteThread, listThreads, pinThread, renameThread };
