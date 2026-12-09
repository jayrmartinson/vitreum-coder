// workshop_selftest_snapshots.mjs — 11. the self-test: Rewind snapshots and Undo Last Turn (Dec 5, 2026)
// Part of the Workshop Lead; the program starts from workshop_lead.mjs.
// Every file here lives in a throwaway root on the temp drive, with its own fence and its own Archive: nothing in the Demo
// (Program, Archive, Sessions) is read or written.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildConfig, fenceProfile } from "./workshop_config.mjs";
import { makeFence } from "./workshop_fence.mjs";
import { finalizeTurnSnapshot, hashText, recordTurnChange, undoTurnSnapshot } from "./workshop_snapshots.mjs";
import { lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const W = path.win32;

async function snapshotTests(check) {
  // ---- the tracker on its own ----
  check("snapshots: a turn that changed nothing finalizes to null", finalizeTurnSnapshot(new Map()) === null && finalizeTurnSnapshot(undefined) === null, "");
  const m = new Map();
  recordTurnChange(m, { file: "Q:\\P\\src\\a.mjs", existed: true, archive: "Q:\\P\\Backups\\d\\1-a.mjs", beforeText: "one", afterText: "two" });
  recordTurnChange(m, { file: "q:\\p\\SRC\\A.mjs", existed: true, archive: "Q:\\P\\Backups\\d\\2-a.mjs", beforeText: "two", afterText: "three" });
  recordTurnChange(m, { file: "Q:\\P\\src\\new.md", existed: false, archive: null, beforeText: "", afterText: "hi" });
  const fin = finalizeTurnSnapshot(m), a = fin && fin.files[0], nw = fin && fin.files[1];
  check("snapshots: one entry per file (any case); a second edit keeps the pre-turn archive and hash and moves afterHash only",
    fin && fin.v === 1 && !isNaN(Date.parse(fin.createdAt)) && fin.files.length === 2 && a.archive === "Q:\\P\\Backups\\d\\1-a.mjs" && a.existed === true
      && a.beforeHash === hashText("one") && a.afterHash === hashText("three"), JSON.stringify(fin));
  check("snapshots: a file the turn created has existed: false, no archive and no beforeHash", nw && nw.existed === false && nw.archive === null && nw.beforeHash === null && nw.afterHash === hashText("hi"), JSON.stringify(nw));

  // ---- wired into the real turn loop (made-up Coder, made-up tools) ----
  const w0 = mockWorld({ script: (k) => (k === 1 ? { calls: [["read_file", { path: "Program/home.mjs" }]] } : {}) });
  const ev0 = []; const { runTask } = await import("./workshop_run.mjs");
  await runTask({ task: "just a question", mode: "inspect", allowDesk: false, pins: [] }, (e) => ev0.push(e), new AbortController().signal, w0.io);
  const t0 = lastThread(w0).turns[0], done0 = ev0.find((e) => e.type === "done");
  check("snapshots: a read-only turn saves snapshot: null, and its done event says hasSnapshot: false", t0.snapshot === null && done0 && done0.hasSnapshot === false, JSON.stringify({ s: t0.snapshot, d: done0 }));
  const w1 = mockWorld({
    script: (k) => (k <= 2 ? { calls: [["edit_file", { path: "Program/a.mjs", old_text: k === 1 ? "x" : "y", new_text: k === 1 ? "y" : "z" }]] } : {}),
    tool: (name, args, ctx) => {                                                       // what applyChange does after a change passes its checks
      const k = ctx.snapshot.size ? 2 : 1;
      recordTurnChange(ctx.snapshot, { file: "D:\\Demo\\Program\\a.mjs", existed: true, archive: `D:\\Demo\\Archive\\2026-12-05-workshop\\0${k}-a.mjs`, beforeText: k === 1 ? "x" : "y", afterText: k === 1 ? "y" : "z" });
      return { content: "Edited.", ok: true };
    },
  });
  await runMock(w1, { task: "edit twice" });
  const t1 = lastThread(w1).turns[0], f1 = t1.snapshot && t1.snapshot.files;
  check("snapshots: runTask starts each turn with an empty snapshot map and saves the finalized snapshot on the turn",
    f1 && f1.length === 1 && f1[0].archive.endsWith("01-a.mjs") && f1[0].beforeHash === hashText("x") && f1[0].afterHash === hashText("z"), JSON.stringify(t1.snapshot));
  const toolsSrc = readFileSync(path.join(HERE, "workshop_tools.mjs"), "utf8");
  const okAt = toolsSrc.lastIndexOf("ctx.changed.add(lowAbs);"), recAt = toolsSrc.indexOf("recordTurnChange(ctx.snapshot"), failAt = toolsSrc.indexOf("return { content: `Error: node --check failed after the change");
  check("snapshots: applyChange records a change only on success (after the syntax check), beside ctx.changed",
    recAt > 0 && toolsSrc.split("recordTurnChange(ctx.snapshot").length === 2 && recAt > okAt && recAt > failAt && /if \(ctx\.snapshot\) recordTurnChange\(ctx\.snapshot, \{ file: abs, existed: before !== null, archive: arch, beforeText: before \?\? "", afterText: after \}\)/.test(toolsSrc), String(recAt));

  // ---- Undo Last Turn, on a throwaway root ----
  const tmp = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "wl-snap-")));
  try {
    const root = W.join(tmp, "Proj"), src = W.join(root, "src"), lab = W.join(root, "Lab"), arch = W.join(root, "Backups");
    for (const d of [src, lab, arch, W.join(root, "Alice")]) mkdirSync(d, { recursive: true });
    const kf = makeFence(fenceProfile(buildConfig({ root, folders: { app: "Lab", code: "src", archive: "Backups", allowed: ["src", "Lab", "Backups"], notes: [], noWrite: [], extraRoots: [] }, privacy: { companions: ["alice"] } }, lab)));
    let seq = 0;
    const backup = (abs) => { const d = W.join(arch, "2026-12-05-workshop"); mkdirSync(d, { recursive: true }); const dest = W.join(d, `${String(++seq).padStart(3, "0")}-${W.basename(abs)}`); copyFileSync(abs, dest); return dest; };
    const saved = [];
    const opts = (more = {}) => ({ fence: kf.fence, rel: kf.rel, archiveDir: arch, backup, save: (t) => saved.push(JSON.parse(JSON.stringify(t))), ...more });
    // a made-up turn, as applyChange would leave it: archive, write, record
    const change = (snap, file, after) => {
      const existed = existsSync(file), before = existed ? readFileSync(file, "utf8") : null, a = existed ? backup(file) : null;
      writeFileSync(file, after, "utf8");
      recordTurnChange(snap, { file, existed, archive: a, beforeText: before ?? "", afterText: after });
    };
    const threadOf = (snap, extraTurns = []) => ({ id: "t", turns: [...extraTurns, { n: extraTurns.length + 1, allowDesk: false, snapshot: finalizeTurnSnapshot(snap) }] });
    const ORIGINAL = "\uFEFFline one\r\nline two — ünïcode\r\n";

    // 2. an existing file edited twice in one turn: Undo puts back the very first original, byte for byte
    const fa = W.join(src, "app.mjs"); writeFileSync(fa, ORIGINAL, "utf8");
    const origBytes = readFileSync(fa);
    const s2 = new Map(); change(s2, fa, "edit one\n"); change(s2, fa, "edit two\n");
    const th2 = threadOf(s2), firstArchive = th2.turns[0].snapshot.files[0].archive;
    const r2 = await undoTurnSnapshot(th2, 1, opts());
    const backedUp = r2.backups && r2.backups[0] && readFileSync(r2.backups[0].archive, "utf8");
    check("undo: an existing file edited twice in a turn is restored byte for byte from the first (pre-turn) archive",
      r2.ok && r2.status === 200 && readFileSync(fa).equals(origBytes) && readFileSync(firstArchive).equals(origBytes) && r2.restored.length === 1 && r2.removed.length === 0, JSON.stringify(r2));
    check("undo: the post-turn version is archived before it is replaced, and the turn is marked undone and saved",
      backedUp === "edit two\n" && th2.turns[0].undone && th2.turns[0].undone.at === r2.undoneAt && saved.length === 1 && saved[0].turns[0].undone.restored[0] === "src/app.mjs", JSON.stringify(th2.turns[0].undone));
    check("undo: no temporary files are left beside a restored file", readdirSync(src).filter((n) => /\.undo-/.test(n)).length === 0, readdirSync(src).join(", "));

    // 5. undoing it again is refused
    const r5 = await undoTurnSnapshot(th2, 1, opts());
    check("undo: a turn already undone is refused (409) and nothing changes", !r5.ok && r5.status === 409 && r5.alreadyUndone && readFileSync(fa).equals(origBytes) && saved.length === 1, JSON.stringify(r5));

    // 3. a file the turn created is removed, after its post-turn copy is archived
    const fn = W.join(src, "brand-new.md");
    const s3 = new Map(); change(s3, fn, "made in the turn\n"); change(s3, fn, "made in the turn, then edited\n");
    const th3 = threadOf(s3);
    check("undo: a file created then edited in one turn stays existed: false", th3.turns[0].snapshot.files[0].existed === false && th3.turns[0].snapshot.files[0].archive === null, JSON.stringify(th3.turns[0].snapshot));
    const r3 = await undoTurnSnapshot(th3, 1, opts());
    check("undo: a file the turn created is removed, and its post-turn content is archived first",
      r3.ok && !existsSync(fn) && r3.removed[0] === "src/brand-new.md" && r3.backups.length === 1 && readFileSync(r3.backups[0].archive, "utf8") === "made in the turn, then edited\n", JSON.stringify(r3));

    // 4. an edit by hand after the turn: a conflict (nothing touched) unless forced
    const fb = W.join(src, "b.json"), fc = W.join(src, "c.md");
    writeFileSync(fb, '{"a":1}\n'); writeFileSync(fc, "c before\n");
    const s4 = new Map(); change(s4, fb, '{"a":2}\n'); change(s4, fc, "c after\n");
    const th4 = threadOf(s4);
    writeFileSync(fb, '{"a":3, "hand":true}\n');
    const nArch = readdirSync(W.join(arch, "2026-12-05-workshop")).length;
    const r4 = await undoTurnSnapshot(th4, 1, opts());
    check("undo: a file changed after the turn is a conflict (409) listing it; no file is touched and nothing is archived or saved",
      !r4.ok && r4.status === 409 && r4.conflict === true && JSON.stringify(r4.conflicts) === '["src/b.json"]' && readFileSync(fb, "utf8") === '{"a":3, "hand":true}\n'
        && readFileSync(fc, "utf8") === "c after\n" && !th4.turns[0].undone && readdirSync(W.join(arch, "2026-12-05-workshop")).length === nArch, JSON.stringify(r4));
    const r4f = await undoTurnSnapshot(th4, 1, opts({ force: true }));
    check("undo: with force the same undo goes ahead, and the hand edit is archived first",
      r4f.ok && readFileSync(fb, "utf8") === '{"a":1}\n' && readFileSync(fc, "utf8") === "c before\n" && th4.turns[0].undone.forced === true
        && r4f.backups.some((x) => readFileSync(x.archive, "utf8") === '{"a":3, "hand":true}\n'), JSON.stringify(r4f));
    const fd = W.join(src, "d.md"); writeFileSync(fd, "d\n");
    const s4b = new Map(); change(s4b, fd, "d2\n"); rmSync(fd);
    const r4b = await undoTurnSnapshot(threadOf(s4b), 1, opts());
    check("undo: a file the turn left that has since been deleted is a conflict too", !r4b.ok && r4b.conflict && r4b.conflicts[0] === "src/d.md" && !existsSync(fd), JSON.stringify(r4b));

    // 6. only the latest turn
    const fe = W.join(src, "e.md"); writeFileSync(fe, "e\n");
    const s6 = new Map(); change(s6, fe, "e2\n");
    const th6 = { id: "t6", turns: [{ n: 1, allowDesk: false, snapshot: finalizeTurnSnapshot(s6) }, { n: 2, allowDesk: false, snapshot: null }] };
    const r6 = await undoTurnSnapshot(th6, 1, opts()), r6b = await undoTurnSnapshot(th6, 2, opts()), r6c = await undoTurnSnapshot(th6, 9, opts());
    check("undo: a turn that is not the thread's latest is refused (409), and the file stays", !r6.ok && r6.status === 409 && r6.notLatest && readFileSync(fe, "utf8") === "e2\n" && !th6.turns[0].undone, JSON.stringify(r6));
    check("undo: a latest turn with no snapshot (400) and a missing turn (404) are refused", !r6b.ok && r6b.status === 400 && !r6c.ok && r6c.status === 404, JSON.stringify([r6b, r6c]));

    // 7. the fence and the Archive: refused before anything is touched
    const fake = (file, extra = {}) => ({ file, existed: false, archive: null, beforeHash: null, afterHash: hashText(""), ...extra });
    const fenced = [W.join(lab, "workshop_lead.mjs"), W.join(lab, "AGENTS.md"), W.join(lab, "Sessions", "x.json"), W.join(lab, "Shelf", "01.md"), W.join(lab, "Index", "cards.json"), W.join(lab, "locales", "en.json"),
      W.join(arch, "x.md"), W.join(root, "Alice", "notes.md"), W.join(root, "Alice", "Desk", "anchor.md"), W.join(src, "Journal", "x.md"), W.join(src, "run.bat"), W.join(tmp, "outside.md"), W.join(src, "..", "..", "outside.md")];
    writeFileSync(W.join(tmp, "outside.md"), "");
    const leaks = [];
    for (const f of fenced) {
      const th = { id: "f", turns: [{ n: 1, allowDesk: false, snapshot: { v: 1, createdAt: "", files: [fake(W.join(src, "ok.md")), fake(f)] } }] };
      writeFileSync(W.join(src, "ok.md"), "");
      const r = await undoTurnSnapshot(th, 1, opts());
      if (r.ok || r.status !== 403 || !existsSync(W.join(src, "ok.md"))) leaks.push(`${f}: ${JSON.stringify(r)}`);
    }
    check(`undo: every fenced path is refused (403) before any file is touched (${fenced.length} paths: app files, Sessions, Shelf, Index, locales, Archive, companions, private words, outside the root)`, !leaks.length, leaks.join(" | "));
    const deskFile = W.join(root, "Alice", "Desk", "anchor.md"); mkdirSync(W.dirname(deskFile), { recursive: true }); writeFileSync(deskFile, "desk after\n");
    const deskOpen = await undoTurnSnapshot({ id: "d", turns: [{ n: 1, allowDesk: true, snapshot: { v: 1, createdAt: "", files: [fake(deskFile, { afterHash: hashText("desk after\n") })] } }] }, 1, opts());
    check("undo: a Desk file is undone only when the turn itself had the Desk open", deskOpen.ok && !existsSync(deskFile), JSON.stringify(deskOpen));

    const fg = W.join(src, "g.md"); writeFileSync(fg, "g after\n");
    const outsideArch = W.join(tmp, "evil-original.md"); writeFileSync(outsideArch, "g before\n");
    const inArchTop = W.join(arch, "loose.md"); writeFileSync(inArchTop, "g before\n");
    const deleted = W.join(arch, "deleted-threads", "x.json"); mkdirSync(W.dirname(deleted), { recursive: true }); writeFileSync(deleted, "g before\n");
    const badArchives = [outsideArch, W.join(arch, "2026-12-05-workshop", "..", "..", "..", "evil-original.md"), inArchTop, deleted, W.join(arch, "2026-12-05-workshop", "missing.md"), "relative\\x.md", "\\\\server\\share\\x.md", ""];
    const archLeaks = [];
    for (const archive of badArchives) {
      const th = { id: "g", turns: [{ n: 1, allowDesk: false, snapshot: { v: 1, createdAt: "", files: [{ file: fg, existed: true, archive, beforeHash: hashText("g before\n"), afterHash: hashText("g after\n") }] } }] };
      const r = await undoTurnSnapshot(th, 1, opts());
      if (r.ok || r.status !== 403 || readFileSync(fg, "utf8") !== "g after\n") archLeaks.push(`${archive}: ${JSON.stringify(r)}`);
    }
    check(`undo: an archived original outside <Archive>\\<dated folder>\\ (traversal, loose, deleted-threads, missing, relative, network) is refused (${badArchives.length} tries)`, !archLeaks.length, archLeaks.join(" | "));
    const tampered = backup(fg); writeFileSync(tampered, "not what it was\n");
    const rT = await undoTurnSnapshot({ id: "g", turns: [{ n: 1, allowDesk: false, snapshot: { v: 1, createdAt: "", files: [{ file: fg, existed: true, archive: tampered, beforeHash: hashText("g before\n"), afterHash: hashText("g after\n") }] } }] }, 1, opts());
    check("undo: an archived original whose bytes no longer match the pre-turn hash is refused, and the file stays", !rT.ok && rT.status === 409 && readFileSync(fg, "utf8") === "g after\n", JSON.stringify(rT));

    // the note in the Coder's window (Dec 5, 2026): on the undone turn's closing assistant message, roles left as they were
    const validRoles = (ms) => {
      if (!Array.isArray(ms) || !ms.length || ms[0].role !== "system") return "no system message first";
      for (let i = 1; i < ms.length; i++) {
        const m = ms[i], p = ms[i - 1], callsPrev = p.role === "assistant" && Array.isArray(p.tool_calls) && p.tool_calls.length;
        if (m.role === "system") return `system at ${i}`;
        if (m.role === "user" && !(p.role === "system" || (p.role === "assistant" && !callsPrev))) return `user after ${p.role} at ${i}`;
        if (m.role === "assistant" && !(p.role === "user" || p.role === "tool")) return `assistant after ${p.role} at ${i}`;
        if (m.role === "tool" && !(callsPrev || p.role === "tool")) return `tool after ${p.role} at ${i}`;
      }
      const last = ms[ms.length - 1];
      return last.role === "assistant" && !(last.tool_calls && last.tool_calls.length) ? "" : "does not end on a closing assistant message";
    };
    const call = (id) => [{ id, type: "function", function: { name: "edit_file", arguments: "{}" } }];
    const fx = W.join(src, "x.md"); writeFileSync(fx, "x before\n");
    const s8 = new Map(); change(s8, fx, "x after\n"); change(s8, W.join(src, "made.md"), "new\n");
    const window8 = () => [{ role: "system", content: "sys" },
      { role: "user", content: "# Task from Riley\nfirst", user: true, turn: 1 }, { role: "assistant", content: "", tool_calls: call("a1"), turn: 1 }, { role: "tool", tool_call_id: "a1", content: "ok", turn: 1 }, { role: "assistant", content: "Report one.", turn: 1 },
      { role: "user", content: "# Follow-up (turn 2) from Riley\nsecond", user: true, turn: 2 }, { role: "assistant", content: "", tool_calls: call("b1"), turn: 2 }, { role: "tool", tool_call_id: "b1", content: "ok", turn: 2 }, { role: "assistant", content: "Report two.", turn: 2 }];
    const th8 = { id: "t8", v: 3, title: "undo note", turns: [{ n: 1, allowDesk: false, snapshot: null, report: "Report one.", copy: "copy one" }, { n: 2, allowDesk: false, snapshot: finalizeTurnSnapshot(s8), report: "Report two.", copy: "copy two", status: "done", mode: "build", task: "second" }], messages: window8(), changed: [], desk: {} };
    const r8 = await undoTurnSnapshot(th8, 2, opts());
    const ms8 = th8.messages, closing = ms8[ms8.length - 1].content;
    check("undo note: the undone turn's closing assistant message ends with the note, naming the restored and removed files by relative path",
      r8.ok && closing.startsWith("Report two.\n\n[Workshop note: Turn 2 was undone by the user. Restored: src/x.md. Removed: src/made.md. Those changes are no longer on disk; re-read files before editing.]")
        && !closing.includes(tmp) && th8.turns[1].undone.noted === true, closing);
    check("undo note: user/assistant/tool order is unchanged (same count, one system message first, nothing else touched)",
      ms8.length === window8().length && validRoles(ms8) === "" && JSON.stringify(ms8.slice(0, -1)) === JSON.stringify(window8().slice(0, -1)), validRoles(ms8) || JSON.stringify(ms8.map((m) => m.role)));
    check("undo note: turn.report and turn.copy are left alone", th8.turns[1].report === "Report two." && th8.turns[1].copy === "copy two", JSON.stringify(th8.turns[1]).slice(0, 200));
    const savedNote = saved[saved.length - 1];
    check("undo note: it is in the thread that was saved", savedNote.id === "t8" && savedNote.messages[savedNote.messages.length - 1].content === closing, "");
    // the next turn: the Coder's first request carries the note on an assistant message, with the order still valid
    const w9 = mockWorld({ threads: new Map([["t8", JSON.stringify(th8)]]) });
    await runMock(w9, { task: "carry on", threadId: "t8" });
    const sent = w9.log.main[0] ? w9.log.main[0].messages : [];
    const noteMsg = sent.find((m) => String(m.content || "").includes("[Workshop note: Turn 2 was undone by the user."));
    check("undo note: the next turn's request to the Coder carries it on an assistant message, and the order is still valid",
      noteMsg && noteMsg.role === "assistant" && validRoles(sent.slice(0, -1)) === "" && sent[sent.length - 1].role === "user", JSON.stringify(sent.map((m) => m.role)));
    // no window, an empty one, or none for that turn: the undo still works, and nothing is added
    const noWin = [];
    for (const [label, messages] of [["null", null], ["empty", []], ["no assistant for the turn", [{ role: "system", content: "sys" }, { role: "user", content: "q", turn: 1 }, { role: "assistant", content: "Report one.", turn: 1 }]]]) {
      const f = W.join(src, `nw-${noWin.length}.md`); writeFileSync(f, "before\n");
      const sn = new Map(); change(sn, f, "after\n");
      const before = JSON.stringify(messages);
      const th = { id: "n", turns: [{ n: 1, allowDesk: false, snapshot: null }, { n: 2, allowDesk: false, snapshot: finalizeTurnSnapshot(sn) }], messages };
      const r = await undoTurnSnapshot(th, 2, opts());
      noWin.push(r.ok && readFileSync(f, "utf8") === "before\n" && JSON.stringify(th.messages) === before && !th.turns[1].undone.noted ? "" : `${label}: ${JSON.stringify(r)} ${JSON.stringify(th.messages)}`);
    }
    check("undo note: with no window, an empty one, or no assistant message for the turn, the undo still succeeds and the window is unchanged", noWin.every((x) => !x), noWin.filter(Boolean).join(" | "));

    // the server route and the page
    const server = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8"), deck = readFileSync(path.join(HERE, "workshop_page_script_deck.mjs"), "utf8");
    check("undo: POST /api/session/undo refuses while a task runs (409) and reads { id, turn, force }",
      /u\.pathname === "\/api\/session\/undo"\) \{\r?\n\s+if \(active\) return json\(409/.test(server) && /undoTurnSnapshot\(t, b\.turn, \{ force: b\.force === true, save: saveThread \}\)/.test(server), "");
    check("undo: the page shows the snapshot, a data-undo-turn button on the latest turn only, asks on a conflict, then reopens the thread",
      deck.includes("b.dataset.undoTurn = String(tu.n)") && deck.includes("el !== $(\"turns\").lastElementChild") && /x\.j\.conflict\) \{\s*if \(!\(await vConfirm\(\{ title: t\("undo\.title"\), message: t\("undo\.conflict"[^\n]*danger: true \}\)\)\) \{/.test(deck) && deck.includes("x = await go(true);") && deck.includes("await openThread(id);"), "");
    const loc = W.join(HERE, "locales"), en = JSON.parse(readFileSync(W.join(loc, "en.json"), "utf8").replace(/^\uFEFF/, ""));
    const undoKeys = Object.keys(en).filter((k) => k.startsWith("undo."));
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
    const bad = readdirSync(loc).filter((f) => f.endsWith(".json")).flatMap((f) => { const d = JSON.parse(readFileSync(W.join(loc, f), "utf8").replace(/^\uFEFF/, "")); return undoKeys.filter((k) => typeof d[k] !== "string" || ph(d[k]) !== ph(en[k])).map((k) => `${f}:${k}`); });
    check(`undo: all ${undoKeys.length} undo.* words are in all 13 language files with the same {placeholders}`, undoKeys.length >= 12 && readdirSync(loc).filter((f) => f.endsWith(".json")).length === 13 && !bad.length, bad.join(", "));
  } finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
}

export { snapshotTests };
