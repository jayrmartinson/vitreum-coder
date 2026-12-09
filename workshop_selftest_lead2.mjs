// workshop_selftest_lead2.mjs — 11. the self-test, part 3b: edit matching, the archive / run_test loop, diff_files, run_suite
// Part of the Workshop Lead; split from workshop_selftest_lead.mjs on Nov 20, 2026 (Day 3B) so every file reads in one pass.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { DESK_MAX_TOKENS, FORCE_AT, IS_WIN, KEEP_TOOL_RESULTS, KEEP_TOOL_RESULTS_MIN, MAX_TOKENS, OUT_CAP, PRUNE_AT, READ_MAX_LINES } from "./workshop_consts.mjs";
import { estTokens, headTail } from "./workshop_helpers.mjs";
import { BUILD_TOOLS, READ_TOOLS, planEdit, testFlagsFor, withChild } from "./workshop_tools.mjs";
import { DIFF_CAP, SUITE_CAP, capDiff, diffPaths, fileDiff, runNodeFile, runTool, splitForDiff, toolSuite } from "./workshop_tools_more.mjs";
import { usageOf } from "./workshop_coder.mjs";
import { RECALL_MARK, REPEAT_MSG, TRACKED, callKey, deskText, estimatePrompt, pctOf, promptBudgetOf, pruneBatch, summaryPath, systemPrompt } from "./workshop_window.mjs";
import { REPORT, fileOut, lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";


async function leadTests2(check) {
  // 8. edit_file matching: CRLF either way, the "N| " leading space (the Nov 18 lang.mjs miss), and useful misses
  {
    const crlf = "line one\r\nexport const a = 1;\r\n// note\r\nline four\r\n";
    const p1 = planEdit(crlf, "export const a = 1;\n// note", "export const a = 2;\n// note two", "x.mjs");
    check("edit_file: LF old_text matches a CRLF file; new text gets CRLF", !p1.error && p1.next === "line one\r\nexport const a = 2;\r\n// note two\r\nline four\r\n", JSON.stringify(p1));
    check("edit_file: the CRLF file has no bare LF afterwards", !!p1.next && !/[^\r]\n/.test(p1.next), JSON.stringify(p1.next));
    const p2 = planEdit("a\nb\nc\n", "b\r\nc", "B\r\nC");
    check("edit_file: CRLF old_text matches an LF file, which stays LF", p2.next === "a\nB\nC\n", JSON.stringify(p2));
    const p3 = planEdit("x\r\ny\r\nz\nw\n", "z\nw", "Z\nW");
    check("edit_file: a mixed file keeps every other line's ending", p3.next === "x\r\ny\r\nZ\nW\n", JSON.stringify(p3));
    const lang = 'const x = 1;\nexport const selfWithWords = (n) => all("selfWith").map((p) => p.replace("{n}", n));\n// The words a dot name starts with\nconst y = 2;\n';
    const p4 = planEdit(lang, ' export const selfWithWords = (n) => all("selfWith").map((p) => p.replace("{n}", n));\n // The words a dot name starts with', ' export const selfWithWords = (n) => all("selfWith");\n // The words (new)');
    check("edit_file: one extra space per line from the \"N| \" prefix is forgiven", p4.next === 'const x = 1;\nexport const selfWithWords = (n) => all("selfWith");\n// The words (new)\nconst y = 2;\n' && /one extra space/.test(p4.note), JSON.stringify(p4));
    const p5 = planEdit("function f() {\n    return 1;\n}\n", "function f() {\n  return 1;\n}", "x", "f.mjs");
    check("edit_file miss: says the spaces differ, where, and what to do", /lines 1-3 match it except for spaces\/tabs/.test(p5.error || "") && /line 2/.test(p5.error) && /Re-read those exact lines/.test(p5.error) && /write_file/.test(p5.error), p5.error);
    const p6 = planEdit("alpha\nbeta\n", "alpha\ngamma", "x", "g.mjs");
    check("edit_file miss: points to the near line, advises re-reading or write_file", /near line\(s\) 1/.test(p6.error || "") && /Re-read the exact lines/.test(p6.error) && /write_file/.test(p6.error), p6.error);
    check("edit_file: two matches are still refused", /matches 2 places/.test(planEdit("a\na\n", "a", "b").error || ""), "");
    check("edit_file: a fully numbered old_text is still stripped", planEdit("q\nr\n", "1| q\n2| r", "Q\nR").next === "Q\nR\n", "");
  }

  // 9. the archive / run_test loop (Nov 18 lang.mjs and meaning.mjs runs): usage hint, hard redirect, then switched off
  {
    const bad = ["run_test", { command_or_test_file: "node Workshop\\archive_file.mjs Program\\lang.mjs web-of-meaning-v1.2-lang" }];
    const w = mockWorld({
      script: (k) => (k <= 4 ? { calls: [bad] } : k === 5 ? { calls: [["edit_file", { path: "Program/lang.mjs", old_text: "a", new_text: "b" }]] } : k === 6 ? { calls: [bad] } : {}),
      tool: (name, args, ctx) => (name === "edit_file" ? { content: "Edited.", ok: true } : runTool(name, args, ctx)) });
    await runMock(w, { task: "loop test" });
    const t = lastThread(w), tm = t.messages.filter((m) => m.role === "tool").map((m) => m.content);
    check("loop: a bad run_test gets the usage hint (never 'Already ran')", /NOT a shell and cannot run copy\/mkdir\/archive commands/.test(tm[0]) && !tm.includes(REPEAT_MSG), tm[0]);
    check("loop: the 2nd blocked run_test in a row gets a hard redirect", /^STOP calling run_test now: that is 2 blocked run_test calls in a row/.test(tm[1]) && /call edit_file or write_file to make the change, or write your Lead Report now/.test(tm[1]), tm[1]);
    check("loop: at 3 in a row run_test is switched off (not offered next round)", /switched off for the rest of this turn/.test(tm[2]) && !w.log.main[3].toolNames.includes("run_test") && w.log.main[3].toolNames.includes("edit_file"), `${tm[2]} · offered: ${w.log.main[3].toolNames}`);
    check("loop: called anyway while off, it is refused without running", w.log.toolRuns.filter((r) => r.name === "run_test").length === 3 + 1 && /^STOP calling run_test/.test(tm[3]), `${w.log.toolRuns.filter((r) => r.name === "run_test").length} runs · ${tm[3]}`);
    check("loop: a real file edit switches run_test back on and resets the count", w.log.main[5].toolNames.includes("run_test") && /NOT a shell/.test(tm[5]) && !/^STOP/.test(tm[5]), tm[5]);
    check("loop: refused run_test calls are not recorded as test runs", t.turns[0].tests.length === 0 && !/Latest test/.test(deskText(t)), JSON.stringify(t.turns[0].tests));
    // a read-only tool repeated: skip, then redirect, but it stays offered (only run_test is ever switched off)
    const r = ["read_file", { path: "Program/home.mjs" }];
    const w2 = mockWorld({ script: (k) => (k <= 3 ? { calls: [r] } : {}) });
    await runMock(w2, { task: "repeat read", mode: "inspect" });
    const tm2 = lastThread(w2).messages.filter((m) => m.role === "tool").map((m) => m.content);
    check("repeat read: skip, then a hard redirect; read_file stays offered", tm2[1] === REPEAT_MSG && /^STOP calling read_file now: that is 2 blocked/.test(tm2[2]) && !/edit_file/.test(tm2[2]) && w2.log.main[3].toolNames.includes("read_file"), tm2.join(" | "));
  }

  // 10. diff_files: the same fence as read_file, accurate unified diffs (git and the Workshop's own), the 12,000 cap
  {
    const tctx = { mode: "inspect", allowDesk: false, archives: [], changed: new Set(), steps: [], tests: [] };
    for (const [a, b] of [["D:\\Demo\\Workshop\\Sessions\\x.record.jsonl", "Program/meaning.mjs"], ["Program/meaning.mjs", "Workshop/Sessions/Deleted/x.json"], ["D:\\Demo\\Alice\\Journal\\x.md", "Program/meaning.mjs"], ["Program/meaning.mjs", "D:\\Demo\\Alice\\Desk\\anchor.md"], ["D:\\Demo\\Program\\..\\Workshop\\Sessions\\x.json", "Program/lang.mjs"]]) {
      const r = await runTool("diff_files", { path_a: a, path_b: b }, tctx);
      const ra = await runTool("read_file", { path: a }, tctx), rb = await runTool("read_file", { path: b }, tctx);
      const why = (ra.blocked ? ra : rb).content;
      check(`diff_files fenced exactly like read_file: ${a} ↔ ${b}`, r.blocked === true && (ra.blocked || rb.blocked) && r.content === why, `${r.content} | read_file: ${why}`);
    }
    const open = await runTool("diff_files", { path_a: "Program/meaning.mjs", path_b: "D:\\Demo\\Alice\\Desk\\anchor.md" }, { ...tctx, allowDesk: true });
    check("diff_files: the Desk opens only when Riley opens it (then the usual fence applies)", !open.blocked, open.content);
    check("diff_files: both paths are required", (await runTool("diff_files", { path_a: "Program/meaning.mjs" }, tctx)).usageError === true, "");

    const applyPatch = (a, d) => {
      const A = splitForDiff(a).lines, out = [], L = d.split("\n"); let i = 0, started = false;
      for (const l of L) {
        const h = l.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        if (h) { started = true; const st = Number(h[1]), len = h[2] === undefined ? 1 : Number(h[2]); const from = len === 0 ? st : st - 1; while (i < from) out.push(A[i++]); continue; }
        if (!started || l === "\\ No newline at end of file") continue;
        if (l.startsWith(" ")) out.push(A[i++]); else if (l.startsWith("-")) i++; else if (l.startsWith("+")) out.push(l.slice(1));
      }
      while (i < A.length) out.push(A[i++]);
      return out.join("\n");
    };
    check("diff: exact unified output for a one-line change", fileDiff("a\nb\nc\n", "a\nB\nc\n", "x", "y") === "--- x\n+++ y\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n", JSON.stringify(fileDiff("a\nb\nc\n", "a\nB\nc\n", "x", "y")));
    check("diff: insert into an empty file is @@ -0,0 +1 @@", fileDiff("", "x\n", "x", "y") === "--- x\n+++ y\n@@ -0,0 +1 @@\n+x\n", JSON.stringify(fileDiff("", "x\n", "x", "y")));
    check("diff: a missing last newline shows as a change", fileDiff("a\nb", "a\nb\n", "x", "y") === "--- x\n+++ y\n@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+b\n", JSON.stringify(fileDiff("a\nb", "a\nb\n", "x", "y")));
    check("diff: identical files give no diff", fileDiff("a\nb\n", "a\nb\n") === "", "");
    check("diff: hunk line numbers are right far into a file", /^@@ -97,7 \+97,7 @@$/m.test(fileDiff(Array.from({ length: 200 }, (_, i) => `l${i + 1}`).join("\n") + "\n", Array.from({ length: 200 }, (_, i) => (i === 99 ? "CHANGED" : `l${i + 1}`)).join("\n") + "\n")), "");
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const base = Array.from({ length: 400 }, (_, i) => `const v${i} = ${i};`);
    const cases = [["change in the middle", base, base.map((l, i) => (i === 200 ? "const v200 = 'changed';" : l))], ["insert at the start", base, ["// new first line", ...base]], ["delete at the end", base, base.slice(0, 390)],
      ["many scattered edits", base, base.flatMap((l, i) => { const x = rnd(); return x < 0.05 ? [] : x < 0.1 ? [l, `// added after ${i}`] : x < 0.15 ? [l.replace("const", "let")] : [l]; })],
      ["from empty", [], base.slice(0, 20)], ["to empty", base.slice(0, 20), []]];
    for (const [name, a, b] of cases) {
      const ta = a.length ? a.join("\n") + "\n" : "", tb = b.length ? b.join("\n") + "\n" : "";
      check(`diff (Workshop's own) applies back exactly: ${name}`, applyPatch(ta, fileDiff(ta, tb)) === splitForDiff(tb).lines.join("\n"), name);
    }
    const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-diff-"));
    try {
      const [, a, b] = cases[3], fa = path.join(dir, "a.mjs"), fb = path.join(dir, "b.mjs"), fc = path.join(dir, "c.mjs");
      writeFileSync(fa, a.join("\n") + "\n"); writeFileSync(fb, b.join("\n") + "\n"); writeFileSync(fc, a.join("\r\n") + "\r\n");
      const viaNode = await diffPaths(fa, fb, { useGit: false }), viaGit = await diffPaths(fa, fb);
      check("diffPaths without git: the Workshop's diff of the real files applies back", viaNode.engine === "node" && applyPatch(a.join("\n") + "\n", viaNode.text) === b.join("\n"), viaNode.error || "");
      check(`diffPaths with git (${viaGit.engine === "git" ? "git found" : "no git here, fell back"}): applies back exactly`, !!viaGit.text && applyPatch(a.join("\n") + "\n", viaGit.text) === b.join("\n") && /^--- /.test(viaGit.text), String(viaGit.text).slice(0, 200));
      const crlf = await diffPaths(fa, fc), crlfN = await diffPaths(fa, fc, { useGit: false });
      check("diffPaths: a CRLF copy of the same text is not 'every line changed'", crlf.text === "" && crlfN.text === "", `${crlf.engine}: ${String(crlf.text).slice(0, 120)}`);
    } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
    const big = Array.from({ length: 3000 }, (_, i) => `line ${i} ${"x".repeat(40)}`), big2 = big.map((l, i) => (i % 10 === 0 ? l + " changed" : l));
    const capped = capDiff(fileDiff(big.join("\n") + "\n", big2.join("\n") + "\n", "a", "b"));
    check("diff cap: a huge diff is cut to ~12,000 characters, head + tail, with a clear notice", capped.length <= DIFF_CAP + 2500 && /\[diff truncated: \d+ lines \(\d+ characters\) not shown; hunks not shown: @@ -/.test(capped) && capped.startsWith("--- a") && /line 2990 x+ changed\n/.test(capped + "\n"), `${capped.length} chars`);
    check("diff_files: tool description and system prompt say to diff first", READ_TOOLS.find((t) => t.function.name === "diff_files").function.description.includes("When comparing or syncing two versions of a file, ALWAYS call diff_files first instead of reading both entire files.") && systemPrompt("build", "").includes("When comparing or syncing two versions of a file, ALWAYS call `diff_files` first instead of reading both entire files"), "");
  }

  // 11. run_suite: whole suites in one call, only failures shown, real runner, timeouts, the breaker
  {
    const outs = {
      "a-tests.mjs": { code: 0, out: "PASS one\nPASS two\n\n2 passed, 0 failed\n" },
      "b-tests.mjs": { code: 0, out: "PASS-LINE-NOISE ".repeat(3000) + "\nanchor: 84 passed, 0 failed\n" },
      "c-tests.mjs": { code: 1, out: "PASS ok1\n".repeat(50) + "FAIL  the moment kind is v1.2  (got the old wording)\n" + "x".repeat(20000) + "\n50 passed, 1 failed\n" },
      "house_check.mjs": { code: 0, out: "[demo-check] OK: all 12 promises hold; nothing worrying in 6 changed file(s)\n" },
      "workshop_lead.mjs": { code: 0, out: "PASS a\n\n183 passed, 0 failed\n" },
    };
    const calls = [];
    const fake = async (abs, flags, c, ms, extra) => { calls.push({ name: abs.split(/[\\/]/).pop(), extra }); return { killed: false, ...(outs[abs.split(/[\\/]/).pop()] || { code: 0, out: "" }) }; };
    const lister = (names) => () => ({ files: names.map((n) => `D:\\Demo\\Program\\tests\\${n}`), houseCheck: "D:\\Demo\\Program\\house_check.mjs" });
    const sctx = { mode: "build", changed: new Set(), emit: () => {} };
    const r = await toolSuite({}, sctx, fake, lister(["a-tests.mjs", "b-tests.mjs", "c-tests.mjs"]));
    const first = r.content.split("\n")[0];
    check("run_suite: default target is program; counts suites and assertions", first === 'run_suite("program"): 3/4 suites passed, 1 failed · assertions: 136 passed, 1 failed', first);
    check("run_suite: one compact line per suite", r.content.split("\n")[1] === "a 2/2 ✓ · b 84/84 ✓ · c 50/51 ✗ · house_check ok ✓", r.content.split("\n")[1]);
    check("run_suite: house_check's verdict is shown", /house_check\.mjs says: \[demo-check\] OK: all 12 promises hold/.test(r.content), "");
    check("run_suite: only the failing output, capped (~8,000)", /--- c-tests\.mjs: exit 1, 1 failed of 51 ---/.test(r.content) && /FAIL {2}the moment kind is v1\.2/.test(r.content) && !/PASS-LINE-NOISE|PASS one/.test(r.content) && r.content.length < SUITE_CAP + 700, `${r.content.length} chars`);
    check("run_suite: a failure is a failed test run (for the Desk)", r.ok === false && r.test.name === "run_suite program" && r.test.ok === false, JSON.stringify(r.test).slice(0, 120));
    const r2 = await toolSuite({ target: "program" }, sctx, fake, lister(["a-tests.mjs", "b-tests.mjs"]));
    check("run_suite: all passing is short and says so", r2.ok === true && !/Failing output/.test(r2.content) && r2.content.length < 400 && /^run_suite\("program"\): 3\/3 suites passed · assertions: 86 passed, 0 failed/.test(r2.content), r2.content);
    calls.length = 0;
    const rw = await toolSuite({ target: "workshop" }, sctx, fake);
    check("run_suite workshop: runs workshop_lead.mjs --self-test", calls.length === 1 && calls[0].name === "workshop_lead.mjs" && calls[0].extra.join(" ") === "--self-test" && /^run_suite\("workshop"\): 1\/1 suites passed · assertions: 183 passed, 0 failed/.test(rw.content), rw.content);
    check("run_suite: an unknown target is a usage error", (await toolSuite({ target: "everything" }, sctx, fake)).usageError === true, "");
    const rh = await toolSuite({}, { ...sctx, changed: new Set(["d:\\demo\\program\\house_check.mjs"]) }, fake, lister(["a-tests.mjs"]));
    check("run_suite: house_check.mjs is skipped when it was changed in this task", /house_check skipped/.test(rh.content) && !calls.some((c) => c.name === "house_check.mjs" && rh), rh.content);
    // the real runner, on throwaway files: a pass, a fail, and one that hangs (stopped by the per-file timeout)
    const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-suite-"));
    try {
      const f = (n, body) => { const p = path.join(dir, n); writeFileSync(p, body); return p; };
      const files = [f("ok-tests.mjs", 'console.log("PASS fine");\nconsole.log("\\n1 passed, 0 failed");\n'), f("bad-tests.mjs", 'console.log("PASS fine");\nconsole.log("FAIL  broken thing");\nconsole.log("\\n1 passed, 1 failed");\nprocess.exitCode = 1;\n'), f("hang-tests.mjs", "setInterval(() => {}, 1000);\n")];
      const rr = await toolSuite({}, { ...sctx, suiteTimeout: 2500, signal: null }, runNodeFile, () => ({ files, houseCheck: null }));
      check("run_suite (real runner): pass, fail and a hung file all reported", /^run_suite\("program"\): 1\/3 suites passed, 2 failed · assertions: 2 passed, 1 failed/.test(rr.content) && /--- bad-tests\.mjs: exit 1, 1 failed of 2 ---/.test(rr.content) && /--- hang-tests\.mjs: stopped after 2\.5 s/.test(rr.content), rr.content.slice(0, 500));
    } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
    // child processes (Nov 19 smoke test: 12 of 22 suites refused with ERR_ACCESS_DENIED (ChildProcess))
    {
      const fakeSb = ["--permission", "--allow-fs-read=D:\\Demo\\Program\\*", "--allow-fs-read=D:\\Demo\\Workshop\\*", "--allow-fs-read=C:\\Temp\\*", "--allow-fs-write=C:\\Temp\\*"];
      const seen = [];
      const grab = async (abs, flags, c, ms, extra) => { seen.push({ name: abs.split(/[\\/]/).pop(), flags }); return { code: 0, out: "1 passed, 0 failed", killed: false }; };
      await toolSuite({}, { ...sctx, sandbox: fakeSb }, grab, () => ({ files: ["D:\\Demo\\Program\\tests\\nightcards-tests.mjs"], houseCheck: "D:\\Demo\\Program\\house_check.mjs" }));
      await toolSuite({ target: "workshop" }, { ...sctx, sandbox: fakeSb }, grab);
      const nc = seen.find((x) => x.name === "nightcards-tests.mjs"), hc = seen.find((x) => x.name === "house_check.mjs"), wl = seen.find((x) => x.name === "workshop_lead.mjs");
      check("child processes: Program tests get --allow-child-process plus every read/write limit unchanged", nc && nc.flags.includes("--allow-child-process") && fakeSb.every((f) => nc.flags.includes(f)) && nc.flags.length === fakeSb.length + 1, JSON.stringify(nc?.flags));
      check("child processes: the Workshop self-test gets it too (its checks start git and node); house_check still runs unsandboxed as before", wl && wl.flags.includes("--allow-child-process") && hc && hc.flags.length === 0, JSON.stringify({ wl: wl?.flags, hc: hc?.flags }));
      const rtP = testFlagsFor("d:\\demo\\program\\tests\\nightcards-tests.mjs", { sandbox: fakeSb }), rtW = testFlagsFor("d:\\demo\\workshop\\tests\\x-tests.mjs", { sandbox: fakeSb });
      check("child processes: run_test gives it to Program\\tests only (Workshop\\tests keep the plain sandbox)", rtP.includes("--allow-child-process") && rtP.length === fakeSb.length + 1 && JSON.stringify(rtW) === JSON.stringify(fakeSb), JSON.stringify({ rtP, rtW }));
      // the real thing: a throwaway test that starts a child process (as journal.mjs starts powershell), in a real Node sandbox
      const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-child-"));
      try {
        const t = path.join(dir, "spawns-tests.mjs");
        writeFileSync(t, 'import { execFileSync } from "node:child_process";\nconst out = String(execFileSync(process.execPath, ["-e", "console.log(6*7)"])).trim();\nconsole.log(out === "42" ? "PASS  a child process ran" : "FAIL  child said " + out);\nconsole.log("\\n" + (out === "42" ? "1 passed, 0 failed" : "0 passed, 1 failed"));\n');
        const star = IS_WIN ? "\\*" : "*", d = dir + path.sep;
        let sb = null;
        for (const perm of ["--permission", "--experimental-permission"]) {
          const f = [perm, `--allow-fs-read=${d}${star}`, `--allow-fs-write=${d}${star}`];
          const r = spawnSync(process.execPath, [...f, "-e", "1"], { encoding: "utf8", timeout: 15000 });
          if (r.status === 0) { sb = f; break; }
        }
        if (!sb) check("child processes: a real Node sandbox is available here", false, `Node ${process.version}`);
        else {
          const without = await runNodeFile(t, sb, { signal: null }, 20000);
          check("child processes: without the flag, the sandbox refuses a test that starts a program (the smoke-test failure)", without.code !== 0 && /ERR_ACCESS_DENIED/.test(without.out), without.out.slice(0, 200));
          const rr = await toolSuite({}, { ...sctx, sandbox: sb, signal: null }, runNodeFile, () => ({ files: [t], houseCheck: null }));
          check("child processes: under run_suite(\"program\") that test now runs and passes", rr.ok === true && /^run_suite\("program"\): 1\/1 suites passed · assertions: 1 passed, 0 failed/.test(rr.content), rr.content.slice(0, 300));
          const r2 = spawnSync(process.execPath, [...withChild(sb), "-e", `require("fs").readFileSync(${JSON.stringify(path.join(os.homedir(), ".workshop-not-allowed"))})`], { encoding: "utf8", timeout: 15000 });
          check("child processes: the read limits still hold with the flag (outside the allowed folders is refused)", /ERR_ACCESS_DENIED/.test(r2.stderr), r2.stderr.slice(0, 200));
        }
      } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
    }
    check("run_suite: in the breaker (default target = \"program\"), reset by any edit", TRACKED.has("run_suite") && TRACKED.has("diff_files") && callKey("run_suite", {}) === callKey("run_suite", { target: "Program " }) && callKey("run_suite", { target: "workshop" }) !== callKey("run_suite", {}), "");
    const w = mockWorld({ script: (k) => (k === 1 || k === 2 || k === 4 ? { calls: [["run_suite", {}]] } : k === 3 ? { calls: [["edit_file", { path: "Program/x.mjs" }]] } : {}), tool: (name) => (name === "edit_file" ? { content: "Edited.", ok: true } : { content: 'run_suite("program"): 22/22 suites passed' }) });
    await runMock(w, { task: "suite breaker" });
    const tm = lastThread(w).messages.filter((m) => m.role === "tool").map((m) => m.content);
    check("run_suite: a repeat with no edit is skipped; after an edit it runs again", w.log.toolRuns.filter((x) => x.name === "run_suite").length === 2 && tm[1] === REPEAT_MSG, w.log.toolRuns.map((x) => x.name).join(","));
    check("run_suite: system prompt and description say to run it after editing Program\\", systemPrompt("build", "").includes('After editing any Program\\ file, run `run_suite("program")` before writing your Lead Report.') && READ_TOOLS.find((t) => t.function.name === "run_suite").function.description.includes('After editing any Program\\ file, run run_suite("program") before writing your Lead Report.'), "");
  }

  // 7. small pieces
  check("usage: prompt_tokens when given", usageOf({ prompt_tokens: 1234 }, { prompt_n: 10, cache_n: 5 }).prompt === 1234, "");
  check("usage: else timings.prompt_n + cache_n", usageOf(null, { prompt_n: 10, cache_n: 90 }).prompt === 100, usageOf(null, { prompt_n: 10, cache_n: 90 }).prompt);
  const ctxE = { meter: { tokens: 1000, chars: 3200 }, toolChars: 0 };
  check("estimate: real count + 3.2 characters per token since", estimatePrompt(ctxE, [{ role: "tool", content: "y".repeat(3200 - 24 + 6400) }]) === 3000, estimatePrompt(ctxE, [{ role: "tool", content: "y".repeat(3200 - 24 + 6400) }]));
  // Dec 8, 2026: the answer room scales with the window (a quarter, up to MAX_TOKENS), so 32k keeps 24,576 for the prompt
  check("budget: n_ctx minus the answer room", promptBudgetOf(65536) === 65536 - MAX_TOKENS && promptBudgetOf(32768) === 32768 - 8192 && promptBudgetOf(0) === 32768 - MAX_TOKENS, "");
  check("caps: read_file up to 450 lines; search/test outputs ~8,000", READ_MAX_LINES === 450 && OUT_CAP === 8000 && headTail("z".repeat(20000), OUT_CAP).length < OUT_CAP + 80, "");
  check("callKey: same read spelled two ways", callKey("read_file", { path: "Program/home.mjs" }) === callKey("read_file", { path: "D:\\Demo\\Program\\home.mjs", start_line: 1, end_line: 250 }), "");
  check("callKey: different lines are different calls", callKey("read_file", { path: "Program/home.mjs", start_line: 251 }) !== callKey("read_file", { path: "Program/home.mjs" }), "");
}

export { leadTests2 };
