# Third-party licenses

Vitreum itself is released under the MIT License (see `LICENSE`). It has no npm dependencies: it uses only Node.js's
own built-in modules. The parts below come from other projects and keep their own licenses.

## Fonts: SIL Open Font License 1.1

| File in `fonts\` | Family | Copyright |
|---|---|---|
| `Geist-VariableFont_wght.ttf` | Geist | Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font) |
| `GeistMono-VariableFont_wght.ttf` | Geist Mono | Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font) |
| `InstrumentSerif-Regular.ttf` | Instrument Serif | Copyright 2022 The Instrument Serif Project Authors (https://github.com/Instrument/instrument-serif) |
| `InstrumentSerif-Italic.ttf` | Instrument Serif | Copyright 2022 The Instrument Serif Project Authors (https://github.com/Instrument/instrument-serif) |

These fonts are licensed under the SIL Open Font License, Version 1.1. The full license text is in `fonts\OFL.txt`
and in each font file's own metadata. Neither family declares a Reserved Font Name. The fonts are bundled unmodified.
Under the OFL they may be bundled with software, but not sold by themselves.

## Skill: inference-optimisation (MIT)

`skills\inference-optimisation\` is the inference-optimisation skill by **0xSero / Sybil Solutions**:
https://github.com/sybil-solutions/inference-optimisation-skill

It is distributed under the MIT License: Copyright (c) 2026 Sybil Solutions contributors. The full text is in
`skills\inference-optimisation\LICENSE`. Credits and the upstream link are in `skills\inference-optimisation\CREDITS.md`.
Please share benchmark results and hardware wins in the upstream repository.

## UI artwork

The pictures in `assets\` (the Lab look's bench, books, bulbs, levers, tubes and panels) are original project artwork.
They are shipped under this repository's MIT License.

## Models and engines (not included)

Vitreum ships no model weights and no llama.cpp binaries. The setup wizard can download a model from Hugging Face or
install llama.cpp's official release, but only when you ask it to. Those files come from their own projects and keep
their own licenses (for example the Qwen, Gemma or Mistral model licenses, and llama.cpp's MIT license). Check each one
before you redistribute it.
