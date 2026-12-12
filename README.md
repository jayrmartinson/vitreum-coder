# Vitreum

A local AI coding workshop for your own PC — zero npm dependencies, no cloud account, and no telemetry. Just Node.js and the files in this folder.

**New to local AI?** Double-click `Start Vitreum.bat` and the built-in **Setup Wizard** handles the hard part: it inspects your GPU and RAM, recommends a verified model for your hardware, installs the official `llama.cpp` engine if you don't have one, and downloads the exact model files with checksum verification.

![Vitreum — Laboratory theme](docs/screenshots/theme-laboratory.jpg)

![Vitreum — Clean Light theme with Live Preview drawer](docs/screenshots/preview-light.jpg)

<details>
<summary>More screenshots: Setup Wizard & built-in themes (Dark, Light, Terminal)</summary>

### First-run Setup Wizard
![Vitreum Setup Wizard](docs/screenshots/wizard.jpg)

### Built-in Themes
| Dark | Light | Terminal |
|---|---|---|
| ![Dark theme](docs/screenshots/theme-dark.jpg) | ![Light theme](docs/screenshots/theme-light.jpg) | ![Terminal theme](docs/screenshots/theme-terminal.jpg) |

</details>

## Features
- **Guided local setup:** The Setup Wizard detects your GPUs and system memory, recommends a model from a curated multi-tier catalog (led by Qwen4 35B-A3B, plus Qwen3.8, Qwen3 Coder, Gemma 4, and Devstral), downloads exact Hugging Face files with checksum checks, and installs official `llama.cpp` releases for you.
- **Your choice of brain:** Managed `llama.cpp`, Ollama, LM Studio, or any OpenAI-compatible API — with named **Brain Profiles**, an LCD readout, and a knife switch to swap between them.
- **Safety in code, not in the model:**
  - Every file tool runs through a folder fence; private folders are refused by name.
  - There is no delete tool.
  - Every edit is archived first and syntax-checked, rolling back automatically if a check fails.
  - Tests run inside Node's permission sandbox.
- **Rewind:** Automatic per-turn file snapshots with one-click **Undo Last Turn** (non-destructive: current bytes are archived before restoring).
- **Visual diff cards:** Every edit shown with line numbers, +/− counts, and a Raw view.
- **Built-in GPU Optimizer:** Runs a quick local `llama.cpp` benchmark against your hardware, offers to auto-apply the winning settings, and summarizes next levers using the bundled [inference-optimisation skill](https://github.com/sybil-solutions/inference-optimisation-skill) by **0xSero / Sybil Solutions**.
- **Coding harnesses:** Use the built-in Coder, or switch to **Codex CLI**, **Pi**, or **OpenCode** — with one-click in-app install for Codex CLI and Pi, routed directly to your local brain.
- **Projects & small models (1.1):** Open any folder as its own project, with its own fence, rules, threads and optional Python checks; add and tune `.gguf` models from Settings; and Compact Mode keeps small models (24k context or less) on track.
- **Live Preview & GPU Inspector (new in 1.2):** Sandboxed side-by-side preview drawer with live runtime error capture and one-click **Send to Coder**, click-to-inspect per-GPU VRAM/process monitor with safe single-PID stop, and a structured step checklist + subpass harness.
- **Looks, skins & bundles:** Five built-in looks, CSS-only custom skin packs (`skins/`), 13 languages, and shareable JSON setup bundles (which never include keys, paths, or privacy rules).

## Quick start (Windows 10 / 11)
**No Node.js or developer tools required:**
1. Go to the **[Vitreum Download Page](https://jayrmartinson.github.io/vitreum-coder/)** and click **Download Vitreum for Windows** (or grab `Vitreum-Setup-1.2.0.exe` directly from [Releases](https://github.com/jayrmartinson/vitreum-coder/releases/latest)).
2. Run the installer — it puts a **Vitreum** icon on your Desktop and launches automatically. *(If Windows SmartScreen pops up for the unsigned indie installer, click **More info → Run anyway**.)*
3. Follow the **Setup Wizard** to pick a backend and model, then click **Finish**.

*(Prefer not to use an installer? Download `Vitreum-v1.2.0-win-x64.zip` from [Releases](https://github.com/jayrmartinson/vitreum-coder/releases/latest), extract it anywhere, and double-click `Start Vitreum.bat`.)*

**Running from source (`git clone`):** Double-click **`Start Vitreum.bat`** — if Node.js 22+ is not installed on your PC, it automatically downloads the official portable Node.js LTS runtime into `bin\node\` (SHA-256 verified against `nodejs.org`) without changing your system PATH. From a terminal with Node.js 22+, you can also run `npm start` or `npm test` (1241 checks).

Your settings live in `workshop_config.json` (created by the wizard and ignored by git). Coder rules live in `AGENTS.md`, and reusable task starters live in `prompt_cards.json`.

## Privacy & network
Vitreum runs locally, collects **zero telemetry**, and requires no account. Everything — threads, archives, Shelf memory, and config — stays in your local folder. Outbound network requests only happen when you explicitly ask Vitreum to download or check something (Hugging Face model files, official `llama.cpp` GitHub releases, npm when installing Codex CLI or Pi, or official portable Node.js from `nodejs.org` if running from source without Node installed) or when you configure your own cloud API endpoint.

## Credits & license
- **License:** MIT — see `LICENSE`.
- **Inference Optimisation Skill & Qwen4 tuning:** Bundled under the MIT License with credit to **0xSero / Sybil Solutions** ([sybil-solutions/inference-optimisation-skill](https://github.com/sybil-solutions/inference-optimisation-skill)).
- **Fonts:** Geist & Instrument Serif (SIL OFL 1.1). See `THIRD_PARTY_LICENSES.md` for full third-party notices.
