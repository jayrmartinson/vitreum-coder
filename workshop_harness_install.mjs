// workshop_harness_install.mjs — one-click install of an external coding harness (Dec 6, 2026). Part of the Workshop Lead.
// Settings → Coding harness → Install puts Codex CLI or Pi into <app>\bin\harnesses\<type>\ with Node's own npm:
//   node <npm-cli.js> install --prefix <that folder> --no-audit --no-fund <package>
// - only the packages in INSTALLABLE, by exact name: the page sends a harness type, never a package name or a flag
// - npm runs through this Node (process.execPath + npm-cli.js), without a shell: nothing goes through cmd.exe. The npm
//   that ships beside Node is used first; else the npm-cli.js of an npm found on PATH; only off Windows a plain "npm"
// - one install at a time (a second one while one runs: 409); 5 minutes at most
// - nothing outside <app>\bin\harnesses\ is written; a global npm install is never made
// installedHarnessBin() finds the installed program (a .js file run with this Node), so workshop_harness_codex.mjs and
// workshop_harness_pi.mjs use it before looking on PATH.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));      // the app's own folder (where the Lead runs from)
const INSTALLABLE = Object.freeze({
  codex: Object.freeze({ pkg: "@openai/codex", relBin: Object.freeze(["node_modules", "@openai", "codex", "bin", "codex.js"]), binName: "codex", label: "Codex CLI" }),
  pi: Object.freeze({ pkg: "@mariozechner/pi-coding-agent", relBin: null, binName: "pi", label: "Pi" }),
});
const INSTALL_TIMEOUT_MS = 300000;

class HarnessInstallError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const specOf = (type) => (typeof type === "string" && Object.prototype.hasOwnProperty.call(INSTALLABLE, type) ? INSTALLABLE[type] : null);
const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
const harnessDir = (type, baseDir = APP_DIR) => path.join(baseDir, "bin", "harnesses", type);

// the installed harness's program (a .js file inside its own package), or ""
function installedHarnessBin(type, baseDir = APP_DIR) {
  const spec = specOf(type); if (!spec) return "";
  const dir = harnessDir(type, baseDir);
  if (spec.relBin) { const f = path.join(dir, ...spec.relBin); if (isFile(f)) return f; }
  const pkgDir = path.join(dir, "node_modules", ...spec.pkg.split("/"));
  try {
    const pj = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
    const rel = typeof pj.bin === "string" ? pj.bin : pj.bin && typeof pj.bin === "object" ? pj.bin[spec.binName] || Object.values(pj.bin)[0] : "";
    if (typeof rel !== "string" || !rel) return "";
    const f = path.resolve(pkgDir, rel);
    return f.toLowerCase().startsWith((pkgDir + path.sep).toLowerCase()) && /\.[cm]?js$/i.test(f) && isFile(f) ? f : "";
  } catch { return ""; }
}
// how to run npm without a shell: { file, pre } so that execFile(file, [...pre, "install", …]) runs it
function npmCommand({ execPath = process.execPath, env = process.env, isWin = process.platform === "win32", exists = existsSync } = {}) {
  const beside = path.join(path.dirname(execPath), "node_modules", "npm", "bin", "npm-cli.js");
  if (exists(beside)) return { file: execPath, pre: [beside], from: "node" };
  for (const d of String(env.PATH || env.Path || "").split(isWin ? ";" : ":").slice(0, 80)) {
    if (!d) continue;
    const cli = path.join(d, "node_modules", "npm", "bin", "npm-cli.js");
    if (exists(cli)) return { file: execPath, pre: [cli], from: "path" };
  }
  return isWin ? null : { file: "npm", pre: [], from: "path" };
}

let busy = "";
// type -> { ok, type, pkg, bin, dir } once npm has finished and the program is there; HarnessInstallError otherwise
async function installHarness(type, { baseDir = APP_DIR, execFileImpl = execFile, npm = null, timeoutMs = INSTALL_TIMEOUT_MS } = {}) {
  const spec = specOf(type);
  if (!spec) throw new HarnessInstallError(`"${String(type).slice(0, 40)}" can't be installed here (only ${Object.keys(INSTALLABLE).join(", ")})`, 400);
  if (busy) throw new HarnessInstallError(`${INSTALLABLE[busy].label} is being installed already; wait for it to finish.`, 409);
  const run = npm || npmCommand();
  if (!run) throw new HarnessInstallError("npm was not found beside Node.js or on PATH. Reinstall Node.js (npm comes with it), then try again.", 500);
  busy = type;
  try {
    const dir = harnessDir(type, baseDir);
    mkdirSync(dir, { recursive: true });
    const args = [...run.pre, "install", "--prefix", dir, "--no-audit", "--no-fund", spec.pkg];
    const out = await new Promise((resolve) => execFileImpl(run.file, args, { cwd: dir, windowsHide: true, shell: false, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => resolve({ err, text: `${stdout || ""}\n${stderr || ""}`.trim() })));
    if (out.err) {
      const why = out.err.killed ? "it took longer than 5 minutes" : out.text.split(/\r?\n/).filter((l) => /err/i.test(l)).slice(-3).join(" ").slice(0, 400) || out.err.message;
      throw new HarnessInstallError(`npm could not install ${spec.label} (${spec.pkg}): ${why}`, 502);
    }
    const bin = installedHarnessBin(type, baseDir);
    if (!bin) throw new HarnessInstallError(`npm finished, but ${spec.label}'s program was not found in ${dir}`, 502);
    return { ok: true, type, label: spec.label, pkg: spec.pkg, bin, dir };
  } finally { busy = ""; }
}
const installBusy = () => busy;

export { HarnessInstallError, INSTALLABLE, harnessDir, installBusy, installHarness, installedHarnessBin, npmCommand };
