// workshop_harness_pi.mjs — the Pi coding agent bridge (Day 3B, Nov 20, 2026). Part of the Workshop Lead.
// Pi (npm: @mariozechner/pi-coding-agent) runs as a child process in RPC mode: `pi --mode rpc --no-session`, one JSON
// record per line on stdin and stdout (split on "\n" only). One task:
//   -> {"type":"prompt","message":…}     <- message_update (text_delta / thinking_delta), tool_execution_start / _end,
//                                           agent_end, agent_settled
// Stop sends {"type":"abort"}, then ends the process (and its children) if it has not left within 2 s.
// The command comes from the settings (default "pi"); it is started without a shell, except Windows' .cmd shims, which
// can only run through cmd.exe, so their path must be plain (letters, digits, spaces and \ / : . _ - ( ) only).
// Pi uses its own tools and permissions; Vitreum's fence and archive do not apply to it.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { installedHarnessBin } from "./workshop_harness_install.mjs";

const INSTALL = "Pi was not found. Click Install in Settings → Coding harness (it puts Pi in Vitreum's own folder with Node's npm), or install it yourself (npm install -g @mariozechner/pi-coding-agent); set it up once by running \"pi\" in a terminal, then test again.";
const PLAIN = /^[A-Za-z0-9 _\\/:.()+-]{1,260}$/;
const READ_ONLY = "[Vitreum: this is an Inspect (read-only) turn. Read and search only; do not create, edit or delete files, and do not run commands that change anything. Plan exact changes instead.]\n\n";

// the program to run: for "pi" (or nothing), the copy Settings installed (<app>\bin\harnesses\pi) first; else a plain
// name looked up on PATH (pi, pi.cmd, pi.exe), or a full path. local: that installed program ("" = none)
function resolvePi(cmd, { env = process.env, isWin = process.platform === "win32", local } = {}) {
  const c = String(cmd || "").trim() || "pi";
  if (!PLAIN.test(c)) throw new Error("the Pi command must be a plain program name or path (no quotes, &, |, ;, %, <, >)");
  if (c.toLowerCase() === "pi") { const own = local === undefined ? installedHarnessBin("pi") : local; if (own) return own; }
  if (/[\\/]/.test(c)) return existsSync(c) ? c : "";
  const names = isWin ? [`${c}.exe`, `${c}.cmd`, c] : [c];
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 80)) for (const n of names) { if (!d) continue; const f = path.join(d, n); try { if (statSync(f).isFile()) return f; } catch {} }
  return "";
}
function launch(file, args, opts, spawnImpl = spawn) {
  if (/\.[cm]?js$/i.test(file)) return spawnImpl(process.execPath, [file, ...args], { ...opts, shell: false });   // the installed copy: run by this Node
  const shim = /\.(cmd|bat)$/i.test(file);
  if (shim && !PLAIN.test(file)) throw new Error("the Pi command's path has characters Windows can't pass safely");
  return shim ? spawnImpl(`"${file}"`, args, { ...opts, shell: true }) : spawnImpl(file, args, opts);
}
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  else try { child.kill("SIGKILL"); } catch {}
}
// JSON lines from a stream, split on LF only (U+2028 inside a string stays inside it)
function lines(stream, onRecord) {
  let buf = "";
  stream.setEncoding("utf8");
  stream.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); if (l.trim()) { try { onRecord(JSON.parse(l)); } catch {} } } });
}
const resultText = (r) => (typeof r === "string" ? r : Array.isArray(r?.content) ? r.content.map((c) => c.text || "").join("") : JSON.stringify(r ?? ""));
function upstreamFor(b) {
  if (!b || !b.baseUrl) return "";
  const u = new URL(b.baseUrl);
  if (b.type === "ollama") return `${u.origin}/v1`;
  return u.pathname.replace(/\/+$/, "") ? b.baseUrl.replace(/\/+$/, "") : `${u.origin}/v1`;
}
const modelFor = (b) => (b?.model || (b?.type === "llamacpp" ? "coder" : ""));
async function defaultReadKey(b) { if (!b?.apiKeyFile) return ""; const { readKey } = await import("./workshop_backends.mjs"); return readKey(b); }

function piDriver(cmd, { cwd, backend = null, readKeyImpl = defaultReadKey, env = process.env, spawnImpl = spawn, isWin = process.platform === "win32", exitWaitMs = 2000 } = {}) {
  return {
    probe() {
      let file; try { file = resolvePi(cmd, { env, isWin }); } catch (e) { return Promise.resolve({ ok: false, hint: e.message }); }
      if (!file) return Promise.resolve({ ok: false, hint: INSTALL });
      return new Promise((res) => {
        let out = "", done = false;
        const c = launch(file, ["--version"], { windowsHide: true, env }, spawnImpl);
        const end = (r) => { if (!done) { done = true; clearTimeout(tm); res(r); } };
        const tm = setTimeout(() => { killTree(c); end({ ok: false, hint: "Pi did not answer within 10 s." }); }, 10000);
        c.stdout?.on("data", (d) => (out += d)); c.on("error", () => end({ ok: false, hint: INSTALL }));
        c.on("close", (code) => end(code === 0 ? { ok: true, version: out.trim().slice(0, 60), note: `Pi ${out.trim().slice(0, 40)} found: ${file}` } : { ok: false, hint: INSTALL }));
      });
    },
    async run({ task, mode, signal, hooks }) {
      const file = resolvePi(cmd, { env, isWin });
      if (!file) throw new Error(INSTALL);
      const args = ["--mode", "rpc", "--no-session"];
      const runEnv = { ...env, PI_TELEMETRY: "0" };
      let agentDir = "";
      const cleanup = () => { if (agentDir) { try { rmSync(agentDir, { recursive: true, force: true }); } catch {} agentDir = ""; } };
      if (backend?.baseUrl) {
        const model = modelFor(backend);
        if (!model) throw new Error("Pi needs a model name on your brain in Settings before it can run.");
        const baseUrl = upstreamFor(backend);
        const apiKey = (await readKeyImpl(backend)) || "vitreum-local";
        agentDir = mkdtempSync(path.join(os.tmpdir(), "vitreum-pi-"));
        writeFileSync(path.join(agentDir, "models.json"), JSON.stringify({
          providers: {
            vitreum: {
              baseUrl,
              api: "openai-completions",
              apiKey,
              compat: { supportsDeveloperRole: false, supportsReasoningEffort: false },
              models: [{ id: model, name: "Vitreum Local", contextWindow: Number(backend.contextSize) || 131072, maxTokens: 16384 }],
            },
          },
        }, null, 2));
        runEnv.PI_CODING_AGENT_DIR = agentDir;
        args.push("--provider", "vitreum", "--model", model);
        if (mode !== "build") args.push("--tools", "read,grep,find,ls");
      }
      return new Promise((resolve, reject) => {
        let child;
        try { child = launch(file, args, { cwd, env: runEnv, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }, spawnImpl); }
        catch (e) { cleanup(); return reject(e); }
        let finished = false, err = "", turnErr = "", killT = null;
        const finish = (e) => {
          if (finished) return; finished = true;
          signal.removeEventListener("abort", stop); clearTimeout(killT);
          try { child.stdin.end(); } catch {}
          setTimeout(() => { killTree(child); cleanup(); }, 200);               // one task, one process: it goes when the task does
          e ? reject(e) : resolve({});
        };
        const send = (o) => { try { child.stdin.write(JSON.stringify(o) + "\n"); } catch {} };
        const stop = () => { send({ type: "abort" }); killT = setTimeout(() => { killTree(child); finish(Object.assign(new Error("Stopped."), { name: "AbortError" })); }, exitWaitMs); };
        signal.addEventListener("abort", stop, { once: true });
        child.on("error", (e) => finish(new Error(e.code === "ENOENT" ? INSTALL : `Pi could not start: ${e.message}`)));
        child.stderr?.on("data", (d) => { err = (err + d).slice(-2000); });
        child.on("close", (code) => finish(signal.aborted ? Object.assign(new Error("Stopped."), { name: "AbortError" }) : new Error(`Pi stopped before finishing (exit ${code})${err.trim() ? ": " + err.trim().split("\n").pop().slice(0, 200) : ""}`)));
        lines(child.stdout, (o) => {
          if (o.type === "response" && o.command === "prompt" && o.success === false) finish(new Error(`Pi refused the task: ${o.error || "unknown"}`));
          else if (o.type === "message_update") {
            const ev = o.assistantMessageEvent || {};
            if (ev.type === "text_delta" && ev.delta) { turnErr = ""; hooks.text(ev.delta); }
            else if (ev.type === "thinking_delta" && ev.delta) hooks.think(ev.delta);
          } else if (o.type === "turn_end" && o.message?.stopReason === "error") turnErr = o.message.errorMessage || "Pi turn failed";
          else if (o.type === "tool_execution_start") hooks.tool({ key: o.toolCallId, name: o.toolName, input: o.args });
          else if (o.type === "tool_execution_end") hooks.tool({ key: o.toolCallId, name: o.toolName, output: resultText(o.result), done: true, isError: !!o.isError });
          else if (o.type === "auto_retry_start") hooks.status(`Pi is retrying (${o.attempt} of ${o.maxAttempts})…`);
          else if ((o.type === "agent_end" && o.willRetry !== true) || o.type === "agent_settled") finish(signal.aborted ? Object.assign(new Error("Stopped."), { name: "AbortError" }) : (turnErr ? new Error(`Pi failed: ${turnErr}`) : null));
        });
        hooks.status("Pi is working…");
        send({ id: "vitreum-1", type: "prompt", message: (mode === "build" ? "" : READ_ONLY) + task });
      });
    },
  };
}

export { INSTALL as PI_INSTALL, piDriver, resolvePi };
