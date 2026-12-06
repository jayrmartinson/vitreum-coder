# Vitreum

A local AI coding workshop for your own PC. Paste a task, and a model running on your machine reads your code, makes
careful archived edits inside a safety fence, runs your tests, and writes a report you can copy back. There's no cloud
account and no telemetry, and it has **zero npm dependencies**: just Node.js and the files in this folder.

![Vitreum — Laboratory theme](docs/screenshots/theme-laboratory.jpg)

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
- **Your choice of brain:** llama.cpp (started and managed here), Ollama, LM Studio, or any OpenAI-compatible API.
- **Setup wizard:** reads your GPUs and memory and recommends a model from a multi-tier catalog. Qwen4 35B-A3B (IQ4_XS on
  one 24 GB card, Q6_K_XL across two) is the top pick; Qwen3.8, Qwen3 Coder, Gemma 4 and Devstral are there too.
  It downloads only exact catalog files from Hugging Face, checks their checksums, and can install llama.cpp's official
  release.
- **Brain Profiles:** named brain setups, with an LCD readout and a knife switch to swap between them.
- **Time Machine:** a snapshot of every turn, and **Undo Last Turn**.
- **Visual diff cards:** each edit shown with line numbers and +/− counts, with a Raw view on every card.
- **Looks and skin packs:** five built-in looks. Drop a CSS-only skin pack folder into `skins\` to add more (see
  `skins\README.md`).
- **Shareable setup bundles:** export your look, sampling, profiles and preset tuning as one JSON file. Bundles never
  contain keys, paths or privacy rules.
- **One-click Optimize:** benchmark and tune llama.cpp for your exact hardware with the bundled `inference-optimisation`
  skill.
- **Harnesses:** the built-in Coder, or Codex CLI, OpenCode, or Pi — with one-click in-app install for Codex CLI and Pi, routed to your local brain through a private loopback shim.
- **13 languages.**
- **Safety in code, not in the model:**
  - Every file tool goes through a fence of allowed folders, and private folders are refused by name.
  - There is no delete tool.
  - Every edit is archived first and syntax-checked, and a failed check rolls the edit back.
  - Tests run in Node's permission sandbox.

## Requirements
- Windows 10 or 11
- Node.js 22 or newer (https://nodejs.org)
- For local models: an NVIDIA GPU is recommended (the wizard also works with Ollama, LM Studio or an API)

## Quick start
1. Download or clone this folder.
2. Double-click **`Start Vitreum.bat`**.
3. On the first run, the page opens on the setup wizard: pick a backend and a model, then press Finish.

From a terminal you can also run `npm start` (or `node workshop_lead.mjs --open`). To run the self-test: `npm test`.

Your settings live in `workshop_config.json`, which is created by the wizard and kept out of git by `.gitignore`.
The Coder's rules are in `AGENTS.md`. Reusable task starters are in `prompt_cards.json`.

## License
MIT. See `LICENSE`. Fonts (SIL OFL 1.1) and the bundled skill (MIT) keep their own licenses; see
`THIRD_PARTY_LICENSES.md`.
