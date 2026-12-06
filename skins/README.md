# Skin packs

A skin pack restyles the Workshop page: colours, borders, glows, background pictures. Packs are plain CSS and JSON.
Nothing in a pack can run code or load anything from the internet.

## Installing a pack

1. Put the pack's folder in this `skins` folder, next to this README. Example: `skins\amber-crt\`.
2. Open **Settings → General → Skin pack** and press **↻** to refresh the list.
3. Pick the pack and press **Save**. Choosing **None (built-in look)** turns skins off again.

If a pack does not show up in the list, it failed one of the checks below. Broken packs are skipped quietly and the
page keeps its built-in look. The same happens if the settings name a pack whose folder was deleted.

## What a pack contains

```
skins\
  my-skin\            <- the folder name is the pack's id
    skin.json         <- required
    skin.css          <- optional
    paper.webp        <- optional pictures (.webp .png .jpg .jpeg)
```

**Folder name (id):** starts with a lowercase letter or digit, then up to 47 more lowercase letters, digits, `_` or `-`.
No dots, spaces or capital letters. The folder must be a real folder, not a shortcut, link or junction.

**skin.json** (at most 8 KB):

```json
{
  "name": "My Skin",
  "author": "Your name or handle",
  "description": "One or two lines about the look.",
  "baseTheme": "clean-dark",
  "vars": { "--c-bg": "#101418", "--c-accent": "#7fd1ff" },
  "swatches": ["#101418", "#2a3440", "#7fd1ff"]
}
```

| Field | Rules |
|---|---|
| `name` | Required. Text, 1 to 40 characters. |
| `author` | Optional. Text, up to 40 characters. |
| `description` | Optional. Text, up to 160 characters. |
| `baseTheme` | Optional. One of `lab`, `clean-dark`, `clean-light`, `terminal`, `custom`. Default: `clean-dark`. Picking the pack in Settings switches the page to this look. |
| `vars` | Optional. CSS custom properties such as `"--c-bg": "#101418"`. Names: `--` and then up to 40 lowercase letters, digits or `-`. Values: up to 120 characters, with no `url(`, `@import`, `expression(`, `javascript:`, `{`, `}`, `;`, `<`, `>`, `\`, comments or control characters. |
| `swatches` | Optional. Up to 4 `#rrggbb` colours, shown next to the pack's name in Settings. |

Other fields are ignored. The colour variables the clean looks use are `--c-bg`, `--c-surface`, `--c-surface2`,
`--c-code`, `--c-text`, `--c-muted`, `--c-line`, `--c-accent`, `--c-on-accent`, `--c-ok`, `--c-warn`, `--c-danger`,
`--c-led`, `--c-led-off`, `--c-track` and `--c-shade`.

Your `vars` are applied as `html[data-skin="<id>"][data-theme] { … }`. That selector outranks the built-in look's own
colours. Use the same prefix for your rules in `skin.css`, for example `html[data-skin="my-skin"][data-theme] .brand { … }`.

**skin.css** (optional, at most 32 KB, UTF-8). Any of the following makes the whole pack fail:

- `@import`, `javascript:`, `expression(`, `behavior:`, `-moz-binding`, `image-set(`, `</style`
- backslash escapes (write characters directly instead of `\201C`) or control characters
- a comment that is never closed
- an `@keyframes` block that moves anything other than `opacity` and `transform`
- a `url(…)` that is not a plain picture name in the pack's own folder. Allowed: `url("./paper.webp")`, `url(tile.png)`.
  Not allowed: `http:`, `https:`, `data:`, `//`, `..`, subfolders, `.svg`, `.js`.

Picture names may use letters, digits, `_` and `-`, followed by `.webp`, `.png`, `.jpg` or `.jpeg`. Each picture can be
up to 4 MB. They are served read-only at `/skins/<id>/<file>`.

Animations are switched off in the clean looks and for anyone who asks their system for reduced motion, so a pack should
look right without them.

## Before you install someone else's pack

A pack cannot run code or reach the internet. It can still restyle anything on the page, including hiding buttons or
making text hard to read. Install packs from people you trust. If a pack makes the page hard to use, delete its folder
and reload the page. The page then falls back to its built-in look.
