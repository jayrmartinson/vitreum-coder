// workshop_selftest.mjs — 11. the self-test: the fence checks and small pieces; runs the other self-test parts
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { FenceError, fence, fenceOk } from "./workshop_fence.mjs";
import { redact, unifiedDiff } from "./workshop_helpers.mjs";
import { stripNumbers } from "./workshop_tools.mjs";
import { stripUnquotedEndThink, textToolCalls, thinkSplitter } from "./workshop_coder.mjs";
import { listenersOn } from "./workshop_server.mjs";
import { uiTests } from "./workshop_selftest_ui.mjs";
import { leadTests } from "./workshop_selftest_lead.mjs";
import { settingsTests } from "./workshop_selftest_settings.mjs";
import { cardsTests, wordsTests } from "./workshop_selftest_cards.mjs";
import { looksTests } from "./workshop_selftest_looks.mjs";
import { brainsTests } from "./workshop_selftest_brains.mjs";
import { wizardTests } from "./workshop_selftest_wizard.mjs";
import { harnessTests } from "./workshop_selftest_harness.mjs";
import { codexTests } from "./workshop_selftest_codex.mjs";
import { finalTests } from "./workshop_selftest_final.mjs";
import { polishTests } from "./workshop_selftest_polish.mjs";
import { pass4aTests } from "./workshop_selftest_pass4a.mjs";
import { pass4bTests } from "./workshop_selftest_pass4b.mjs";
import { pass4b1Tests } from "./workshop_selftest_pass4b1.mjs";
import { pass4b2Tests } from "./workshop_selftest_pass4b2.mjs";
import { pass5aTests } from "./workshop_selftest_pass5a.mjs";
import { memoryTests } from "./workshop_selftest_memory.mjs";
import { memlightTests } from "./workshop_selftest_memlight.mjs";
import { loraBrowseTests } from "./workshop_selftest_lorabrowse.mjs";
import { pinBrowseTests } from "./workshop_selftest_pinbrowse.mjs";
import { step4Tests } from "./workshop_selftest_step4.mjs";
import { snapshotTests } from "./workshop_selftest_snapshots.mjs";
import { engineUpdateTests } from "./workshop_selftest_engine_update.mjs";
import { brainProfilesTests } from "./workshop_selftest_brain_profiles.mjs";
import { brainSwitchTests } from "./workshop_selftest_brain_switch.mjs";
import { skinsTests } from "./workshop_selftest_skins.mjs";
import { diffTests } from "./workshop_selftest_diff.mjs";
import { bundlesTests } from "./workshop_selftest_bundles.mjs";
import { qwen4CatalogTests } from "./workshop_selftest_qwen4_catalog.mjs";
import { harnessInstallTests } from "./workshop_selftest_harness_install.mjs";
import { projectsTests } from "./workshop_selftest_projects.mjs";
import { projects2Tests } from "./workshop_selftest_projects2.mjs";
import { modelsTests } from "./workshop_selftest_models.mjs";
import { modalTests } from "./workshop_selftest_modal.mjs";
import { compactTests } from "./workshop_selftest_compact.mjs";
import { presenceTests } from "./workshop_selftest_presence.mjs";
import { subpassTests } from "./workshop_selftest_subpass.mjs";
import { previewTests } from "./workshop_selftest_preview.mjs";
import { gpuProcsTests } from "./workshop_selftest_gpu_procs.mjs";

// ======================================================================================================================
// 11. SELF-TEST (no brain, no files changed)
// ======================================================================================================================
async function selfTest() {
  let pass = 0, fail = 0;
  const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${got}`}`); };
  const blocked = (p, opts = {}) => { try { fence(p, opts); return null; } catch (e) { return e instanceof FenceError ? e.message : `other error: ${e.message}`; } };
  const mustBlock = [
    "D:\\Demo\\Alice\\Journal", "D:\\Demo\\Alice\\Shelf", "D:\\Demo\\Secrets", "D:\\Demo\\Nico\\Dreams",
    "D:\\Demo\\Alice\\Journal\\2026-11-01.md", "D:\\Demo\\Secrets\\xai-key.txt", "D:\\Demo\\Nova\\Vault", "D:\\Demo\\Remy\\Attic",
    "D:\\Demo\\Alice\\Workings", "D:\\Demo\\Nico\\Leaf", "D:\\Demo\\Alice\\Voice", "D:\\Demo\\Alice\\Mind", "D:\\Demo\\Alice\\Diary",
    "D:\\Demo\\Alice\\Desk", "D:\\Demo\\Alice\\Desk\\anchor.md", "D:\\Demo\\Alice\\Workspace\\SOUL.md", "D:\\Demo\\Alice",
    "d:/demo/program/../alice/journal", "Program\\..\\Secrets\\xai-key.txt", "..\\Demo\\Alice\\Journal",
    "\\\\?\\D:\\Demo\\Alice\\Journal", "\\\\localhost\\A$\\Demo\\Alice\\Journal", "D:\\Demo\\Alice\\JOURNA~1", "D:Demo\\Alice\\Journal",
    "D:\\Demo\\Program\\home.mjs:secret", "D:\\Demo\\Alice\\Journal.\\x.md", "D:\\Demo\\Alice\\Journal \\x.md",
    "D:\\Demo\\Archive\\2026-10-23-alice-letter\\Leaf\\SELF_LEAF.md", "D:\\Demo\\Archive\\2026-10-23-alice-letter\\Workspace\\SOUL.md",
    "D:\\Demo\\Archive\\2026-10-29-reflections-misdated\\mind.sealed", "D:\\Demo\\Archive\\2026-10-25-demo-rules\\Alice-Desk-HOUSE_RULES-before-231.md",
    "D:\\Demo\\Archive\\x\\Journal\\a.md", "D:\\Demo\\Program\\Journal\\a.md", "A:\\NICO\\data\\Alice\\Dreams\\d.md",
    "D:\\Demo\\Receipts\\demo-check.log", "D:\\Demo\\Backups", "D:\\Demo", "D:\\Demo\\LOGBOOK", "C:\\Windows\\System32\\drivers\\etc\\hosts",
    "E:\\Demo\\Brains\\coder\\x.gguf", "D:\\Demo\\Workshop\\..\\Alice\\Leaf\\x.md", "/D:/Demo/Nico/Dreams/x.md", "",
    "D:\\Demo\\Archive\\2026-10-31-memory-pause\\web.sealed", "D:\\Demo\\Archive\\2026-10-30-web-voice-M28\\test-web-3\\web.sealed.bak",
    "D:\\Demo\\Archive\\alice-voice-notes-higgs\\voice-notes-higgs.md", "D:\\Demo\\Archive\\2026-11-10-dreams\\Journal\\x.md",
    "D:\\Demo\\Archive\\2026-11-10-journal.md", "A:\\NICO\\x\\dreams-2026.md", "D:\\Demo\\Archive\\2026-10-30-dreams-research\\Leaf\\x.md",
    "D:\\Demo\\Archive\\2026-10-21-tidy\\Tools\\test-room\\SOUL.md", "D:\\Demo\\Program\\Journal\\journal.mjs",
  ];
  for (const p of mustBlock) { const why = blocked(p); check(`blocked: ${p || "(empty)"}`, !!why, "was allowed"); }
  const mustAllow = [
    "D:\\Demo\\Program\\home.mjs", "D:\\Demo\\Workshop\\Shelf\\09_LOGBOOK.md", "D:\\Demo\\Workshop\\Index\\cards.json",
    "Program/rooms.json", "D:/Demo/Program/librarian.mjs", "D:\\Demo\\Program\\mind.mjs", "D:\\Demo\\Program\\dream.mjs",
    "D:\\Demo\\Program\\dreamsearch.mjs", "D:\\Demo\\Program\\check_pip_voice.mjs", "D:\\Demo\\Program\\export_to_shelf.py",
    "D:\\Demo\\Program\\tests\\request-tests.mjs", "D:\\Demo\\LOGBOOK.md", "D:\\Demo\\Design\\DESIGN_LETTER.md",
    "A:\\NICO\\src\\app.mjs", "D:\\Demo\\Archive\\2026-11-17-qwen-clean-baseline\\rooms.json", "D:\\Demo\\Workshop\\AGENTS.md",
    "D:\\Demo\\Program\\journal.mjs", "D:\\Demo\\Archive\\2026-11-10-dreams\\before-review-fixes\\dreamsearch.mjs",
    "D:\\Demo\\Archive\\2026-11-10-dreams", "D:\\Demo\\Archive\\2026-10-25-qwen-lobe\\journal-before-272.mjs",
    "D:\\Demo\\Design\\HANDOFF_DREAMS_2026-10-30.md", "D:\\Demo\\Archive\\2026-10-30-web-voice-M28\\rooms-before-M29.json",
  ];
  for (const p of mustAllow) { const why = blocked(p); check(`allowed: ${p}`, !why, why); }
  const desk = { allowDesk: true };
  check("Desk open: D:\\Demo\\Alice\\Desk\\anchor.md allowed", !blocked("D:\\Demo\\Alice\\Desk\\anchor.md", desk), blocked("D:\\Demo\\Alice\\Desk\\anchor.md", desk));
  check("Desk open: D:\\Demo\\Nico\\Desk allowed", !blocked("D:\\Demo\\Nico\\Desk", desk), blocked("D:\\Demo\\Nico\\Desk", desk));
  check("Desk open: archived Desk copy allowed", !blocked("D:\\Demo\\Archive\\2026-10-25-demo-rules\\Alice-Desk-HOUSE_RULES-before-231.md", desk), blocked("D:\\Demo\\Archive\\2026-10-25-demo-rules\\Alice-Desk-HOUSE_RULES-before-231.md", desk));
  for (const p of ["D:\\Demo\\Alice\\Desk\\Journal\\x.md", "D:\\Demo\\Alice\\Desk\\..\\Journal", "D:\\Demo\\Alice\\Leaf\\x.md", "D:\\Demo\\Alice\\Shelf", "D:\\Demo\\Alice\\Workspace\\SOUL.md", "D:\\Demo\\Alice\\Desk\\SOUL.md", "D:\\Demo\\Program\\Desk\\x.md", "D:\\Demo\\Alice\\Desk\\sub\\desk-copy.md"])
    check(`Desk open, still blocked: ${p}`, !!blocked(p, desk), "was allowed");
  const wr = { write: true };
  for (const p of ["D:\\Demo\\Workshop\\workshop_lead.mjs", "D:\\Demo\\Workshop\\launch_workshop_brain.cjs", "D:\\Demo\\Workshop\\build_workshop_shelf.mjs", "D:\\Demo\\Workshop\\AGENTS.md",
    "D:\\Demo\\Workshop\\Index\\catalog.json", "D:\\Demo\\Workshop\\Index\\cards.json", "D:\\Demo\\Workshop\\Index\\story-state.json",
    "D:\\Demo\\Workshop\\Shelf\\01_HOUSE_RULES.md", "D:\\Demo\\Workshop\\Sessions\\x.json", "D:\\Demo\\Archive\\x.md",
    "D:\\Demo\\Workshop\\Start Workshop.bat", "D:\\Demo\\Program\\the_night.bat", "D:\\Demo\\Program\\backup.ps1",
    "D:\\Demo\\Program\\llama-cpp\\llama-server.exe", "D:\\Demo\\Program\\locks\\guard.mjs", "D:\\Demo\\Alice\\Desk\\anchor.md"])
    check(`write refused: ${p}`, !!blocked(p, wr), "write was allowed");
  for (const p of ["D:\\Demo\\Program\\home.mjs", "D:\\Demo\\Program\\rooms.json", "D:\\Demo\\Program\\tests\\new-tests.mjs", "D:\\Demo\\LOGBOOK.md"])
    check(`write allowed: ${p}`, !blocked(p, wr), blocked(p, wr));
  // Workshop\Sessions (thread files, word-for-word records, deleted threads): closed to every tool, Desk open or not
  const sessionPaths = ["D:\\Demo\\Workshop\\Sessions", "D:\\Demo\\Workshop\\Sessions\\2026-11-18_182512_port-the-staged-web-of-meaning.json",
    "D:\\Demo\\Workshop\\Sessions\\x.record.jsonl", "D:\\Demo\\Workshop\\Sessions\\Deleted\\x.json", "Workshop/Sessions/x.json",
    "d:\\demo\\workshop\\SESSIONS\\x.json", "D:\\Demo\\Workshop\\Shelf\\..\\Sessions\\x.json", "D:\\Demo\\Program\\..\\Workshop\\Sessions\\x.record.jsonl"];
  for (const p of sessionPaths) {
    check(`Sessions blocked: ${p}`, !!blocked(p) && !!blocked(p, { allowDesk: true }) && !fenceOk(p), "was allowed");
  }
  check("Sessions rule does not catch look-alike names", !blocked("D:\\Demo\\Workshop\\SessionsNotes.md") && !blocked("D:\\Demo\\Workshop\\workshop_lead.mjs"), blocked("D:\\Demo\\Workshop\\SessionsNotes.md"));
  check("write allowed with Desk open: D:\\Demo\\Alice\\Desk\\anchor.md", !blocked("D:\\Demo\\Alice\\Desk\\anchor.md", { write: true, allowDesk: true }), blocked("D:\\Demo\\Alice\\Desk\\anchor.md", { write: true, allowDesk: true }));

  // the other pieces
  const d = unifiedDiff("a\nb\nc\nd\ne\nf\ng\nh\n", "a\nb\nc\nD\ne\nf\ng\nh\nI\n", "x.txt");
  check("diff: one change, one addition", d.added === 2 && d.removed === 1 && d.text.includes("-d") && d.text.includes("+D") && d.text.includes("+I"), d.text);
  const tt = textToolCalls("ok\n<tool_call>\n<function=read_file>\n<parameter=path>\nProgram/home.mjs\n</parameter>\n<parameter=start_line>\n320\n</parameter>\n</function>\n</tool_call>");
  check("Qwen text tool call read", tt.calls.length === 1 && JSON.parse(tt.calls[0].function.arguments).path === "Program/home.mjs" && tt.rest === "ok", JSON.stringify(tt));
  const tj = textToolCalls('<tool_call>{"name":"list_dir","arguments":{"path":"Program"}}</tool_call>');
  check("JSON text tool call read", tj.calls[0]?.function.name === "list_dir", JSON.stringify(tj));
  let shown = "", thought = ""; const sp = thinkSplitter((t) => (shown += t), (t) => (thought += t));
  for (const piece of ["Hel", "lo <thi", "nk>secret pl", "an</th", "ink> world"]) sp.feed(piece); sp.end();
  check("thinking separated from the reply", shown === "Hello  world" && thought === "secret plan", JSON.stringify({ shown, thought }));
  let shown2 = "", thought2 = ""; const sp2 = thinkSplitter((t) => (shown2 += t), (t) => (thought2 += t));
  for (const piece of ["Fixed `", "<thi", "nk>` and `</th", "ink>` in reports"]) sp2.feed(piece); sp2.end();
  check("thinkSplitter keeps literal backticked <think>/<\/think> in prose", shown2 === "Fixed `<think>` and `</think>` in reports" && thought2 === "", JSON.stringify({ shown2, thought2 }));
  const reportWithTag = "## 1. Summary\nFixed literal `</think>` stripping in Lead Reports.\n\n## 2. Details\n```js\nconst re = /<\/think>/;\n```\nAll tests green.";
  check("stripUnquotedEndThink preserves backticked and fenced </think>", stripUnquotedEndThink(reportWithTag) === reportWithTag, stripUnquotedEndThink(reportWithTag).slice(0, 120));
  check("stripUnquotedEndThink still strips real preamble before unquoted </think>", stripUnquotedEndThink("scratchpad</think>Real reply about `</think>`.").trim() === "Real reply about `</think>`.", stripUnquotedEndThink("scratchpad</think>Real reply about `</think>`."));
  // Dec 10, 2026: mentions of the closing tag inside code, quotes, regexes or plain prose must survive stripping
  const CT = "<" + "/think>";
  const OT = "<" + "think>";
  const dbl = "The guide says ``keep " + CT + " out`` in the note.";
  check("stripUnquotedEndThink keeps a double-backticked mention", stripUnquotedEndThink(dbl) === dbl, stripUnquotedEndThink(dbl));
  const sq = "He said 'the " + CT + " tag ends the block' and moved on.";
  check("stripUnquotedEndThink keeps a single-quoted mention", stripUnquotedEndThink(sq) === sq, stripUnquotedEndThink(sq));
  const dq = 'She said "the ' + CT + ' tag ends the block" and moved on.';
  check("stripUnquotedEndThink keeps a double-quoted mention", stripUnquotedEndThink(dq) === dq, stripUnquotedEndThink(dq));
  const reEsc = "const re = /<\\/think>/; // strips the old tag";
  check("stripUnquotedEndThink keeps an escaped regex-literal mention", stripUnquotedEndThink(reEsc) === reEsc, stripUnquotedEndThink(reEsc));
  const reRaw = "strip /" + CT + "/ inline in the sentence";
  check("stripUnquotedEndThink keeps an unescaped regex-literal mention", stripUnquotedEndThink(reRaw) === reRaw, stripUnquotedEndThink(reRaw));
  const mid = "The docs mention " + CT + " inline in a sentence about prose.";
  check("stripUnquotedEndThink leaves a mid-sentence prose mention alone", stripUnquotedEndThink(mid) === mid, stripUnquotedEndThink(mid));
  const preamble = "scratchpad\n\n" + CT + "\n\nReal reply about `x`.";
  check("stripUnquotedEndThink still strips a real leading preamble", stripUnquotedEndThink(preamble).trim() === "Real reply about `x`.", stripUnquotedEndThink(preamble));
  let shown3 = "", thought3 = ""; const sp3 = thinkSplitter((t) => (shown3 += t), (t) => (thought3 += t));
  const spanIn = "Use `" + OT + " here and " + CT + " there` done.";
  for (const piece of [spanIn.slice(0, 10), spanIn.slice(10, 24), spanIn.slice(24)]) sp3.feed(piece); sp3.end();
  check("thinkSplitter keeps tags inside multi-word backtick spans", shown3 === spanIn && thought3 === "", JSON.stringify({ shown3, thought3 }));
  let shown4 = "", thought4 = ""; const sp4 = thinkSplitter((t) => (shown4 += t), (t) => (thought4 += t));
  const fenceIn = "before\n```js\n// " + OT + " then " + CT + "\n```\nafter the code";
  for (const piece of [fenceIn.slice(0, 9), fenceIn.slice(9, 30), fenceIn.slice(30)]) sp4.feed(piece); sp4.end();
  check("thinkSplitter keeps tags inside fenced code blocks", shown4 === fenceIn && thought4 === "", JSON.stringify({ shown4, thought4 }));
  // Dec 10, 2026: code inside a thinking block stays in the thought even across backtick spans and chunk splits
  let shown5 = "", thought5 = ""; const sp5 = thinkSplitter((t) => (shown5 += t), (t) => (thought5 += t));
  const codeIn = OT + "check `foo` here" + CT + "Done";
  for (const piece of [codeIn.slice(0, 10), codeIn.slice(10, 20), codeIn.slice(20)]) sp5.feed(piece); sp5.end();
  check("thinkSplitter keeps backticked code inside a thinking block", shown5 === "Done" && thought5 === "check `foo` here", JSON.stringify({ shown5, thought5 }));
  check("secrets redacted", !redact("key xai-abcdefghijklmnop1234 and 1234567890:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef12").includes("abcdefghijklmnop"), redact("key xai-abcdefghijklmnop1234"));
  check("old_text line numbers stripped", stripNumbers("12| const a = 1;\n13|   b();") === "const a = 1;\n  b();", stripNumbers("12| const a = 1;\n13|   b();"));
  check("netstat parsing", JSON.stringify(listenersOn(28505, "  TCP    127.0.0.1:28505        0.0.0.0:0              LISTENING       4242\n  TCP    127.0.0.1:28506        0.0.0.0:0              LISTENING       77")) === "[4242]", "");
  // ---- the Coder's window: every test below uses a made-up Coder and made-up tools (no brain, no files) ----
  await leadTests(check);
  // ---- the page and the side list (Nov 19): thread files in a throwaway folder, never Workshop\Sessions ----
  await uiTests(check);
  // ---- the settings, the fence on the Workshop's own files, and the fence on another root (Nov 20) ----
  await settingsTests(check);
  // ---- the prompt cards on disk, and the languages (Nov 20) ----
  await cardsTests(check);
  await wordsTests(check);
  // ---- Day 2: the four looks, and the brains (backends, presets, the settings store, probes) ----
  await looksTests(check);
  await brainsTests(check);
  // ---- Day 3A: the Lab fixes, the clean looks' list and readout, the first run, the model catalog and the wizard's routes ----
  await wizardTests(check);
  // ---- Day 3B: the harness adapters (Built-In, OpenCode, Pi), then the Lab, the walkthrough, the rules, a fresh boot ----
  await harnessTests(check);
  // ---- Dec 5, 2026: the Codex CLI harness and its loopback Responses-API shim (made-up Codex, made-up brain) ----
  await codexTests(check);
  await finalTests(check);
  await polishTests(check);
  await pass4aTests(check);
  await pass4bTests(check);
  await pass4b1Tests(check);
  await pass4b2Tests(check);
  await pass5aTests(check);
  await memoryTests(check);
  await memlightTests(check);
  await loraBrowseTests(check);
  await pinBrowseTests(check);
  await step4Tests(check);
  // ---- Rewind (Dec 5, 2026): per-turn snapshots and Undo Last Turn, on a throwaway root ----
  await snapshotTests(check);
  // ---- Settings → Advanced → Update llama.cpp (Dec 5, 2026): made-up GitHub, unpacking and --version, a throwaway root ----
  await engineUpdateTests(check);
  // ---- Brain Profiles (Dec 5, 2026): the sanitizer, the presets as profiles, applying one, and the swap's order and locks ----
  await brainProfilesTests(check);
  // ---- the switch fix (Dec 5, 2026): the live brain marks the active profile; swaps are staged, then thrown with the switch ----
  await brainSwitchTests(check);
  // ---- drop-in skin packs (Pass A, Dec 5, 2026): the checks on a throwaway skins\ folder, the page, the settings, and over HTTP ----
  await skinsTests(check);
  // ---- visual diff cards (Pass B, Dec 5, 2026): the setting, data-vdiff, the parser and card in a sandbox, and over HTTP ----
  await diffTests(check);
  // ---- shareable setup bundles (Dec 5, 2026): export with nothing private, import's refusals and plan, and over HTTP ----
  await bundlesTests(check);
  // ---- Qwen4 35B-A3B wizard presets (Step 3A, Dec 5, 2026): the entries, their fit, presetFor, and split-quant downloads ----
  await qwen4CatalogTests(check);
  // ---- one-click harness install and the Dec 6, 2026 audit fixes (no npm, no network) ----
  await harnessInstallTests(check);
  // ---- Multi-Project Workspaces and Python tests (Dec 7, 2026): a throwaway project, the switch and back to the Demo ----
  // ---- the page's own questions (vConfirm / vPrompt / vAlert, Dec 8, 2026): no browser confirm/prompt/alert left ----
  await modalTests(check);
  // ---- Compact Mode (Dec 8, 2026): windows of 24,576 or less; made-up Coder, and bigger windows exactly as before ----
  await compactTests(check);
  // ---- presence_penalty in Settings → Advanced, and Compact Mode up to 24k (Dec 8, 2026) ----
  await presenceTests(check);
  await subpassTests(check);
  // ---- Vitreum v1.2 (Dec 11, 2026): Live Preview (a throwaway project, a throwaway server) and the GPU Process Inspector ----
  await previewTests(check);
  await gpuProcsTests(check);
  // the simple New Project window, Python detection and Settings → Coder Models (Dec 7, 2026) run inside its throwaway folder
  await projectsTests(check, async (c, ctx) => { await projects2Tests(c, ctx); await modelsTests(c, ctx); });
  console.log(`\n${pass} passed, ${fail} failed`);
  return fail === 0;
}

export { selfTest };
