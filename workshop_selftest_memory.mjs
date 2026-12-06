// workshop_selftest_memory.mjs -- Self-tests for self-maintaining background memory (no GPU, temp folders only)
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMemoryKeeper, evaluateNightPause, parseCardReply, pruneMissingShelfFromIndex, rollupOldSessions } from "./workshop_memory_keeper.mjs";
import { deleteThread, pinThread } from "./workshop_threads.mjs";
import { shouldExportToShelf } from "./workshop_window.mjs";

async function memoryTests(check) {
  // 1. Strict parser ignores "- Card ..." bullets inside THINKING and grabs the real CARD: line
  const trickReply =
    "THINKING:\n- Card [15_LOGBOOK_PIPPY.md#21] covered Entry 158.\n- Card #47 covered Morning Routine.\n\n" +
    "CARD: On October 27, 2026, Entry 277 returned Nico's presence_penalty in Program\\rooms.json from 1.5 back to 0.5 to stop llama.cpp from suppressing her natural phrasing.\n" +
    "LEDGER_UPDATE: Nico presence_penalty locked at 0.5.";
  const parsed = parseCardReply(trickReply);
  check("memory: parser ignores '- Card' scratchpad bullets and extracts clean CARD:", parsed.ok && parsed.card.startsWith("On October 27, 2026"), parsed.card);

  const badReply = "[15_LOGBOOK_PIPPY.md#21] covered Entry 158. - This piece covers Entries 162 and 167.";
  check("memory: parser rejects raw scratchpad leakage", !parseCardReply(badReply).ok, parseCardReply(badReply).card);

  // 2. Archive-before-rollup: copies & verifies raw sessions first, commits atomically, never deletes on failure
  const tmp = mkdtempSync(path.join(os.tmpdir(), "vitreum-mem-test-"));
  try {
    const shelf = path.join(tmp, "Shelf");
    const arch = path.join(tmp, "Archive");
    mkdirSync(shelf, { recursive: true });
    for (let i = 1; i <= 6; i++) {
      writeFileSync(path.join(shelf, "20_session_2026-11-0" + i + "_100000_task-" + i + ".md"), "# Session " + i + "\nDetails for session " + i + "\n", "utf8");
    }

    // 2a. Failure during summarize MUST leave all raw session files intact in Shelf
    let failedErr = "";
    try {
      await rollupOldSessions({
        shelfDir: shelf, archiveRoot: arch, maxSessions: 4, keepRecent: 2,
        summarizeFn: async () => { throw new Error("simulated brain offline"); },
      });
    } catch (e) { failedErr = e.message; }
    const leftAfterFail = readdirSync(shelf).filter((f) => f.startsWith("20_session_")).length;
    check("memory: failed rollup keeps all raw sessions untouched", !!failedErr && leftAfterFail === 6, "left=" + leftAfterFail);

    // 2b. Successful rollup archives raw copies verbatim, creates 18_rollup_*.md, keeps newest 2 raw sessions
    const dropped = [];
    const okRoll = await rollupOldSessions({
      shelfDir: shelf, archiveRoot: arch, maxSessions: 4, keepRecent: 2,
      summarizeFn: async (batch) => "## Decisions & Why\nRolled up " + batch.length + " sessions preserving all architectural decisions and file paths.",
      dropCardsFn: (rels) => dropped.push(...rels),
    });
    const leftAfterOk = readdirSync(shelf).filter((f) => f.startsWith("20_session_")).sort();
    const rollups = readdirSync(shelf).filter((f) => f.startsWith("18_rollup_"));
    const archivedFiles = readdirSync(okRoll.archiveDir).sort();
    const rollupBody = rollups.length ? readFileSync(path.join(shelf, rollups[0]), "utf8") : "";
    check(
      "memory: archive-before-rollup preserves raw copies verbatim and trims only archived sessions",
      okRoll.rolled === 4 && leftAfterOk.length === 2 && rollups.length === 1 && archivedFiles.length === 4 && dropped.length === 4 && rollupBody.includes(okRoll.archiveDir),
      JSON.stringify({ okRoll, leftAfterOk, rollups, archivedFiles: archivedFiles.length })
    );

    // 3. Instant GPU yield via AbortController when a live turn starts
    let startedCard = false, sawAbort = false, savedCount = 0;
    const fakeLib = {
      loadCards: () => ({}),
      saveCards: () => { savedCount++; },
      fileChunks: () => ({ text: "Sample engineering doc for testing instant GPU yield.", chunks: [{ a: 0, b: 50 }] }),
      cardKey: (ch) => ch.a + "-" + ch.b,
      updateCatalog: async () => {},
      stopLibrarian: () => {},
    };
    let resolveStarted;
    const startedPromise = new Promise((r) => { resolveStarted = r; });

    const keeper = createMemoryKeeper({
      workshopDir: tmp, workshopFwd: tmp.replace(/\\/g, "/"), shelfDir: shelf, archiveRoot: arch,
      idleMs: 10, pollMs: 10, maxSessions: 99,
      checkBrain: async () => ({ ok: true }),
      checkNight: async () => null,
      syncLogs: () => 0,
      recallMissing: () => null,
      loadLib: async () => fakeLib,
      withRecallLock: (fn) => fn(),
      getCfg: () => ({}),
      generateCard: async ({ signal }) => {
        startedCard = true;
        resolveStarted();
        return await new Promise((resolve, reject) => {
          signal.addEventListener("abort", () => {
            sawAbort = true;
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      },
    });

    const cycle = keeper.runCycle();
    await startedPromise;
    keeper.beginLiveTurn();
    await cycle;
    keeper.stop();
    check("memory: live turn aborts background GPU call immediately and saves zero partial cards", startedCard && sawAbort && savedCount === 0, JSON.stringify({ startedCard, sawAbort, savedCount }));
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
  // 4. Dynamic Night pause: honors active night-cards.json at ANY hour, only buffers 2:50-3:10 AM
  const at = (h, m) => new Date(2026, 10, 23, h, m, 0);
  check("memory: pauses at 6:15 AM if night-cards.json still shows an active GPU", !!evaluateNightPause(at(6, 15), { what: "Nova dream" }), String(evaluateNightPause(at(6, 15), { what: "Nova dream" })));
  check("memory: pauses during 2:50-3:10 AM startup grace buffer", !!evaluateNightPause(at(2, 55), null) && !!evaluateNightPause(at(3, 5), null), "");
  check("memory: resumes immediately at 4:10 AM once night-cards.json is clear", evaluateNightPause(at(4, 10), null) === null, String(evaluateNightPause(at(4, 10), null)));

  // 5. Literal backticked </think> and <think> inside CARD: must NEVER clip or reject the card
  const backtickReply =
    "<think>Internal check mentioning `</think>` safely.</think>\n" +
    "CARD: Fixed workshop_coder.mjs so separated streams no longer strip literal `</think>` or `<think>` text from Lead Reports while keeping companion cards clean.";
  const btParsed = parseCardReply(backtickReply);
  check(
    "memory: parseCardReply preserves full sentence around backticked </think>",
    btParsed.ok && btParsed.card.startsWith("Fixed workshop_coder.mjs") && btParsed.card.includes("`</think>`") && btParsed.card.includes("from Lead Reports"),
    btParsed.card
  );

  // 6. Auto-pruning orphans & read-only vs edited vs pin/unpin Shelf gating (temp dirs only)
  const tmp2 = mkdtempSync(path.join(os.tmpdir(), "vitreum-mem-prune-"));
  try {
    const sess = path.join(tmp2, "Sessions");
    const shelf = path.join(tmp2, "Shelf");
    const idx = path.join(tmp2, "Index");
    const bin = path.join(tmp2, "Deleted");
    mkdirSync(sess, { recursive: true });
    mkdirSync(shelf, { recursive: true });
    mkdirSync(idx, { recursive: true });

    // 6a. pruneMissingShelfFromIndex removes missing Shelf keys from both cards.json and catalog.json while keeping live keys
    writeFileSync(path.join(shelf, "12_LOGBOOK_VITREUM_WORKSHOP.md"), "# Logbook\n", "utf8");
    writeFileSync(path.join(idx, "cards.json"), JSON.stringify({
      "Shelf/12_LOGBOOK_VITREUM_WORKSHOP.md": { "0-10": "Live card" },
      "Shelf/20_session_ghost.md": { "0-10": "Ghost card" },
    }), "utf8");
    writeFileSync(path.join(idx, "catalog.json"), JSON.stringify({
      files: {
        "Shelf/12_LOGBOOK_VITREUM_WORKSHOP.md": { chunks: 1 },
        "Shelf/20_session_ghost.md": { chunks: 1 },
      },
    }), "utf8");
    const pr = pruneMissingShelfFromIndex(tmp2, shelf, idx);
    const cardsAfter = JSON.parse(readFileSync(path.join(idx, "cards.json"), "utf8"));
    const catAfter = JSON.parse(readFileSync(path.join(idx, "catalog.json"), "utf8"));
    check(
      "memory: pruneMissingShelfFromIndex removes ghost keys from cards.json & catalog.json while preserving live keys",
      pr.cardsRemoved === 1 && pr.catalogRemoved === 1 && !cardsAfter["Shelf/20_session_ghost.md"] && !catAfter.files["Shelf/20_session_ghost.md"] && !!cardsAfter["Shelf/12_LOGBOOK_VITREUM_WORKSHOP.md"] && !!catAfter.files["Shelf/12_LOGBOOK_VITREUM_WORKSHOP.md"],
      JSON.stringify(pr)
    );

    // 6b. shouldExportToShelf: read-only false, edited true, pinned read-only true
    const roThread = { v: 3, id: "t-ro", title: "Audit", created: "2026-11-24T00:00:00Z", updated: "2026-11-24T00:00:00Z", changed: [], turns: [{ n: 1, mode: "inspect", allowDesk: false, status: "done", finished: "2026-11-24T00:00:00Z", task: "Audit config", changed: [], archives: [], report: "## 1. Summary\nRead-only audit." }] };
    const edThread = { v: 3, id: "t-ed", title: "Fix", created: "2026-11-24T00:00:00Z", updated: "2026-11-24T00:00:00Z", changed: ["a.mjs"], turns: [{ n: 1, mode: "build", allowDesk: false, status: "done", finished: "2026-11-24T00:00:00Z", task: "Fix bug", changed: ["a.mjs"], archives: [], report: "## 1. Summary\nFixed." }] };
    check("memory: read-only thread skips Shelf; edited thread exports; pinned read-only exports", !shouldExportToShelf(roThread) && shouldExportToShelf(edThread) && shouldExportToShelf({ ...roThread, pinned: true }), "");

    // 6c. pinThread on read-only writes Shelf summary; unpin removes it & prunes index
    writeFileSync(path.join(sess, "t-ro.json"), JSON.stringify(roThread), "utf8");
    pinThread("t-ro", true, sess, { shelfDir: shelf, indexDir: idx });
    const sumRo = path.join(shelf, "20_session_t-ro.md");
    const pinnedWrote = existsSync(sumRo);
    // Simulate card/catalog entries created while pinned
    const c2 = JSON.parse(readFileSync(path.join(idx, "cards.json"), "utf8")); c2["Shelf/20_session_t-ro.md"] = { "0-10": "Pinned card" }; writeFileSync(path.join(idx, "cards.json"), JSON.stringify(c2), "utf8");
    const g2 = JSON.parse(readFileSync(path.join(idx, "catalog.json"), "utf8")); g2.files["Shelf/20_session_t-ro.md"] = { chunks: 1 }; writeFileSync(path.join(idx, "catalog.json"), JSON.stringify(g2), "utf8");
    pinThread("t-ro", false, sess, { shelfDir: shelf, indexDir: idx });
    const c3 = JSON.parse(readFileSync(path.join(idx, "cards.json"), "utf8"));
    const g3 = JSON.parse(readFileSync(path.join(idx, "catalog.json"), "utf8"));
    check(
      "memory: pinning read-only thread writes Shelf summary; unpinning removes summary and prunes index",
      pinnedWrote && !existsSync(sumRo) && !c3["Shelf/20_session_t-ro.md"] && !g3.files["Shelf/20_session_t-ro.md"],
      JSON.stringify({ pinnedWrote, existsAfterUnpin: existsSync(sumRo) })
    );

    // 6d. deleteThread immediately prunes cards.json and catalog.json
    writeFileSync(path.join(sess, "t-ed.json"), JSON.stringify(edThread), "utf8");
    writeFileSync(path.join(shelf, "20_session_t-ed.md"), "# Session t-ed\n", "utf8");
    c3["Shelf/20_session_t-ed.md"] = { "0-10": "Edited card" }; writeFileSync(path.join(idx, "cards.json"), JSON.stringify(c3), "utf8");
    g3.files["Shelf/20_session_t-ed.md"] = { chunks: 1 }; writeFileSync(path.join(idx, "catalog.json"), JSON.stringify(g3), "utf8");
    deleteThread("t-ed", sess, bin, { shelfDir: shelf, indexDir: idx });
    const c4 = JSON.parse(readFileSync(path.join(idx, "cards.json"), "utf8"));
    const g4 = JSON.parse(readFileSync(path.join(idx, "catalog.json"), "utf8"));
    check(
      "memory: deleteThread immediately prunes deleted session from cards.json and catalog.json",
      !existsSync(path.join(shelf, "20_session_t-ed.md")) && !c4["Shelf/20_session_t-ed.md"] && !g4.files["Shelf/20_session_t-ed.md"],
      ""
    );
  } finally {
    try { rmSync(tmp2, { recursive: true, force: true }); } catch {}
  }
}

export { memoryTests };
