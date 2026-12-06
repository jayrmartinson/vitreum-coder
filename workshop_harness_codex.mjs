// workshop_harness_codex.mjs — the Codex CLI bridge (Dec 5, 2026). Part of the Workshop Lead.
// Codex CLI (npm: @openai/codex, or winget OpenAI.Codex) runs once per task as a child process:
//   codex exec --json --skip-git-repo-check --sandbox <read-only|workspace-write> [-c …] [resume <thread id>] -
// The task goes in on stdin ("-"), so Windows never has to quote it; the reply comes back as JSON lines on stdout
// (split on "\n" only): thread.started, turn.started, item.started / item.updated / item.completed (agent_message,
// reasoning, command_execution, file_change, mcp_tool_call, web_search, todo_list, error), turn.completed, turn.failed,
// error. The thread id is kept with the Workshop thread, so a follow-up turn resumes the same Codex thread.
// Inspect -> --sandbox read-only (and a read-only note on the task); Build -> --sandbox workspace-write.
// The brain: Codex is pointed at Vitreum's own brain (llama.cpp, Ollama, LM Studio or a custom OpenAI-style server)
// through workshop_codex_shim.mjs, a Responses-API shim on 127.0.0.1 that lives only for this run. Everything Codex
// needs for that is given as -c overrides on its command line (model_provider="vitreum", …); ~/.codex/config.toml is
// never read or written here. The shim's per-run token goes to Codex in an environment variable, never on the command line.
// Stop ends Codex and its children by process id (taskkill /PID … /T /F), never by image name.
// The command comes from the settings (default "codex"): a plain name looked up on PATH or a full path, never shell
// words. An npm .cmd shim is run through Node directly when its codex.js sits beside it; otherwise through cmd.exe,
// with every argument checked first. Codex uses its own sandbox and tools; Vitreum's fence and archive do not apply.
import { execFile, spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { startCodexShim } from "./workshop_codex_shim.mjs";
import { installedHarnessBin } from "./workshop_harness_install.mjs";

const INSTALL = "Codex CLI was not found. Click Install in Settings → Coding harness (it puts Codex CLI in Vitreum's own folder with Node's npm), or install it yourself (npm install -g @openai/codex, or winget install --id OpenAI.Codex), then test again.";
const PLAIN = /^[A-Za-z0-9 _\\/:.()+-]{1,260}$/;
const SHELL_ARG = /^[A-Za-z0-9 _\\/:.()+=,@-]{0,400}$/;                       // what may pass through cmd.exe (after quotes are taken off)
const MODEL_OK = /^[A-Za-z0-9 _.:\/@+-]{1,200}$/;
const KEY_ENV = "VITREUM_CODEX_KEY";
const READ_ONLY = "[Vitreum: this is an Inspect (read-only) turn. Read and search only; do not create, edit or delete files, and do not run commands that change anything. Plan exact changes instead.]\n\n";
const stopped = () => Object.assign(new Error("Stopped."), { name: "AbortError" });

// the program to run: for "codex" (or nothing), the copy Settings installed (<app>\bin\harnesses\codex) first; else a
// plain name looked up on PATH (codex.exe, codex.cmd, codex), or a full path. local: that installed program ("" = none)
function resolveCodex(cmd, { env = process.env, isWin = process.platform === "win32", local } = {}) {
  const c = String(cmd || "").trim() || "codex";
  if (!PLAIN.test(c)) throw new Error("the Codex command must be a plain program name or path (no quotes, &, |, ;, %, <, >)");
  if (c.toLowerCase() === "codex") { const own = local === undefined ? installedHarnessBin("codex") : local; if (own) return own; }
  if (/[\\/]/.test(c)) return existsSync(c) ? c : "";
  const names = isWin ? [`${c}.exe`, `${c}.cmd`, c] : [c];
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 80)) for (const n of names) { if (!d) continue; const f = path.join(d, n); try { if (statSync(f).isFile()) return f; } catch {} }
  return "";
}
// start it without a shell; an npm .cmd shim runs its codex.js through this Node when it can, else through cmd.exe
function launch(file, args, opts, spawnImpl = spawn) {
  if (/\.js$/i.test(file)) return spawnImpl(process.execPath, [file, ...args], { ...opts, shell: false });   // the installed copy: run by this Node
  if (!/\.(cmd|bat)$/i.test(file)) return spawnImpl(file, args, opts);
  if (!PLAIN.test(file)) throw new Error("the Codex command's path has characters Windows can't pass safely");
  const js = path.join(path.dirname(file), "node_modules", "@openai", "codex", "bin", "codex.js");
  if (existsSync(js)) return spawnImpl(process.execPath, [js, ...args], opts);
  const safe = args.map((a) => String(a).replace(/"/g, ""));                    // Codex reads an unquoted -c value as plain text
  const badArg = safe.find((a) => !SHELL_ARG.test(a));
  if (badArg !== undefined) throw new Error("an argument for Codex has characters cmd.exe can't pass safely");
  return spawnImpl(`"${file}"`, safe.map((a) => (/\s/.test(a) || !a ? `"${a}"` : a)), { ...opts, shell: true });
}
function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode) return;
  if (process.platform === "win32") execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  else try { child.kill("SIGKILL"); } catch {}
}
// JSON lines from a stream, split on LF only (U+2028 inside a string stays inside it)
function lines(stream, onRecord) {
  let buf = "";
  stream.setEncoding("utf8");
  stream.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); if (l.trim()) { try { onRecord(JSON.parse(l)); } catch {} } } });
}

// where the shim sends Vitreum's brain requests: the OpenAI-style /v1 root of the configured backend
function upstreamFor(b) {
  if (!b || !b.baseUrl) return "";
  const u = new URL(b.baseUrl);
  if (b.type === "ollama") return `${u.origin}/v1`;                                // Ollama's OpenAI-style side (tools, streaming)
  return u.pathname.replace(/\/+$/, "") ? b.baseUrl.replace(/\/+$/, "") : `${u.origin}/v1`;
}
const modelFor = (b) => (b?.model || (b?.type === "llamacpp" ? "coder" : ""));
async function defaultReadKey(b) { if (!b?.apiKeyFile) return ""; const { readKey } = await import("./workshop_backends.mjs"); return readKey(b); }
// the -c overrides that point Codex at the shim (TOML strings; nothing is written to ~/.codex)
function providerArgs(shimUrl, model) {
  const q = (s) => JSON.stringify(String(s));
  return ["-c", `model_provider=${q("vitreum")}`, "-c", `model_providers.vitreum.name=${q("Vitreum")}`, "-c", `model_providers.vitreum.base_url=${q(`${shimUrl}/v1`)}`,
    "-c", `model_providers.vitreum.wire_api=${q("responses")}`, "-c", `model_providers.vitreum.env_key=${q(KEY_ENV)}`, "-c", `model=${q(model)}`];
}
function codexArgs({ mode, threadId, shimUrl, model, isWin = false }) {
  return ["exec", "--json", "--skip-git-repo-check", "--sandbox", mode === "build" ? "workspace-write" : "read-only",
    "-c", "approval_policy=\"never\"", ...(isWin ? ["-c", "windows.sandbox=\"unelevated\""] : []),
    ...(shimUrl ? providerArgs(shimUrl, model) : []), ...(threadId ? ["resume", String(threadId)] : []), "-"];
}
const cut = (s, n) => (String(s ?? "").length > n ? String(s).slice(0, n) + "…" : String(s ?? ""));
const PLAIN_ID = /^[A-Za-z0-9_.:-]{1,120}$/;

function codexDriver(cmd, { cwd, backend = null, env = process.env, spawnImpl = spawn, isWin = process.platform === "win32", startShim = startCodexShim, readKey = defaultReadKey, fetchImpl, exitWaitMs = 1500, onShim } = {}) {
  return {
    probe() {
      let file; try { file = resolveCodex(cmd, { env, isWin }); } catch (e) { return Promise.resolve({ ok: false, hint: e.message }); }
      if (!file) return Promise.resolve({ ok: false, hint: INSTALL });
      return new Promise((res) => {
        let out = "", done = false, c;
        const end = (r) => { if (!done) { done = true; clearTimeout(tm); res(r); } };
        const tm = setTimeout(() => { killTree(c); end({ ok: false, hint: "Codex CLI did not answer within 10 s." }); }, 10000);
        try { c = launch(file, ["--version"], { windowsHide: true, env }, spawnImpl); } catch (e) { end({ ok: false, hint: e.message }); return; }
        c.stdout?.on("data", (d) => (out += d)); c.on("error", () => end({ ok: false, hint: INSTALL }));
        c.on("close", (code) => { const v = out.trim().split("\n")[0].slice(0, 60); end(code === 0 ? { ok: true, version: v, note: `Codex CLI ${v.replace(/^codex(-cli)?\s*/i, "")} found: ${file}` } : { ok: false, hint: INSTALL }); });
      });
    },
    async run({ task, mode, signal, hooks, session }) {
      if (signal?.aborted) throw stopped();
      const file = resolveCodex(cmd, { env, isWin });
      if (!file) throw new Error(INSTALL);
      const resumeId = session && typeof session.codexThreadId === "string" && PLAIN_ID.test(session.codexThreadId) ? session.codexThreadId : null;
      let shim = null, model = "";
      try {
        if (!backend || !backend.baseUrl) throw new Error("Codex CLI requires a configured Vitreum brain: choose one in Settings → Brain, then try again.");
        model = modelFor(backend);
        if (!model) throw new Error("Codex CLI needs a model name for this brain: choose one in Settings → Brain, then try again.");
        if (!MODEL_OK.test(model)) throw new Error("the brain's model name has characters Codex CLI can't be given safely");
        shim = await startShim({ upstreamBaseUrl: upstreamFor(backend), model, apiKey: await readKey(backend), ...(fetchImpl ? { fetchImpl } : {}) });
        if (!shim || !shim.url) throw new Error("Codex CLI could not start Vitreum's local shim; refusing to run without it.");
        onShim?.(shim);
        const args = codexArgs({ mode, threadId: resumeId, shimUrl: shim.url, model, isWin });
        const childEnv = { ...env, [KEY_ENV]: shim.token };
        const threadId = await runChild(file, args, childEnv, { task, mode, signal, hooks });
        return { session: threadId ? { codexThreadId: threadId } : resumeId ? { codexThreadId: resumeId } : null };
      } finally {
        if (shim) await shim.close();
      }
    },
  };

  function runChild(file, args, childEnv, { task, mode, signal, hooks }) {
    return new Promise((resolve, reject) => {
      let child;
      try { child = launch(file, args, { cwd, env: childEnv, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }, spawnImpl); } catch (e) { reject(e); return; }
      let finished = false, err = "", threadId = null, turnDone = false, lastError = "", failMsg = "";
      const seen = new Map();                                                     // item id -> text already shown (agent_message / reasoning)
      const tools = new Set();                                                    // tool items already shown as started
      let said = false;
      const finish = (e) => {
        if (finished) return; finished = true;
        signal?.removeEventListener("abort", stop);
        try { child.stdin.end(); } catch {}
        setTimeout(() => killTree(child), exitWaitMs).unref?.();                 // one task, one process: it goes when the task does
        e ? reject(e) : resolve(threadId);
      };
      const stop = () => { killTree(child); finish(stopped()); };
      signal?.addEventListener("abort", stop, { once: true });
      child.on("error", (e) => finish(new Error(e.code === "ENOENT" ? INSTALL : `Codex CLI could not start: ${e.message}`)));
      child.stderr?.on("data", (d) => { err = (err + d).slice(-2000); });
      child.stdin?.on("error", () => {});
      child.on("close", (code) => {
        if (signal?.aborted) return finish(stopped());
        if (turnDone) return finish(null);
        const why = failMsg || lastError || (err.trim() ? err.trim().split("\n").pop().slice(0, 200) : "");
        finish(new Error(failMsg ? `Codex CLI: ${failMsg}` : `Codex CLI stopped before finishing (exit ${code})${why ? ": " + why : ""}`));
      });
      const grow = (it, sink, sep) => {                                          // text that grows across item.updated / item.completed
        const t = String(it.text ?? ""), prev = seen.get(it.id);
        if (prev === undefined) { if (t) { if (sep && said) sink("\n\n"); sink(t); said = said || sep; } seen.set(it.id, t); return; }
        if (t.startsWith(prev) && t.length > prev.length) { sink(t.slice(prev.length)); seen.set(it.id, t); }
      };
      const toolStart = (key, name, input) => { if (!tools.has(key)) { tools.add(key); hooks.tool({ key, name, input }); } };
      const onItem = (kind, it) => {
        if (!it || typeof it !== "object") return;
        const key = String(it.id || `item_${tools.size}`), done = kind === "item.completed";
        switch (it.type) {
          case "agent_message": grow(it, hooks.text, true); break;
          case "reasoning": grow(it, hooks.think, false); break;
          case "command_execution":
            toolStart(key, "shell", String(it.command ?? ""));
            if (done) hooks.tool({ key, name: "shell", done: true, isError: it.status === "failed" || (Number.isInteger(it.exit_code) && it.exit_code !== 0),
              output: `${cut(it.aggregated_output ?? "", 20000)}${Number.isInteger(it.exit_code) ? `\n(exit ${it.exit_code})` : ""}` });
            break;
          case "file_change": {
            const list = (it.changes || []).map((c) => `${c.kind || "update"} ${c.path || ""}`).join("\n");
            toolStart(key, "file_change", list);
            if (done) hooks.tool({ key, name: "file_change", done: true, isError: it.status === "failed", output: list || it.status || "" });
            break;
          }
          case "mcp_tool_call": {
            const name = `${it.server || "mcp"}.${it.tool || "tool"}`;
            toolStart(key, name, it.arguments ?? {});
            if (done) hooks.tool({ key, name, done: true, isError: it.status === "failed" || !!it.error, output: it.error?.message ?? it.result ?? "" });
            break;
          }
          case "web_search":
            toolStart(key, "web_search", String(it.query ?? ""));
            if (done) hooks.tool({ key, name: "web_search", done: true, output: String(it.query ?? "") });
            break;
          case "todo_list": { const items = it.items || []; hooks.status(`Codex plan: ${items.filter((x) => x.completed).length} of ${items.length} done`); break; }
          case "error": if (it.message) { lastError = String(it.message).slice(0, 300); hooks.status(`Codex CLI: ${lastError}`); } break;
          default: break;
        }
      };
      lines(child.stdout, (o) => {
        if (finished || !o || typeof o !== "object") return;
        if (o.type === "thread.started" && typeof o.thread_id === "string") threadId = o.thread_id;
        else if (o.type === "turn.started") hooks.status("Codex CLI is working…");
        else if (o.type === "item.started" || o.type === "item.updated" || o.type === "item.completed") onItem(o.type, o.item);
        else if (o.type === "turn.completed") { turnDone = true; finish(null); }
        else if (o.type === "turn.failed") failMsg = String(o.error?.message || "the turn failed").slice(0, 300);
        else if (o.type === "error") { lastError = String(o.message || "").slice(0, 300); if (lastError) hooks.status(`Codex CLI: ${lastError}`); }
      });
      hooks.status("Codex CLI is starting…");
      try { child.stdin.write((mode === "build" ? "" : READ_ONLY) + task); child.stdin.end(); } catch {}
    });
  }
}

export { INSTALL as CODEX_INSTALL, KEY_ENV as CODEX_KEY_ENV, codexArgs, codexDriver, launch as launchCodex, resolveCodex, upstreamFor };
