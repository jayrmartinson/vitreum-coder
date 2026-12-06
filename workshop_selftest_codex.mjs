// workshop_selftest_codex.mjs — the self-test for the Codex CLI harness (Dec 5, 2026): resolveCodex and its launcher, the
// probe, the loopback Responses-API shim (workshop_codex_shim.mjs) against a made-up Chat Completions brain, and whole
// runs through a made-up Codex (a small Node program that speaks `codex exec --json` lines and calls the shim the way
// Codex does). No real Codex, no OpenAI, nothing outside 127.0.0.1; ~/.codex is never read or written; every file is in
// a throwaway folder.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LABELS, getHarness } from "./workshop_harness.mjs";
import { codexArgs, launchCodex, resolveCodex, upstreamFor } from "./workshop_harness_codex.mjs";
import { startCodexShim, toChatRequest } from "./workshop_codex_shim.mjs";
import { ConfigError, HARNESSES, buildConfig } from "./workshop_config.mjs";
import { settingsRoute } from "./workshop_settings_api.mjs";
import { PAGE } from "./workshop_page.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
const within = (p, ms = 15000) => Promise.race([p, new Promise((r) => setTimeout(r, ms, "timeout"))]);
const memIO = (thread = null) => { const saved = []; return { saved, io: { readThread: () => { if (thread) return JSON.parse(JSON.stringify(thread)); throw new Error("no thread"); }, saveThread: (t) => saved.push(JSON.parse(JSON.stringify(t))), now: () => new Date("2026-12-05T12:00:00") } }; };
const job = (task, mode = "inspect", threadId = null) => ({ task, mode, allowDesk: true, pins: [], threadId });
const SECRET = "sk-test-SECRET-1234567890abcdef";

// a made-up Chat Completions brain: streams "Hel" "lo", then one tool call in two argument pieces, then usage; or a 400
async function fakeBrain() {
  const log = { bodies: [], auth: [] };
  const srv = await serve((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      if (req.url !== "/v1/chat/completions" || req.method !== "POST") { res.writeHead(404); res.end("{}"); return; }
      const body = JSON.parse(b); log.bodies.push(body); log.auth.push(req.headers.authorization || "");
      if (body.messages?.some((m) => m.content === "please fail")) { res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: `bad request for key ${SECRET}` } })); return; }
      if (!body.stream) { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Whole reply" } }], usage: { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 } })); return; }
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      chunk({ choices: [{ delta: { reasoning_content: "thinking…" } }] });
      chunk({ choices: [{ delta: { content: "Hel" } }] });
      chunk({ choices: [{ delta: { content: "lo" } }] });
      chunk({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_9", type: "function", function: { name: "shell", arguments: "{\"command\":" } }] } }] });
      chunk({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "[\"ls\"]}" } }] } }] });
      chunk({ choices: [{ delta: {}, finish_reason: "tool_calls" }] });
      chunk({ choices: [], usage: { prompt_tokens: 11, completion_tokens: 5, total_tokens: 16 } });
      res.end("data: [DONE]\n\n");
    });
  });
  return { srv, log, origin: `http://127.0.0.1:${srv.address().port}` };
}
const sseEvents = (text) => text.split("\n\n").map((blk) => blk.split("\n").find((l) => l.startsWith("data: "))).filter(Boolean).map((l) => JSON.parse(l.slice(6)));

// a made-up Codex: --version; exec reads the task on stdin, calls the shim like Codex would (token from the environment),
// then prints `codex exec --json` lines. FAKE_CODEX = ok | hang | fail
const FAKE_CODEX = `
import { writeFileSync } from "node:fs";
const mode = process.env.FAKE_CODEX || "ok", out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
const args = process.argv.slice(2);
if (args.includes("--version")) { process.stdout.write("codex-cli 0.99.0\\n"); process.exit(0); }
let prompt = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", async () => {
  const ri = args.indexOf("resume"), tid = ri >= 0 ? args[ri + 1] : "th_fake_1";
  const baseArg = args.find((a) => a.startsWith("model_providers.vitreum.base_url="));
  const log = { args, hasKey: !!process.env.VITREUM_CODEX_KEY, prompt, shimText: "", shimCompleted: false, fnCall: null, noToken: 0 };
  out({ type: "thread.started", thread_id: tid });
  out({ type: "turn.started" });
  if (baseArg) {
    const base = JSON.parse(baseArg.slice(baseArg.indexOf("=") + 1));
    log.noToken = (await fetch(base + "/responses", { method: "POST", body: "{}" })).status;
    const r = await fetch(base + "/responses", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.VITREUM_CODEX_KEY },
      body: JSON.stringify({ model: "gpt-x", instructions: "Be brief.", stream: true, input: [{ type: "message", role: "user", content: [{ type: "input_text", text: prompt }] }],
        tools: [{ type: "function", name: "shell", parameters: { type: "object", properties: { command: { type: "array" } } } }, { type: "custom", name: "apply_patch" }] }) });
    const evs = (await r.text()).split("\\n\\n").map((b) => b.split("\\n").find((l) => l.startsWith("data: "))).filter(Boolean).map((l) => JSON.parse(l.slice(6)));
    log.shimText = evs.filter((e) => e.type === "response.output_text.delta").map((e) => e.delta).join("");
    log.shimCompleted = evs.at(-1)?.type === "response.completed";
    log.fnCall = evs.find((e) => e.type === "response.output_item.done" && e.item.type === "function_call")?.item || null;
  }
  if (process.env.FAKE_CODEX_LOG) writeFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify(log));
  if (mode === "hang") { setInterval(() => {}, 1000); return; }
  if (mode === "fail") { out({ type: "error", message: "Reconnecting... 1/5" }); out({ type: "turn.failed", error: { message: "the model refused" } }); process.exit(1); }
  out({ type: "item.started", item: { id: "item_0", type: "command_execution", command: "ls", aggregated_output: "", exit_code: null, status: "in_progress" } });
  out({ type: "item.completed", item: { id: "item_0", type: "command_execution", command: "ls", aggregated_output: "a.txt\\n", exit_code: 0, status: "completed" } });
  out({ type: "item.completed", item: { id: "item_1", type: "reasoning", text: "looked at files" } });
  out({ type: "item.completed", item: { id: "item_2", type: "agent_message", text: "Codex says " + log.shimText + " \\u2028 done" } });
  out({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 4 } });
  process.exit(0);
});
`;

async function codexTests(check) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "wl-codex-"));
  const brain = await fakeBrain();
  try {
    // ---- 1. resolveCodex and the launcher ----
    const refused = (c) => { try { resolveCodex(c); return false; } catch (e) { return /plain program/.test(e.message); } };
    const binDir = path.join(dir, "bin"); mkdirSync(binDir); writeFileSync(path.join(binDir, "codex.cmd"), "@echo off\r\n"); const exeDir = path.join(dir, "winget"); mkdirSync(exeDir); writeFileSync(path.join(exeDir, "codex.exe"), ""); writeFileSync(path.join(exeDir, "codex.cmd"), "");
    const script = path.join(dir, "fake-codex.mjs"); writeFileSync(script, FAKE_CODEX);
    check("Codex: resolveCodex refuses shell words (&, |, ;, quotes, %, <, >) and finds codex.cmd on PATH, codex.exe before codex.cmd, or a full path",
      ["codex & calc", "codex|x", "codex;x", "codex\"", "%COMSPEC%", "codex > out", "codex < in"].every(refused)
      && resolveCodex("", { env: { PATH: binDir }, isWin: true, local: "" }) === path.join(binDir, "codex.cmd") && resolveCodex("codex", { env: { PATH: `${path.join(dir, "empty")};${exeDir}` }, isWin: true, local: "" }) === path.join(exeDir, "codex.exe")
      && resolveCodex(script) === script && resolveCodex(path.join(dir, "nope.exe")) === "" && resolveCodex("codex", { env: { PATH: path.join(dir, "empty") }, isWin: true, local: "" }) === "", "");
    const calls = []; const rec = (f, a, o) => { calls.push({ f, a, shell: !!o.shell }); return { pid: 0 }; };
    launchCodex(path.join(binDir, "codex.cmd"), ["exec", "-c", 'model="qwen3:8b"', "-"], {}, rec);
    const shimDir = path.join(dir, "npm"); mkdirSync(path.join(shimDir, "node_modules", "@openai", "codex", "bin"), { recursive: true });
    writeFileSync(path.join(shimDir, "codex.cmd"), "@echo off\r\n"); writeFileSync(path.join(shimDir, "node_modules", "@openai", "codex", "bin", "codex.js"), "");
    launchCodex(path.join(shimDir, "codex.cmd"), ["--version"], {}, rec);
    let shellBad = ""; try { launchCodex(path.join(binDir, "codex.cmd"), ["-c", "model=a&calc"], {}, rec); } catch (e) { shellBad = e.message; }
    check("Codex: an npm codex.cmd runs its codex.js through Node with no shell; a bare .cmd goes through cmd.exe only with plain arguments (quotes off, & refused)",
      calls[0].shell && calls[0].a.join(" ") === "exec -c model=qwen3:8b -" && calls[1].f === process.execPath && !calls[1].shell && calls[1].a[0].endsWith(path.join("@openai", "codex", "bin", "codex.js"))
      && /can't pass safely/.test(shellBad) && calls.length === 2, JSON.stringify(calls));

    // ---- 2. the probe ----
    const viaNode = (mode, log = "") => (file, args, opts) => spawn(process.execPath, [script, ...args], { ...opts, env: { ...(opts.env || process.env), FAKE_CODEX: mode, FAKE_CODEX_LOG: log } });
    const pr = await getHarness({ root: dir, harness: { type: "codex", externalCmd: script } }, { spawnImpl: viaNode("ok") }).probe();
    const miss = await getHarness({ root: dir, harness: { type: "codex", externalCmd: path.join(dir, "no-such-codex.exe") } }).probe();
    const h0 = getHarness({ root: dir, harness: { type: "codex", externalCmd: "" } });
    check("Codex: the contract (external, labelled Codex CLI); --version answers -> probe ok; missing -> the npm and winget install words",
      h0.id === "codex" && h0.isExternal === true && h0.label === "Codex CLI" && LABELS.codex === "Codex CLI" && pr.ok === true && pr.version === "codex-cli 0.99.0" && /0\.99\.0 found:/.test(pr.note)
      && miss.ok === false && /npm install -g @openai\/codex/.test(miss.hint) && /winget install --id OpenAI\.Codex/.test(miss.hint), JSON.stringify([pr, miss]));

    // ---- 3. the loopback shim ----
    const shim = await startCodexShim({ upstreamBaseUrl: `${brain.origin}/v1`, model: "local-model", apiKey: SECRET });
    const su = new URL(shim.url);
    const post = (body, auth = `Bearer ${shim.token}`) => fetch(`${shim.url}/v1/responses`, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });
    const noAuth = (await post({ input: "hi" }, "")).status, wrongAuth = (await post({ input: "hi" }, "Bearer nope")).status;
    const req3 = { model: "gpt-5-codex", instructions: "You are Codex.", stream: true, parallel_tool_calls: false, input: [
      { type: "message", role: "developer", content: [{ type: "input_text", text: "<environment_context>cwd</environment_context>" }] },
      { type: "message", role: "user", content: [{ type: "input_text", text: "List the files" }] },
      { type: "reasoning", id: "rs_1", summary: [{ type: "summary_text", text: "I should run ls" }], encrypted_content: null },
      { type: "function_call", call_id: "call_1", name: "shell", arguments: "{\"command\":[\"ls\"]}" },
      { type: "function_call_output", call_id: "call_1", output: "a.txt" },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "One file." }] },
      { type: "message", role: "user", content: [{ type: "input_text", text: "Again" }] }],
      tools: [{ type: "function", name: "shell", description: "run", parameters: { type: "object", properties: { command: { type: "array" } } } }, { type: "custom", name: "apply_patch", format: {} }, { type: "local_shell" }, { type: "web_search" }] };
    const r3 = await post(req3), ev3 = sseEvents(await r3.text()), up3 = brain.log.bodies.at(-1), types = ev3.map((e) => e.type);
    const m3 = up3?.messages || [];
    check("shim: listens on 127.0.0.1 only and refuses a request without its per-run token (401)", su.hostname === "127.0.0.1" && shim.server.address().address === "127.0.0.1" && noAuth === 401 && wrongAuth === 401
      && brain.log.bodies.length === 1, JSON.stringify([su.hostname, noAuth, wrongAuth]));
    check("shim: Responses input -> Chat messages (instructions + developer as one system message, reasoning on the assistant, function_call -> tool_calls, function_call_output -> a tool message)",
      m3.map((m) => m.role).join(",") === "system,user,assistant,tool,assistant,user" && m3[0].content === "You are Codex.\n\n<environment_context>cwd</environment_context>"
      && m3[2].tool_calls?.[0]?.id === "call_1" && m3[2].tool_calls[0].function.name === "shell" && m3[2].reasoning_content === "I should run ls" && m3[3].tool_call_id === "call_1" && m3[3].content === "a.txt"
      && m3[4].content === "One file." && up3.model === "local-model" && up3.stream === true && up3.parallel_tool_calls === false, JSON.stringify(m3).slice(0, 400));
    check("shim: only type 'function' tools go upstream, in Chat Completions shape (custom, local_shell, web_search left out)",
      up3.tools?.length === 1 && up3.tools[0].type === "function" && up3.tools[0].function.name === "shell" && up3.tools[0].function.parameters.type === "object" && up3.tool_choice === "auto", JSON.stringify(up3.tools));
    check("shim: the upstream API key goes only in the upstream Authorization header", brain.log.auth.at(-1) === `Bearer ${SECRET}` && !JSON.stringify(up3).includes(SECRET), brain.log.auth.at(-1));
    const fcDone = ev3.find((e) => e.type === "response.output_item.done" && e.item.type === "function_call")?.item, completed = ev3.at(-1);
    check("shim: the stream comes back as Responses SSE: created, output_item.added, reasoning + output_text deltas, function_call_arguments deltas, output_item.done, completed last",
      r3.headers.get("content-type").startsWith("text/event-stream") && types[0] === "response.created" && types.includes("response.output_item.added") && types.includes("response.reasoning_text.delta")
      && ev3.filter((e) => e.type === "response.output_text.delta").map((e) => e.delta).join("") === "Hello" && types.filter((t) => t === "response.function_call_arguments.delta").length === 2
      && fcDone?.call_id === "call_9" && fcDone.name === "shell" && fcDone.arguments === "{\"command\":[\"ls\"]}" && completed?.type === "response.completed"
      && completed.response.output.map((o) => o.type).join(",") === "reasoning,message,function_call" && completed.response.usage.input_tokens === 11 && completed.response.usage.output_tokens === 5
      && types.indexOf("response.output_item.done") < types.indexOf("response.completed"), types.join(" "));
    const r3b = await post({ input: "plain", stream: false }), j3b = await r3b.json();
    const r3c = await post({ input: "please fail", stream: true }), ev3c = sseEvents(await r3c.text());
    check("shim: stream:false answers one JSON response; an upstream error becomes response.failed with the API key taken out",
      r3b.status === 200 && j3b.status === "completed" && j3b.output[0]?.content?.[0]?.text === "Whole reply" && brain.log.bodies.at(-2)?.stream === false
      && ev3c.at(-1)?.type === "response.failed" && /400/.test(ev3c.at(-1).response.error.message) && !JSON.stringify(ev3c).includes(SECRET), JSON.stringify(ev3c.at(-1)));
    await shim.close();
    let refusedAfter = false; try { await fetch(`${shim.url}/v1/models`, { headers: { Authorization: `Bearer ${shim.token}` }, signal: AbortSignal.timeout(1500) }); } catch { refusedAfter = true; }
    let badHost = ""; try { await startCodexShim({ upstreamBaseUrl: `${brain.origin}/v1`, host: "0.0.0.0" }); } catch (e) { badHost = e.message; }
    const tr = toChatRequest({ input: "x", tools: [{ type: "web_search" }] }, "m");
    check("shim: close() stops listening; it will not bind anywhere but 127.0.0.1; no function tools -> no tools field upstream",
      shim.closed && refusedAfter && /127\.0\.0\.1 only/.test(badHost) && !("tools" in tr) && tr.messages[0].content === "x", JSON.stringify([shim.closed, refusedAfter, badHost]));

    // ---- 4. whole runs through the made-up Codex ----
    const backend = { type: "llamacpp", baseUrl: brain.origin, model: "", apiKeyFile: "" };
    const runOnce = async ({ mode = "ok", jobMode = "inspect", thread = null, abortAfter = 0 } = {}) => {
      const log = path.join(dir, `log-${Math.random().toString(36).slice(2)}.json`), m = memIO(thread), ev = [], shims = [], ac = new AbortController();
      let child = null;
      const h = getHarness({ root: dir, backend, harness: { type: "codex", externalCmd: script } },
        { io: m.io, spawnImpl: (f, a, o) => (child = viaNode(mode, log)(f, a, o)), onShim: (s) => shims.push(s), readKey: async () => "", exitWaitMs: 200 });
      const t0 = Date.now(); if (abortAfter) setTimeout(() => ac.abort(), abortAfter);
      const r = await within(h.runTask({ job: job(`Look around (${jobMode})`, jobMode, thread?.id || null), signal: ac.signal }, { emit: (e) => ev.push(e) }));
      await new Promise((res) => setTimeout(res, abortAfter ? 600 : 50));
      return { r, ev, m, shims, child, ms: Date.now() - t0, log: existsSync(log) ? JSON.parse(readFileSync(log, "utf8")) : null };
    };
    const a = await runOnce({ jobMode: "inspect" }), ta = a.m.saved[0]?.turns[0], argsA = a.log?.args || [];
    const textA = a.ev.filter((e) => e.type === "text").map((e) => e.t).join("");
    check("Codex run: an Inspect turn is `codex exec --json --skip-git-repo-check --sandbox read-only … -`, the task on stdin with the read-only note",
      argsA.slice(0, 5).join(" ") === "exec --json --skip-git-repo-check --sandbox read-only" && argsA.at(-1) === "-" && !argsA.includes("resume") && /^\[Vitreum: this is an Inspect \(read-only\) turn/.test(a.log.prompt) && /Look around \(inspect\)/.test(a.log.prompt), argsA.join(" "));
    check("Codex run: the brain is given as -c overrides (model_provider vitreum, the shim's /v1, wire_api responses, an env-var key, the model); the token is in the environment, not the arguments",
      argsA.includes('model_provider="vitreum"') && argsA.includes(`model_providers.vitreum.base_url="${a.shims[0]?.url}/v1"`) && argsA.includes('model_providers.vitreum.wire_api="responses"')
      && argsA.includes('model_providers.vitreum.env_key="VITREUM_CODEX_KEY"') && argsA.includes('model="coder"') && a.log.hasKey && !argsA.some((x) => x.includes(a.shims[0]?.token)) && a.log.noToken === 401, argsA.join(" "));
    check("Codex run: Codex reached Vitreum's brain through the shim (Responses in, Chat Completions upstream, function call and response.completed back)",
      a.log.shimText === "Hello" && a.log.shimCompleted && a.log.fnCall?.name === "shell" && brain.log.bodies.at(-1)?.model === "coder" && brain.log.bodies.at(-1).tools?.length === 1, JSON.stringify(a.log && { t: a.log.shimText, c: a.log.shimCompleted }));
    check("Codex run: JSON lines -> the bench (thread.started, a command as a step started and done, reasoning as thinking, the agent message as text; U+2028 stays inside its record), turn.completed ends it",
      textA === "Codex says Hello \u2028 done" && a.ev.some((e) => e.type === "think" && e.t === "looked at files") && a.ev.filter((e) => e.type === "step").map((e) => e.label).join(" | ") === "shell | shell done"
      && ta?.status === "done" && ta.harness === "codex" && a.ev.at(-1)?.type === "done", JSON.stringify(a.ev.filter((e) => e.type !== "status").map((e) => e.type)));
    check("Codex run: the Codex thread id is kept with the Workshop thread, and the loopback shim is closed when the run ends",
      a.m.saved[0]?.external?.harness === "codex" && a.m.saved[0].external.session?.codexThreadId === "th_fake_1" && a.shims.length === 1 && a.shims[0].closed === true, JSON.stringify(a.m.saved[0]?.external));
    const prev = { v: 3, id: "2026-12-05_120000_prev", title: "prev", created: "2026-12-05T11:00:00.000Z", updated: "2026-12-05T11:00:00.000Z", messages: null, changed: [], turns: [{ n: 1, task: "first", report: "ok", allowDesk: false }], desk: {}, external: { harness: "codex", session: { codexThreadId: "th_prev_9" } } };
    const b = await runOnce({ jobMode: "build", thread: prev }), argsB = b.log?.args || [];
    check("Codex run: a Build follow-up is --sandbox workspace-write and resumes the same Codex thread (resume <id> -), with no read-only note",
      argsB.includes("--sandbox") && argsB[argsB.indexOf("--sandbox") + 1] === "workspace-write" && argsB.slice(-3).join(" ") === "resume th_prev_9 -" && !/Inspect \(read-only\)/.test(b.log.prompt)
      && b.m.saved[0]?.turns.at(-1)?.status === "done" && b.m.saved[0].external.session.codexThreadId === "th_prev_9" && b.shims[0]?.closed, argsB.join(" "));
    const c = await runOnce({ mode: "hang", abortAfter: 700 }), tc = c.m.saved[0]?.turns[0];
    check("Codex run: Stop ends Codex by process id (its tree), the turn ends as stopped, and the shim is closed",
      tc?.status === "stopped" && c.ev.at(-1)?.status === "stopped" && c.child && (c.child.exitCode !== null || c.child.signalCode !== null) && c.shims[0]?.closed === true && c.ms < 6000, JSON.stringify([tc?.status, c.child?.exitCode, c.child?.signalCode, c.shims[0]?.closed, c.ms]));
    const d = await runOnce({ mode: "fail" }), td = d.m.saved[0]?.turns[0];
    check("Codex run: turn.failed ends the turn as an error with Codex's own words; the shim is closed", td?.status === "error" && /the model refused/.test(td.error || "") && d.shims[0]?.closed === true, JSON.stringify(td && { s: td.status, e: td.error }));
    const mNo = memIO(); let spawnedNo = false;
    await within(getHarness({ root: dir, backend: { type: "ollama", baseUrl: "http://127.0.0.1:9/v1", model: "" }, harness: { type: "codex", externalCmd: script } }, { io: mNo.io, spawnImpl: (f, a2, o) => { spawnedNo = true; return viaNode("ok")(f, a2, o); } })
      .runTask({ job: job("x"), signal: new AbortController().signal }, { emit: () => {} }));
    const noModel = !spawnedNo && mNo.saved[0]?.turns[0]?.status === "error" && /needs a model name/.test(mNo.saved[0].turns[0].error || "") ? "ran" : JSON.stringify(mNo.saved[0]?.turns[0]?.error);
    check("Codex run: upstreamFor gives each brain's /v1 root (Ollama's OpenAI-style side); a brain with no model name is refused in plain words before Codex starts",
      upstreamFor({ type: "llamacpp", baseUrl: "http://127.0.0.1:28505" }) === "http://127.0.0.1:28505/v1" && upstreamFor({ type: "ollama", baseUrl: "http://127.0.0.1:11434/v1" }) === "http://127.0.0.1:11434/v1"
      && upstreamFor({ type: "openai-compat", baseUrl: "https://api.example.com/v2" }) === "https://api.example.com/v2" && noModel === "ran"
      && codexArgs({ mode: "inspect" }).join(" ") === 'exec --json --skip-git-repo-check --sandbox read-only -c approval_policy="never" -'
      && codexArgs({ mode: "inspect", isWin: true }).includes('windows.sandbox="unelevated"'), codexArgs({ mode: "inspect" }).join(" "));

    // ---- 5. the settings, the probe route, the page and the words ----
    const cfgOk = (raw) => { try { return buildConfig(raw); } catch (e) { return e instanceof ConfigError ? e.message : `other: ${e.message}`; } };
    const okC = cfgOk({ harness: { type: "codex", externalCmd: "C:\\Tools\\codex.exe" } }), badT = cfgOk({ harness: { type: "codexx" } }), badC = cfgOk({ harness: { type: "codex", externalCmd: "codex & calc" } });
    check("config: harness.type \"codex\" is accepted (with a plain command); an unknown kind or shell words in the command are refused",
      HARNESSES.includes("codex") && okC?.harness?.type === "codex" && okC.harness.externalCmd === "C:\\Tools\\codex.exe" && /harness\.type must be one of builtin, opencode, pi, codex/.test(badT) && /plain program name/.test(badC), JSON.stringify([typeof okC === "string" ? okC : "ok", badT, badC]));
    const route = async (body) => { let out = null; const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method: "POST" });
      const handled = await settingsRoute(req, new URL("http://127.0.0.1/api/harness/probe"), (s, j) => { out = { s, j }; }, async () => []); return { handled, ...out }; };
    const p1 = await route({ type: "codex", cmd: path.join(dir, "no-such-codex.exe") }), p2 = await route({ type: "codex", cmd: "codex & calc" }), p3 = await route({ type: "bogus" });
    check("settings: POST /api/harness/probe routes \"codex\" to the Codex probe (missing -> install words; shell words -> refused), an unknown kind -> 400",
      p1.handled && p1.s === 200 && p1.j.ok === false && /npm install -g @openai\/codex/.test(p1.j.hint) && p2.s === 200 && /plain program/.test(p2.j.hint) && p3.s === 400 && /codex/.test(p3.j.error), JSON.stringify([p1, p2, p3]));
    check("page: Settings and the wizard offer Codex CLI; the one command box follows the chosen harness (Pi or Codex CLI) and the Codex sandbox note shows",
      (PAGE.match(/<option value="codex" data-i18n="hn\.codex">Codex CLI<\/option><\/select>/g) || []).length === 2 && /id="aHnCmdL" data-i18n="adv\.hnCmd"/.test(PAGE) && /id="aHnCodexNote" data-i18n="hn\.codexNote" hidden/.test(PAGE)
      && /adv\.hnCodexCmd/.test(PAGE) && /\$\("aHnCodexNote"\)\.hidden = !cx/.test(PAGE), "");
    const loc = path.join(HERE, "locales"), en = JSON.parse(readFileSync(path.join(loc, "en.json"), "utf8").replace(/^\uFEFF/, ""));
    const keys = ["hn.codex", "hn.codexNote", "adv.hnCodexCmd", "adv.hnCodexCmdPh"], ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
    const files = readdirSync(loc).filter((f) => f.endsWith(".json"));
    const missing = files.flatMap((f) => { const dd = JSON.parse(readFileSync(path.join(loc, f), "utf8").replace(/^\uFEFF/, "")); return keys.filter((k) => typeof dd[k] !== "string" || !dd[k] || ph(dd[k]) !== ph(en[k])).map((k) => `${f}:${k}`); });
    check(`words: the four Codex CLI words are in all ${files.length} languages, with the same placeholders`, files.length >= 13 && !missing.length && en["hn.codex"] === "Codex CLI", missing.join(" "));
  } finally {
    brain.srv.closeAllConnections?.(); brain.srv.close();
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

export { codexTests };
