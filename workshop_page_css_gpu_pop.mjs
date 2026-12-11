// workshop_page_css_gpu_pop.mjs — the styles of the GPU & VRAM Process Inspector Popover (v1.2, Dec 11, 2026). Every
// colour comes from the theme's own CSS variables with the workshop defaults as fallbacks, so all five looks (lab,
// clean-dark, clean-light, terminal, custom) stay readable; nothing here hardcodes a dark background.
const CSS_GPU_POP = String.raw`
/* ---- GPU & VRAM Process Inspector Popover (v1.2) ---- */
#rack,#readout,#pro{cursor:pointer}
#rack:hover,#readout:hover,#pro:hover{outline:1px solid var(--c-accent,var(--amber));outline-offset:2px;border-radius:6px}
#gpuPop{position:fixed;top:64px;right:16px;z-index:220;width:min(420px,calc(100vw - 32px));max-height:min(70vh,560px);overflow:auto;display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--c-line,var(--line2));border-radius:10px;background:var(--c-surface2,var(--walnut));color:var(--c-text,var(--ink));box-shadow:0 8px 28px rgba(0,0,0,.35)}
#gpuPop[hidden]{display:none}
.gpuHead{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--c-line,var(--line2));padding-bottom:6px}
.gpuTitle{flex:1 1 auto;font:600 13px var(--sans,sans-serif);color:var(--c-text,var(--ink))}
.gpuBtn{font:11px var(--sans,sans-serif);padding:3px 9px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:transparent;color:var(--c-text,var(--ink));cursor:pointer}
.gpuBtn:hover{border-color:var(--c-accent,var(--amber));color:var(--c-accent,var(--amber))}
.gpuCard{border:1px solid var(--c-line,var(--line2));border-radius:8px;padding:7px 9px;background:var(--c-bg,var(--obs))}
.gpuCardName{font:600 12px var(--sans,sans-serif);color:var(--c-text,var(--ink));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gpuCardMeta{font:11px var(--mono,monospace);color:var(--c-muted,var(--muted));margin-top:2px}
.gpuBar{height:6px;margin-top:5px;border-radius:3px;background:var(--c-line,var(--line2));overflow:hidden}
.gpuBarFill{height:100%;border-radius:3px;background:var(--c-accent,var(--amber))}
.gpuProc{display:flex;align-items:center;gap:6px;padding:5px 7px;border:1px solid var(--c-line,var(--line2));border-radius:7px;background:var(--c-bg,var(--obs))}
.gpuPid{font:11px var(--mono,monospace);color:var(--c-muted,var(--muted));flex:0 0 auto}
.gpuProcName{flex:1 1 auto;min-width:0;font:12px var(--sans,sans-serif);color:var(--c-text,var(--ink));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gpuProcMeta{font:11px var(--mono,monospace);color:var(--c-muted,var(--muted));flex:0 0 auto}
.gpuRole{flex:0 0 auto;font:10px var(--sans,sans-serif);padding:1px 6px;border-radius:8px;border:1px solid var(--c-accent,var(--amber));color:var(--c-accent,var(--amber))}
.gpuRole.guarded{border-color:var(--c-muted,var(--muted));color:var(--c-muted,var(--muted))}
.gpuStop{flex:0 0 auto;font:11px var(--sans,sans-serif);padding:2px 8px;border:1px solid var(--c-danger,var(--ember2));border-radius:6px;background:transparent;color:var(--c-danger,var(--ember2));cursor:pointer}
.gpuStop:hover{background:var(--c-danger,var(--ember2));color:var(--c-bg,var(--obs))}
.gpuNote{font:12px/1.5 var(--sans,sans-serif);color:var(--c-muted,var(--muted));padding:4px 2px}
.gpuErr{font:12px/1.45 var(--sans,sans-serif);color:var(--c-danger,var(--ember2));padding:4px 2px}
.gpuOk{font:12px/1.45 var(--sans,sans-serif);color:var(--c-ok,var(--verdi2));padding:4px 2px}
`;
export { CSS_GPU_POP };