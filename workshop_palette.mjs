// workshop_palette.mjs — the "Custom" look (Pass 5A, Nov 21, 2026). Part of the Workshop Lead.
// The user picks six colours; every other colour the clean themes use is worked out from them, and the text that sits on
// the accent colour (Send, the pressed tab, the primary buttons) is black or white, whichever reads better (WCAG 2
// contrast). One function holds it all so the server and the page run the very same code: the server calls it here, and
// workshop_page.mjs puts its source into the page script (so no backticks and no ${…} anywhere inside it).
// A colour is only ever a strict #RRGGBB: anything else (a word, rgb(), url(), a ";" or a "}") is refused, so nothing
// but six hex digits can reach the <style> the page is sent with.
function paletteKit() {
  const KEYS = ["bg", "surface", "text", "accent", "line", "ok"];
  const HEX = /^#[0-9a-fA-F]{6}$/;
  // "Start from…": each built-in look's own colours, as six swatches
  const PRESETS = {
    lab: { bg: "#15100c", surface: "#1e1610", text: "#f0e7d8", accent: "#e8a644", line: "#6e5535", ok: "#5c9e8c" },
    "clean-dark": { bg: "#111315", surface: "#181b1e", text: "#e3e6e8", accent: "#6ea8fe", line: "#2c3238", ok: "#4cc38a" },
    "clean-light": { bg: "#f3eee3", surface: "#faf7f0", text: "#2a2621", accent: "#2d5b88", line: "#d8cdb8", ok: "#2f7a4a" },
    terminal: { bg: "#050806", surface: "#070b08", text: "#39ff6a", accent: "#ffb000", line: "#11502a", ok: "#39ff6a" },
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  // WCAG 2 relative luminance (0 = black, 1 = white) and the contrast ratio between two colours (1 to 21)
  function lum(h) {
    const c = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // pure black or pure white: one of the two always reaches at least 4.58:1, whatever the accent (near-black would not)
  const onColor = (h) => (contrast(h, "#ffffff") >= contrast(h, "#000000") ? "#ffffff" : "#000000");
  // a palette from the settings file, the page or a pasted JSON string -> six lower-case #rrggbb colours, or an Error
  function check(p) {
    if (typeof p === "string") { try { p = JSON.parse(p); } catch (e) { throw new Error("that is not a palette (it must be JSON)"); } }
    if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("a palette must be one { … } object");
    const extra = Object.keys(p).filter((k) => KEYS.indexOf(k) < 0);
    if (extra.length) throw new Error("a palette has only " + KEYS.join(", ") + " (not " + extra.join(", ").slice(0, 60) + ")");
    const out = {};
    for (const k of KEYS) {
      const v = p[k];
      if (typeof v !== "string" || !HEX.test(v)) throw new Error("palette colour " + k + " must be #RRGGBB, like #1f2327 (got " + JSON.stringify(v === undefined ? null : v).slice(0, 40) + ")");
      out[k] = v.toLowerCase();
    }
    return out;
  }
  const isDark = (p) => lum(p.bg) < 0.18;
  // the six colours -> every --c-* the clean themes use
  function vars(p) {
    const dark = isDark(p);
    return [["--c-bg", p.bg], ["--c-surface", p.surface], ["--c-surface2", mix(p.surface, p.text, 0.07)],
      ["--c-code", dark ? mix(p.bg, "#000000", 0.3) : mix(p.bg, p.text, 0.05)], ["--c-text", p.text], ["--c-muted", mix(p.text, p.line, 0.45)],
      ["--c-line", p.line], ["--c-accent", p.accent], ["--c-on-accent", onColor(p.accent)], ["--c-ok", p.ok],
      ["--c-warn", dark ? "#e0b252" : "#9a6a12"], ["--c-danger", dark ? "#f0716b" : "#b03a2e"], ["--c-led", p.ok],
      ["--c-led-off", mix(p.line, p.bg, 0.3)], ["--c-track", mix(p.surface, p.line, 0.5)], ["--c-shade", dark ? "rgba(0,0,0,.45)" : "rgba(60,45,20,.18)"]];
  }
  function css(p) {
    const c = check(p);
    return ":root[data-theme=custom]{" + vars(c).map((v) => v[0] + ":" + v[1]).join(";") + ";--serif:var(--sans);color-scheme:" + (isDark(c) ? "dark" : "light") + "}";
  }
  // how readable the palette is: text on the panels, text on the page, and the button text on the accent colour
  function report(p) {
    const c = check(p), r = (a, b) => Math.round(contrast(a, b) * 100) / 100;
    return { text: r(c.text, c.surface), page: r(c.text, c.bg), onAccent: r(onColor(c.accent), c.accent), onAccentColor: onColor(c.accent) };
  }
  return Object.freeze({ KEYS, PRESETS, check, contrast, css, isDark, lum, mix, onColor, report, vars });
}
const PAL = paletteKit();
// the same function, as text, for the page's script
const SCRIPT_PALETTE_KIT = "const PAL = (" + paletteKit.toString() + ")();";

export { PAL, SCRIPT_PALETTE_KIT, paletteKit };
