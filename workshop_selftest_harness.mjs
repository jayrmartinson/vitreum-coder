// workshop_selftest_harness.mjs — 11. the self-test, part 9 (Day 3B, Nov 20, 2026): the harness adapters. The contract,
// Built-In passing straight through, a made-up OpenCode server (HTTP + its live event stream) and a made-up Pi (a small
// Node program that speaks Pi's RPC lines), both with Stop; the external-harness notice on the page. No real OpenCode or
// Pi is started; nothing leaves this PC.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { LABELS, getHarness } from "./workshop_harness.mjs";
import { openCodeUrl } from "./workshop_harness_opencode.mjs";
import { resolvePi } from "./workshop_harness_pi.mjs";
import { PAGE } from "./workshop_page.mjs";
import { startServer } from "./workshop_server.mjs";

const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
// a throwaway thread store, and the page's events
const memIO = () => { const saved = []; return { saved, io: { readThread: () => { throw new Error("no thread"); }, saveThread: (t) => saved.push(JSON.parse(JSON.stringify(t))), now: () => new Date("2026-11-20T12:00:00") } }; };
const within = (p, ms = 12000) => Promise.race([p, new Promise((r) => setTimeout(r, ms, "timeout"))]);
const job = (task, mode = "inspect") => ({ task, mode, allowDesk: true, pins: [], threadId: null });

// a made-up OpenCode: health, a session, prompt_async, and an event stream with an assistant text part and one tool
async function fakeOpenCode({ idle = true } = {}) {
  const log = { calls: [], aborted: false }; let streams = [];
  const send = (o) => streams.forEach((r) => r.write(`data: ${JSON.stringify(o)}\n\n`));
  const srv = await serve((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      log.calls.push(`${req.method} ${req.url}`);
      if (req.url === "/global/health") return res.end(JSON.stringify({ healthy: true, version: "1.18.5" }));
      if (req.url === "/event") { res.writeHead(200, { "Content-Type": "text/event-stream" }); res.flushHeaders(); streams.push(res); return; }
      if (req.method === "POST" && req.url === "/session") return res.end(JSON.stringify({ id: "ses_test1" }));
      if (req.url === "/session/ses_test1/prompt_async") {
        log.prompt = JSON.parse(b); res.writeHead(204); res.end();
        setTimeout(() => {
          send({ type: "message.updated", properties: { info: { id: "msg_u", role: "user", sessionID: "ses_test1" } } });
          send({ type: "message.part.updated", properties: { part: { id: "p0", messageID: "msg_u", sessionID: "ses_test1", type: "text", text: "the user's own words" } } });
          send({ type: "message.updated", properties: { info: { id: "msg_a", role: "assistant", sessionID: "ses_test1" } } });
          send({ type: "message.part.updated", properties: { part: { id: "p1", messageID: "msg_a", sessionID: "ses_test1", type: "text", text: "Hello " }, delta: "Hello " } });
          send({ type: "message.part.updated", properties: { part: { id: "p1", messageID: "msg_a", sessionID: "ses_test1", type: "text", text: "Hello world" } } });
          send({ type: "message.part.updated", properties: { part: { id: "t1", callID: "c1", messageID: "msg_a", sessionID: "ses_test1", type: "tool", tool: "read", state: { status: "running", input: { filePath: "x.mjs" } } } } });
          send({ type: "message.part.updated", properties: { part: { id: "t1", callID: "c1", messageID: "msg_a", sessionID: "ses_test1", type: "tool", tool: "read", state: { status: "completed", input: { filePath: "x.mjs" }, output: "1| ok" } } } });
          send({ type: "message.part.updated", properties: { part: { id: "p9", messageID: "msg_other", sessionID: "ses_other", type: "text", text: "another session" } } });
          if (idle) send({ type: "session.idle", properties: { sessionID: "ses_test1" } });
        }, 30);
        return;
      }
      if (req.url === "/session/ses_test1/abort") { log.aborted = true; res.end("true"); streams.forEach((r) => r.end()); streams = []; return; }
      res.writeHead(404); res.end("{}");
    });
  });
  return { srv, log, url: `http://127.0.0.1:${srv.address().port}` };
}
// a made-up Pi: reads the prompt line, answers with Pi's RPC records; "hang" waits for an abort (or ignores it)
const FAKE_PI = `
let buf = ""; const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n"); const mode = process.env.FAKE_PI || "ok";
if (process.argv.includes("--version")) { process.stdout.write("0.99.0\\n"); process.exit(0); }
process.stdin.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\\n")) >= 0) { const o = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); on(o); } });
function on(o) {
  if (o.type === "prompt") {
    out({ id: o.id, type: "response", command: "prompt", success: true });
    out({ type: "agent_start" });
    out({ type: "message_update", assistantMessageEvent: { type: "thinking_delta", contentIndex: 0, delta: "hmm" } });
    out({ type: "message_update", assistantMessageEvent: { type: "text_delta", contentIndex: 1, delta: "Pi says \\u2028 hi" } });
    out({ type: "tool_execution_start", toolCallId: "call_1", toolName: "bash", args: { command: "ls" } });
    out({ type: "tool_execution_end", toolCallId: "call_1", toolName: "bash", result: { content: [{ type: "text", text: "a.txt" }] }, isError: false });
    if (mode === "ok") { out({ type: "agent_end", messages: [], willRetry: false }); out({ type: "agent_settled", aborted: false }); }
  }
  if (o.type === "abort" && mode === "hang") { out({ type: "response", command: "abort", success: true }); out({ type: "agent_end", messages: [], willRetry: false }); }
}
setInterval(() => {}, 1000);
`;

async function harnessTests(check) {
  // ---- the contract ----
  const ids = ["builtin", "opencode", "pi"].map((type) => getHarness({ root: os.tmpdir(), harness: { type, externalUrl: "", externalCmd: "" } }));
  check("harness: getHarness gives id, label, isExternal, probe(), runTask(ctx, callbacks), abort(ctx) for Built-In, OpenCode and Pi; an unknown kind is Built-In",
    ids.every((h) => typeof h.id === "string" && typeof h.label === "string" && typeof h.isExternal === "boolean" && typeof h.probe === "function" && typeof h.runTask === "function" && typeof h.abort === "function")
    && ids.map((h) => `${h.id}:${h.isExternal}`).join(",") === "builtin:false,opencode:true,pi:true" && getHarness({ harness: { type: "nope" } }).id === "builtin" && LABELS.builtin === "Vitreum Built-In", ids.map((h) => h.id).join());
  let seen = null; const bi = getHarness({ harness: { type: "builtin" } }, { runTask: (j, e, s) => { seen = { j, e, s }; return "ran"; } });
  const sig = new AbortController().signal, emitFn = () => {}, j0 = job("x");
  check("harness: Built-In passes the task, the page's emit and the Stop signal straight to workshop_run.mjs (no change in behaviour)", bi.runTask({ job: j0, signal: sig }, { emit: emitFn }) === "ran" && seen.j === j0 && seen.e === emitFn && seen.s === sig, "not passed through");

  // ---- OpenCode ----
  const oc = await fakeOpenCode(), m1 = memIO(), ev1 = [];
  const h1 = getHarness({ root: os.tmpdir(), harness: { type: "opencode", externalUrl: oc.url } }, { io: m1.io });
  const pr = await h1.probe();
  await within(h1.runTask({ job: job("Check the tool trace", "inspect"), signal: new AbortController().signal }, { emit: (e) => ev1.push(e) }));
  const text1 = ev1.filter((e) => e.type === "text").map((e) => e.t).join(""), t1 = m1.saved[0]?.turns[0];
  check("OpenCode: health answers -> probe ok with its version", pr.ok === true && pr.version === "1.18.5", JSON.stringify(pr));
  check("OpenCode: an Inspect turn goes to its read-only 'plan' agent as one text part", oc.log.prompt?.agent === "plan" && oc.log.prompt.parts[0].type === "text" && /Check the tool trace/.test(oc.log.prompt.parts[0].text), JSON.stringify(oc.log.prompt));
  check("OpenCode: the assistant's text streams to the bench once (no echo of the user's words, nothing from other sessions)", text1 === "Hello world", JSON.stringify(text1));
  check("OpenCode: a tool call shows as a step when it starts and when it finishes", ev1.filter((e) => e.type === "step").map((e) => e.label).join(" | ") === "read | read done", ev1.filter((e) => e.type === "step").map((e) => e.label).join(" | "));
  check("OpenCode: the turn is saved in the thread (harness, report, its session for follow-ups), then report and done", t1?.harness === "opencode" && t1.report === "Hello world" && t1.status === "done" && m1.saved[0].external?.session === "ses_test1"
    && ev1.at(-2)?.type === "report" && ev1.at(-1)?.type === "done" && /its own permissions; no Vitreum archive/.test(ev1.at(-2).copy) && ev1[0].allowDesk === false, JSON.stringify(t1 && { h: t1.harness, s: t1.status }));
  oc.srv.closeAllConnections?.(); oc.srv.close();
  const oc2 = await fakeOpenCode({ idle: false }), m2 = memIO(), ev2 = [], ac2 = new AbortController();
  const h2 = getHarness({ harness: { type: "opencode", externalUrl: oc2.url } }, { io: m2.io });
  const run2 = h2.runTask({ job: job("Long one", "build"), signal: ac2.signal }, { emit: (e) => ev2.push(e) });
  setTimeout(() => ac2.abort(), 300); await within(run2);
  check("OpenCode: Stop sends POST /session/:id/abort and the turn ends as stopped (a Build turn uses the 'build' agent)", oc2.log.aborted && oc2.log.prompt?.agent === "build" && m2.saved[0]?.turns[0].status === "stopped" && ev2.at(-1)?.status === "stopped", JSON.stringify([oc2.log.aborted, m2.saved[0]?.turns[0].status]));
  oc2.srv.closeAllConnections?.(); oc2.srv.close();
  const refusedUrl = (u) => { try { openCodeUrl(u); return false; } catch { return true; } };
  check("OpenCode: only an address on this PC; nothing listening -> plain install/start words, not a raw error", refusedUrl("http://10.0.0.5:4096") && refusedUrl("http://u:p@127.0.0.1:4096") && openCodeUrl("") === "http://127.0.0.1:4096"
    && /opencode serve/.test((await getHarness({ harness: { type: "opencode", externalUrl: "http://127.0.0.1:9" } }).probe()).hint || ""), "");

  // ---- Pi ----
  const dir = mkdtempSync(path.join(os.tmpdir(), "wl-pi-")), script = path.join(dir, "fake-pi.mjs"); writeFileSync(script, FAKE_PI);
  const viaNode = (mode) => (file, args, opts) => spawn(process.execPath, [script, ...args], { ...opts, env: { ...process.env, FAKE_PI: mode } });
  const m3 = memIO(), ev3 = [];
  const h3 = getHarness({ root: dir, harness: { type: "pi", externalCmd: script } }, { io: m3.io, spawnImpl: viaNode("ok") });
  const pp = await h3.probe();
  await within(h3.runTask({ job: job("List files"), signal: new AbortController().signal }, { emit: (e) => ev3.push(e) }));
  const t3 = m3.saved[0]?.turns[0];
  check("Pi: --version answers -> probe ok", pp.ok === true && pp.version === "0.99.0", JSON.stringify(pp));
  check("Pi: text and thinking stream (a U+2028 inside a string does not split a record), tool calls become steps, agent_end ends the turn",
    ev3.filter((e) => e.type === "text").map((e) => e.t).join("") === "Pi says   hi" && ev3.some((e) => e.type === "think" && e.t === "hmm")
    && ev3.filter((e) => e.type === "step").map((e) => e.label).join(" | ") === "bash | bash done" && t3?.status === "done" && t3.harness === "pi", JSON.stringify(ev3.filter((e) => e.type !== "status").map((e) => e.type)));
  const m4 = memIO(), ev4 = [], ac4 = new AbortController();
  const h4 = getHarness({ root: dir, harness: { type: "pi", externalCmd: script } }, { io: m4.io, spawnImpl: viaNode("hang") });
  const run4 = h4.runTask({ job: job("Hang on"), signal: ac4.signal }, { emit: (e) => ev4.push(e) });
  const t4 = Date.now(); let t4end = 0; setTimeout(() => ac4.abort(), 250); await within(run4.then(() => { t4end = Date.now(); }));
  check("Pi: Stop sends {type: abort}; Pi ends the run itself at once (not by being killed) and the turn is stopped", m4.saved[0]?.turns[0].status === "stopped" && ev4.at(-1)?.status === "stopped" && t4end - t4 < 1500, JSON.stringify([m4.saved[0]?.turns[0].status, t4end - t4]));
  const m5 = memIO(), ev5 = [], ac5 = new AbortController(); let child5 = null;
  const h5 = getHarness({ root: dir, harness: { type: "pi", externalCmd: script } }, { io: m5.io, exitWaitMs: 300, spawnImpl: (f, a, o) => (child5 = viaNode("deaf")(f, a, o)) });
  const run5 = h5.runTask({ job: job("Deaf"), signal: ac5.signal }, { emit: (e) => ev5.push(e) });
  setTimeout(() => ac5.abort(), 250); await within(run5); await new Promise((r) => setTimeout(r, 400));
  check("Pi: a Pi that ignores the abort is ended after the wait, and the turn still ends as stopped", m5.saved[0]?.turns[0].status === "stopped" && child5 && (child5.exitCode !== null || child5.signalCode !== null), JSON.stringify([m5.saved[0]?.turns[0].status, child5?.exitCode, child5?.signalCode]));
  let bad = ""; try { resolvePi("pi & calc"); } catch (e) { bad = e.message; }
  check("Pi: the command is a plain program name or path (shell words refused); missing -> the npm install words", /plain program/.test(bad)
    && /npm install -g @mariozechner\/pi-coding-agent/.test((await getHarness({ harness: { type: "pi", externalCmd: path.join(dir, "no-such-pi") } }).probe()).hint), bad);
  let capArgs = null, capEnv = null, capModels = null;
  const m6 = memIO();
  const h6 = getHarness({ root: dir, backend: { type: "llamacpp", baseUrl: "http://127.0.0.1:28505", model: "coder" }, harness: { type: "pi", externalCmd: script } }, {
    io: m6.io,
    spawnImpl: (f, a, o) => {
      capArgs = a; capEnv = o?.env || {};
      try { capModels = JSON.parse(readFileSync(path.join(capEnv.PI_CODING_AGENT_DIR, "models.json"), "utf8")); } catch {}
      return viaNode("ok")(f, a, o);
    },
  });
  await within(h6.runTask({ job: job("hi", "inspect"), signal: new AbortController().signal }, { emit: () => {} }));
  const mNoPi = memIO(), evNoPi = []; let piSpawnedNo = false;
  await within(getHarness({ root: dir, backend: { type: "ollama", baseUrl: "http://127.0.0.1:11434", model: "" }, harness: { type: "pi", externalCmd: script } }, {
    io: mNoPi.io, spawnImpl: (f, a, o) => { piSpawnedNo = true; return viaNode("ok")(f, a, o); },
  }).runTask({ job: job("hi", "inspect"), signal: new AbortController().signal }, { emit: (e) => evNoPi.push(e) }));
  const noModelText = JSON.stringify({ ev: evNoPi, saved: mNoPi.saved });
  check("Pi: local brain writes ephemeral models.json + --provider vitreum + PI_TELEMETRY=0 + read-only tools in Inspect; missing model name is refused before Pi starts",
    capEnv?.PI_TELEMETRY === "0" && capModels?.providers?.vitreum?.baseUrl === "http://127.0.0.1:28505/v1"
    && capModels?.providers?.vitreum?.models?.[0]?.id === "coder"
    && capArgs?.includes("--provider") && capArgs?.includes("vitreum") && capArgs?.includes("--tools") && capArgs?.includes("read,grep,find,ls")
    && !piSpawnedNo && /needs a model name/.test(noModelText),
    JSON.stringify({ capArgs, baseUrl: capModels?.providers?.vitreum?.baseUrl, tel: capEnv?.PI_TELEMETRY, noModelText: noModelText.slice(0, 200) }));
  await new Promise((r) => setTimeout(r, 300));
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

  // ---- the notice on the page and in the server ----
  const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n"), srv = String(startServer);
  check("notice: an external harness shows a badge that it uses its own permissions, and Open Desk is switched off", /id="hBadge"/.test(PAGE) && /\$\("desk"\)\.disabled = !!ext/.test(scripts) && /hn\.warn/.test(scripts)
    && /allowDesk: job\.allowDesk === true && FENCE\.companions\.size > 0 && !harness\.isExternal/.test(srv) && /harness\.runTask\(\{ job, signal: ac\.signal/.test(srv), "not wired");
}

export { harnessTests };
