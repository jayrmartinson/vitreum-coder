// workshop_snapshots.mjs — Rewind: a per-turn snapshot of the files a turn changed, and Undo Last Turn
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (Dec 5, 2026).
//
// While a turn runs, applyChange (workshop_tools.mjs) calls recordTurnChange after every change that passed its checks.
// The first change to a file in the turn keeps how the file was before the turn (whether it existed, the archived
// original and its hash); later changes to the same file in the same turn only move afterHash forward. When the turn
// ends, finalizeTurnSnapshot turns the map into what is saved on the turn (null when nothing was changed: a pure
// question-and-answer turn saves no snapshot at all).
//
// undoTurnSnapshot puts the files of the thread's LATEST turn back the way they were before it, and only:
//  - when every file is one the fence lets the Workshop write (the turn's own Desk setting), and every archived
//    original is a file inside the Archive folder (no path tricks) whose bytes still hash to the pre-turn hash;
//  - when every file on disk is still exactly what the turn left (afterHash). Otherwise nothing is touched and the
//    answer lists the files changed since (conflict); { force: true } goes ahead anyway;
//  - never destructively: each file's current (post-turn) bytes are archived first, then the original is copied back
//    through a temporary file and renamed over it; a file the turn created is removed (after its archive copy).
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, readFileSync, realpathSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { activeProject } from "./workshop_projects.mjs";
import { FenceError, fence as liveFence, rel as liveRel } from "./workshop_fence.mjs";
import { archiveCopy, redact } from "./workshop_helpers.mjs";

const W = path.win32;
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const hashText = (text) => sha256(Buffer.from(String(text ?? ""), "utf8"));
const hashFile = (f) => sha256(readFileSync(f));
const keyOf = (file) => W.resolve(String(file)).toLowerCase();

// ---- while a turn runs ----
function recordTurnChange(snapMap, { file, existed, archive, beforeText, afterText } = {}) {
  if (!(snapMap instanceof Map) || typeof file !== "string" || !file) return null;
  const key = keyOf(file), afterHash = hashText(afterText);
  const had = snapMap.get(key);
  if (had) { had.afterHash = afterHash; return had; }                                    // same turn, same file: keep the pre-turn state
  const entry = { file, existed: Boolean(existed), archive: archive || null, beforeHash: existed ? hashText(beforeText) : null, afterHash };
  snapMap.set(key, entry);
  return entry;
}
function finalizeTurnSnapshot(snapMap) {
  if (!(snapMap instanceof Map) || snapMap.size === 0) return null;
  return { v: 1, createdAt: new Date().toISOString(), files: [...snapMap.values()].map((e) => ({ ...e })) };
}

// ---- telling the Coder ----
// thread.messages is the Coder's own window: one system message, then each turn's user message, its assistant/tool
// rounds, and an assistant message that closes the turn (the report, or "This turn ended before a report"). A separate
// note would be dropped (note: true messages are left out when the next turn loads the window) or would break the
// user/assistant order local chat templates expect, so the note is added to the end of the undone turn's closing
// assistant message. Relative paths only, through redact(). No window, or no assistant message for the turn: nothing.
function undoNoteText(n, restored, removed) {
  const list = (a) => (a.length ? a.join(", ") : "none");
  return redact(`[Workshop note: Turn ${n} was undone by the user. Restored: ${list(restored)}. Removed: ${list(removed)}. Those changes are no longer on disk; re-read files before editing.]`);
}
function noteUndoInMessages(thread, n, restored, removed) {
  const ms = thread && Array.isArray(thread.messages) ? thread.messages : null;
  if (!ms || !ms.length) return false;
  let at = -1;
  for (let i = ms.length - 1; i >= 0; i--) {
    const m = ms[i];
    if (!m || m.role !== "assistant" || m.note) continue;
    if (m.turn === n || (m.turn == null && i === ms.length - 1)) { at = i; break; }   // old windows carry no turn numbers: only the last message counts
  }
  if (at < 0) return false;
  const m = ms[at], body = typeof m.content === "string" ? m.content : "";
  ms[at] = { ...m, content: `${body}${body ? "\n\n" : ""}${undoNoteText(n, restored, removed)}` };
  return true;
}

// ---- Undo Last Turn ----
const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });
const inside = (p, dir) => { const a = W.resolve(p).toLowerCase(), d = W.resolve(dir).toLowerCase().replace(/\\+$/, ""); return a.startsWith(d + "\\"); };

// the archived original must be a plain file inside <Archive>\<dated folder>\ (never deleted-threads), by name and by real path
function archiveProblem(archive, archiveDir) {
  if (typeof archive !== "string" || !archive.trim()) return "has no archived original";
  if (!W.isAbsolute(archive) || /^\\\\/.test(archive)) return "has an archive path that is not a plain absolute path";
  if (!inside(archive, archiveDir)) return "has an archive path outside the Archive folder";
  const parts = W.relative(W.resolve(archiveDir), W.resolve(archive)).split("\\").filter(Boolean);
  if (parts.length < 2 || parts[0].toLowerCase() === "deleted-threads") return "has an archive path the Workshop's backups never use";
  if (!existsSync(archive)) return "has lost its archived original";
  let st; try { st = lstatSync(archive); } catch { return "has an archived original that cannot be read"; }
  if (!st.isFile()) return "has an archived original that is not a plain file";
  try { if (!inside(realpathSync.native(archive), realpathSync.native(archiveDir))) return "has an archived original that really lives outside the Archive folder"; }
  catch { return "has an archived original that could not be resolved safely"; }
  return null;
}

// opts: { force, save(thread), fence(p, opts), rel(abs), archiveDir, backup(abs) -> archive path, now() }
// The Demo uses its own fence, Archive, archiveCopy and saveThread; the self-test passes made-up ones (a throwaway root).
async function undoTurnSnapshot(thread, turnNumber, opts = {}) {
  const fenceFn = opts.fence || liveFence, relFn = opts.rel || liveRel, archiveDir = opts.archiveDir || activeProject().archiveDir, backup = opts.backup || archiveCopy;
  const save = opts.save || (await import("./workshop_run.mjs")).saveThread;
  const now = opts.now || (() => new Date());
  if (!thread || !Array.isArray(thread.turns) || !thread.turns.length) return fail(404, "That thread has no turns.");
  const n = Number(turnNumber);
  if (!Number.isInteger(n) || n < 1) return fail(400, "That is not a turn number.");
  const turn = thread.turns.find((t) => t && t.n === n);
  if (!turn) return fail(404, `Turn ${n} is not in this thread.`);
  if (turn !== thread.turns[thread.turns.length - 1]) return fail(409, `Only the latest turn can be undone (turn ${n} is not the latest).`, { notLatest: true });
  if (turn.undone) return fail(409, `Turn ${n} was already undone.`, { alreadyUndone: true });
  const files = turn.snapshot && Array.isArray(turn.snapshot.files) ? turn.snapshot.files : [];
  if (!files.length) return fail(400, `Turn ${n} changed no files, so there is nothing to undo.`);

  // 1. every file: the fence (write, with the turn's own Desk setting) and its archived original
  const plan = [];
  for (const e of files) {
    if (!e || typeof e.file !== "string") return fail(400, "The snapshot of that turn is damaged.");
    let abs;
    try { abs = fenceFn(e.file, { write: true, allowDesk: !!turn.allowDesk }); }
    catch (err) { return fail(403, `Undo refused${err instanceof FenceError ? "" : " (the path could not be checked)"}: ${err.message}`, { fenced: true }); }
    if (String(abs).toLowerCase() !== W.resolve(e.file).toLowerCase()) return fail(403, `Undo refused: ${e.file} now points somewhere else (${abs}).`, { fenced: true });
    const name = relFn(abs);
    if (e.existed) {
      const why = archiveProblem(e.archive, archiveDir);
      if (why) return fail(403, `Undo refused: ${name} ${why}.`, { fenced: true });
      if (typeof e.beforeHash !== "string" || hashFile(e.archive) !== e.beforeHash) return fail(409, `Undo refused: the archived original of ${name} no longer matches how the file was before turn ${n}.`);
    }
    plan.push({ e, abs, name });
  }

  // 2. changed since the turn? (nothing on disk is touched when there is a conflict and no force)
  const conflicts = [];
  for (const p of plan) {
    const there = existsSync(p.abs);
    let same;
    if (!there) same = false;                                                           // the turn left a file there; it is gone
    else { try { same = lstatSync(p.abs).isFile() && hashFile(p.abs) === p.e.afterHash; } catch { same = false; } }
    p.there = there;
    if (!same) conflicts.push(p.name);
  }
  if (conflicts.length && !opts.force) return fail(409, `Changed since turn ${n}: ${conflicts.join(", ")}. Nothing was undone.`, { conflict: true, conflicts });

  // 3. archive every file's current bytes first (if one copy fails, nothing has been changed yet)
  const backups = [];
  try {
    for (const p of plan) if (p.there && lstatSync(p.abs).isFile()) { p.backup = backup(p.abs); backups.push({ file: p.name, archive: p.backup }); }
  } catch (err) { return fail(500, `Could not archive the current files before undoing, so nothing was changed: ${err.message}`, { backups }); }

  // 4. put each file back: the original through a temporary file renamed over it, or a file the turn created removed
  const restored = [], removed = [];
  try {
    for (const p of plan) {
      if (p.e.existed) {
        const tmp = `${p.abs}.undo-${randomBytes(4).toString("hex")}.tmp`;
        copyFileSync(p.e.archive, tmp);
        if (hashFile(tmp) !== p.e.beforeHash) { try { unlinkSync(tmp); } catch {} throw new Error(`the copy of ${p.name}'s original did not match; ${p.name} was left as it was`); }
        renameSync(tmp, p.abs);
        restored.push(p.name);
      } else if (existsSync(p.abs)) { unlinkSync(p.abs); removed.push(p.name); }
    }
  } catch (err) {
    return fail(500, `Undo stopped part way: ${err.message}. Restored: ${restored.join(", ") || "none"}; removed: ${removed.join(", ") || "none"}. The files as they were after the turn are archived.`, { restored, removed, backups });
  }

  const at = now().toISOString();
  turn.undone = { at, restored, removed, backups, forced: Boolean(opts.force && conflicts.length) };
  thread.updated = at;
  try { if (noteUndoInMessages(thread, n, restored, removed)) turn.undone.noted = true; } catch {}       // the files are back either way
  try { save(thread); }
  catch (err) { return fail(500, `The files were put back, but the thread could not be saved: ${err.message}`, { restored, removed, backups }); }
  return { ok: true, status: 200, restored, removed, backups, undoneAt: at };
}

export { finalizeTurnSnapshot, hashText, noteUndoInMessages, recordTurnChange, undoNoteText, undoTurnSnapshot };
