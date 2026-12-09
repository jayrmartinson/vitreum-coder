// workshop_wizard_browse.mjs — the setup wizard's Browse… buttons (Pass 4B, Nov 20, 2026): the operating system's own
// folder / file picker, so nobody has to type a path. Part of the Workshop Lead; used by POST /api/wizard/browse.
//   - kind is one of "folder" | "gguf" | "lora" | "file", nothing else (lora: Pass 4B.1, its own title)
//   - Windows: a hidden powershell.exe -NoProfile -STA showing the Windows FolderBrowserDialog / OpenFileDialog. The
//     script is fixed text per kind, sent as -EncodedCommand; the starting folder reaches it only through the
//     VITREUM_BROWSE_DIR environment variable, so nothing the page sends is ever part of a command line or a script
//   - macOS: osascript with a fixed "choose folder" / "choose file" script; the starting folder again only through the
//     environment (system attribute "VITREUM_BROWSE_DIR")
//   - Linux: zenity when it is installed (the starting folder as one --filename= argument, no shell); otherwise
//     { supported: false } and the page hides its Browse buttons (canBrowse)
//   - shell: false always; one picker at a time; a picked "gguf" or "lora" must end in .gguf
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";

const KINDS = Object.freeze(["folder", "gguf", "lora", "file"]);
class BrowseError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const no = (msg, status = 400) => { throw new BrowseError(msg, status); };

// fixed PowerShell scripts, one per kind (no user text in them, ever). Pass 4B.1: on Windows 11 a dialog owned by a form
// that was never shown opened behind the browser with no taskbar button, so the owner is now a real, invisible
// (Opacity 0), TopMost window with a taskbar button, shown, activated and brought to the front before the dialog opens;
// a dialog owned by a TopMost window stays above the browser even when Windows won't hand it the focus
const PS_HEAD = "$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false;Add-Type -AssemblyName System.Windows.Forms;"
  + "Add-Type -Namespace Vitreum -Name Win -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h); "
  + "[DllImport(\"user32.dll\")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v); [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();';"
  // Pass 4B.2: sharp on high-DPI screens (Per-Monitor v2, else system-aware on older Windows), and the modern look, both
  // before any window exists
  + "try{if(-not [Vitreum.Win]::SetProcessDpiAwarenessContext([IntPtr](-4))){[void][Vitreum.Win]::SetProcessDPIAware()}}catch{try{[void][Vitreum.Win]::SetProcessDPIAware()}catch{}};"
  + "[System.Windows.Forms.Application]::EnableVisualStyles();"
  + "$d=$env:VITREUM_BROWSE_DIR;"
  + "$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$true;StartPosition='CenterScreen';Opacity=0;FormBorderStyle='None';Width=1;Height=1;Text='Vitreum'};"
  + "$o.Show();$o.Activate();$o.BringToFront();[void][Vitreum.Win]::SetForegroundWindow($o.Handle);";
const PS_TAIL = "finally{$o.Close();$o.Dispose()}";
const psFile = (title, filter, ext) => PS_HEAD + "try{$b=New-Object System.Windows.Forms.OpenFileDialog;$b.Title='" + title + "';$b.Filter='" + filter + "';$b.CheckFileExists=$true;"
  + "if($d -and (Test-Path -LiteralPath $d -PathType Container)){$b.InitialDirectory=$d};if($b.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($b.FileName)}}" + PS_TAIL;
const PS = Object.freeze({
  folder: PS_HEAD + "try{$b=New-Object System.Windows.Forms.FolderBrowserDialog;$b.Description='Choose a folder';$b.ShowNewFolderButton=$true;"
    + "if($d -and (Test-Path -LiteralPath $d -PathType Container)){$b.SelectedPath=$d};if($b.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($b.SelectedPath)}}" + PS_TAIL,
  gguf: psFile("Choose a .gguf model", "GGUF models (*.gguf)|*.gguf"),
  lora: psFile("Choose a LoRA adapter (.gguf)", "LoRA adapters (*.gguf)|*.gguf|All files (*.*)|*.*"),
  file: psFile("Choose a file", "All files (*.*)|*.*"),
});
// Multi-Project Workspaces (Dec 7, 2026): New Project → Browse… next to "Python executable". Not one of the wizard's KINDS
// (POST /api/wizard/browse still takes only those four); only browsePython() below shows it, for POST /api/projects/pick-python
const PS_PYTHON = psFile("Choose the Python program (python.exe)", "Python (python*.exe, py.exe)|python*.exe;py.exe|Programs (*.exe)|*.exe");
const PY_PICKED = /(^|[\\/])(python3?(\.\d+)?|py)(\.exe)?$/i;
const encoded = (script) => Buffer.from(script, "utf16le").toString("base64");
// fixed AppleScript, one per kind; the starting folder is read from the environment inside the script
const AS_DIR = "set d to \"\"\ntry\nset d to system attribute \"VITREUM_BROWSE_DIR\"\nend try\n";
const AS = Object.freeze({
  folder: AS_DIR + "if d is \"\" then\nreturn POSIX path of (choose folder with prompt \"Choose a folder\")\nelse\nreturn POSIX path of (choose folder with prompt \"Choose a folder\" default location (POSIX file d))\nend if",
  gguf: AS_DIR + "if d is \"\" then\nreturn POSIX path of (choose file with prompt \"Choose a .gguf model\")\nelse\nreturn POSIX path of (choose file with prompt \"Choose a .gguf model\" default location (POSIX file d))\nend if",
  lora: AS_DIR + "if d is \"\" then\nreturn POSIX path of (choose file with prompt \"Choose a LoRA adapter (.gguf)\")\nelse\nreturn POSIX path of (choose file with prompt \"Choose a LoRA adapter (.gguf)\" default location (POSIX file d))\nend if",
  file: AS_DIR + "if d is \"\" then\nreturn POSIX path of (choose file with prompt \"Choose a file\")\nelse\nreturn POSIX path of (choose file with prompt \"Choose a file\" default location (POSIX file d))\nend if",
});
const AS_PYTHON = AS_DIR + "if d is \"\" then\nreturn POSIX path of (choose file with prompt \"Choose the Python program\")\nelse\nreturn POSIX path of (choose file with prompt \"Choose the Python program\" default location (POSIX file d))\nend if";

function whichIn(name, env = process.env) {
  for (const d of String(env.PATH || "").split(":").slice(0, 60)) { if (!d || !path.isAbsolute(d)) continue; const f = path.join(d, name); try { if (statSync(f).isFile()) return f; } catch {} }
  return "";
}
// the program and the words for this kind on this PC, or null when there is no picker here
function pickerFor(kind, { platform = process.platform, env = process.env, findZenity = () => whichIn("zenity", env), initialDir = "" } = {}) {
  const py = kind === "python";                                                   // browsePython only (not a wizard kind)
  if (!KINDS.includes(kind) && !py) no("kind must be folder, gguf, lora or file");
  const childEnv = { ...env, VITREUM_BROWSE_DIR: initialDir };
  if (platform === "win32") {
    const ps = path.win32.join(env.SystemRoot || env.SYSTEMROOT || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    return { prog: ps, args: ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded(py ? PS_PYTHON : PS[kind])], env: childEnv };
  }
  if (platform === "darwin") return { prog: "/usr/bin/osascript", args: ["-e", py ? AS_PYTHON : AS[kind]], env: childEnv };
  const z = findZenity(); if (!z) return null;
  const args = ["--file-selection", "--title=" + (kind === "folder" ? "Choose a folder" : kind === "gguf" ? "Choose a .gguf model" : kind === "lora" ? "Choose a LoRA adapter (.gguf)" : py ? "Choose the Python program" : "Choose a file")];
  if (py) args.push("--file-filter=Python | python python3 python*.exe py.exe", "--file-filter=All files | *");
  if (kind === "folder") args.push("--directory");
  if (kind === "gguf") args.push("--file-filter=GGUF models | *.gguf *.GGUF");
  if (kind === "lora") args.push("--file-filter=LoRA adapters | *.gguf *.GGUF", "--file-filter=All files | *");
  if (initialDir) args.push("--filename=" + initialDir.replace(/[\\/]*$/, "/"));
  return { prog: z, args, env: childEnv };
}
const canBrowse = (o = {}) => !!pickerFor("folder", o);
// a starting folder is only used when it is a plain absolute path; anything else is dropped (the picker opens at its default)
function cleanDir(d, platform = process.platform) {
  if (typeof d !== "string") return "";
  const s = d.trim();
  if (!s || s.length > 400 || /[\u0000-\u001f"]/.test(s)) return "";
  const P = platform === "win32" ? path.win32 : path.posix;
  return P.isAbsolute(s) && !(platform === "win32" && /^\\\\/.test(s)) ? s : "";
}

let busy = false;
// show the picker and wait (up to 10 minutes) for the person: { supported, path, cancelled }
async function browse(kind, initialDir, opts = {}) {
  if (typeof kind !== "string" || !KINDS.includes(kind)) no("kind must be folder, gguf, lora or file");
  return showPicker(kind, initialDir, opts);
}
// New Project → Browse… for the Python program: the same picker, lock and rules; a pick must be python*.exe / py.exe
const browsePython = (initialDir, opts = {}) => showPicker("python", initialDir, opts);
async function showPicker(kind, initialDir, { platform = process.platform, env = process.env, spawnImpl = spawn, findZenity, timeoutMs = 600000 } = {}) {
  const p = pickerFor(kind, { platform, env, findZenity, initialDir: cleanDir(initialDir, platform) });
  if (!p) return { supported: false, path: "", cancelled: false };
  if (busy) no("A picker window is already open.", 409);
  busy = true;
  try {
    const out = await new Promise((resolve, reject) => {
      const child = spawnImpl(p.prog, p.args, { shell: false, windowsHide: true, env: p.env, stdio: ["ignore", "pipe", "pipe"] });
      let so = "", done = false;
      const t = setTimeout(() => { try { child.kill(); } catch {} }, timeoutMs);
      child.stdout?.on("data", (d) => { so += d; if (so.length > 8192) so = so.slice(0, 8192); });
      child.on("error", (e) => { if (!done) { done = true; clearTimeout(t); reject(new BrowseError(`The picker could not open: ${e.message}`, 500)); } });
      child.on("close", (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code, so }); } });
    });
    const picked = String(out.so).replace(/^\uFEFF/, "").replace(/[\r\n]+$/, "").trim();     // (a byte-order mark, if a console adds one)
    if (!picked) return { supported: true, path: "", cancelled: true };
    const clean = platform === "darwin" && kind === "folder" ? picked.replace(/\/+$/, "") || "/" : picked;
    if ((kind === "gguf" || kind === "lora") && !/\.gguf$/i.test(clean)) return { supported: true, path: "", cancelled: false, error: "That is not a .gguf file." };
    if (kind === "python" && !PY_PICKED.test(clean)) return { supported: true, path: "", cancelled: false, error: "That is not the Python program (python.exe, python3.exe or py.exe)." };
    return { supported: true, path: clean, cancelled: false };
  } finally { busy = false; }
}

export { AS, BrowseError, KINDS, PS, PS_HEAD, PS_PYTHON, browse, browsePython, canBrowse, cleanDir, encoded, pickerFor };
