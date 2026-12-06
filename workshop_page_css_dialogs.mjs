// workshop_page_css_dialogs.mjs — the page's styles, part 5 (Day 2): Settings, the setup wizard and the quick look menu.
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file). The windows reuse the
// Library's frame (.lib, .libpanel); every colour is the clean palette's if the look has one, else the Lab's
// (var(--c-…, Lab colour)), so one set of rules serves all four looks.
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_DIALOGS = String.raw`/* ---- Settings and the setup wizard (Day 2) ---- */
.setpanel{width:min(900px,calc(100vw - 40px));height:min(840px,calc(100vh - 48px))}
.setbody{flex:1;min-height:0;overflow:auto;padding:12px 24px 18px;color:var(--c-text,var(--ink));font:14px/1.45 var(--sans)}
.setbody h3{margin:20px 0 6px;padding-bottom:5px;border-bottom:1px solid var(--c-line,var(--line2));font:600 15px var(--sans);color:var(--c-text,var(--ink))}
.setbody h4{margin:16px 0 4px;font:600 13px var(--sans);color:var(--c-muted,var(--muted))}
.frow{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:9px 0}
.frow>label,.flabel{flex:0 0 200px;color:var(--c-muted,var(--muted));font:13px var(--sans)}
.setwin input:not([type=checkbox]),.setwin select,.setwin textarea{flex:1 1 240px;min-width:0;padding:7px 9px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:var(--c-bg,var(--obs));color:var(--c-text,var(--ink));font:13px/1.35 var(--mono)}
.setwin input:focus,.setwin select:focus,.setwin textarea:focus{outline:none;border-color:var(--c-accent,var(--amber))}
.setwin input[type=checkbox]{width:17px;height:17px;accent-color:var(--c-accent,var(--amber))}
.setwin textarea{resize:vertical}
.fnote{flex-basis:100%;margin:0 0 0 212px;color:var(--c-muted,var(--muted));font:12px/1.45 var(--sans)}
p.fnote{margin:6px 0}
.fgrid{display:grid;grid-template-columns:200px minmax(0,1fr) 170px minmax(0,1fr);align-items:center;gap:8px 12px;margin:8px 0}
.fgrid label{color:var(--c-muted,var(--muted));font:13px var(--sans)}
.fgrid input[type=checkbox]{justify-self:start}
.fpick{display:flex;align-items:center;gap:8px;min-width:0}.frow>.fpick{flex:1 1 240px}   /* Nov 30, 2026: an input + its Browse… in one cell of .fgrid */
.sbtn,.setfoot button{flex:none;padding:6px 12px;border:1px solid var(--c-line,var(--brass2));border-radius:6px;background:var(--c-surface2,rgba(255,255,255,.04));color:var(--c-text,var(--ink));font:500 13px var(--sans);cursor:pointer}
.sbtn:hover,.setfoot button:hover{border-color:var(--c-muted,var(--brass3))}
.gpanel{width:min(560px,calc(100vw - 36px));height:auto;max-height:calc(100vh - 64px)}
.gstep{margin-left:auto;margin-right:10px;font:12.5px var(--mono);color:var(--c-muted,var(--muted))}
.gbody{padding:20px 24px 22px;overflow:auto}
.gslide h3{margin:0 0 10px;font:500 18px/1.3 var(--sans);color:var(--c-text,var(--ink))}
.gslide p{margin:0 0 12px;font:14.5px/1.6 var(--sans);color:var(--c-text,var(--ink))}
.gslide p:last-child{margin-bottom:0}
.gexample{padding:10px 12px;border-left:3px solid var(--c-accent,var(--brass3));border-radius:0 6px 6px 0;background:var(--c-surface2,rgba(255,255,255,.04));color:var(--c-muted,var(--muted))!important;font-size:13.5px!important}
.optcard{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:14px 0 6px;padding:12px 14px;border:1px solid var(--c-line,var(--line));border-left:3px solid var(--c-accent,var(--brass3));border-radius:8px;background:var(--c-surface2,rgba(255,255,255,.035))}
.optcopy{flex:1 1 320px;min-width:0}
.optcopy strong{display:block;margin:0 0 4px;font:600 13.5px/1.3 var(--sans);color:var(--c-text,var(--ink))}
.optcopy p{margin:0 0 4px}
.optcopy p:last-child{margin-bottom:0}
.optcred code{font-family:var(--mono);font-size:12px;color:var(--c-accent,var(--brass3));user-select:all}
.sbtn:disabled,.setfoot button:disabled{opacity:.5;cursor:default}
.setwin .primary{background:var(--c-accent,var(--amber));border-color:var(--c-accent,var(--amber));color:var(--c-on-accent,#1d1205);font-weight:600}
.setwin .danger{color:var(--c-danger,var(--ember2))}
.setfoot{gap:10px}
#sMsg,#wMsg{font:13px/1.4 var(--sans);color:var(--c-muted,var(--muted))}
#sMsg.err,#wMsg.err,.probeout.err,#sBundleMsg.err{color:var(--c-danger,var(--ember2))}
#sMsg.ok,#wMsg.ok,.probeout.ok,#sBundleMsg.ok{color:var(--c-ok,var(--verdi2))}
#sBundleMsg{white-space:pre-line}
/* the four looks as cards: three colour stripes, the name, one line */
.themecards,.becards{flex:1 1 400px;display:flex;flex-wrap:wrap;gap:10px}
.lookcard{width:158px;padding:8px;border:1px solid var(--c-line,var(--line2));border-radius:8px;background:none;color:var(--c-text,var(--ink));text-align:left;cursor:pointer}
.lookcard[aria-pressed=true]{border-color:var(--c-accent,var(--amber));box-shadow:0 0 0 2px color-mix(in srgb,var(--c-accent,var(--amber)) 35%,transparent)}
.lookcard .sw{display:flex;height:30px;margin-bottom:7px;border-radius:5px;overflow:hidden;border:1px solid rgba(127,127,127,.25)}
.lookcard .sw i{flex:1}
.lookcard b{display:block;font:600 13px var(--sans)}
.lookcard small{display:block;margin-top:2px;color:var(--c-muted,var(--muted));font:11.5px/1.35 var(--sans)}
.becards .lookcard{width:180px}
.probeout{margin:6px 0 0 212px;color:var(--c-muted,var(--muted));font:12.5px/1.5 var(--mono);white-space:pre-wrap;word-break:break-word}
.probeout:empty{display:none}
#aLoraOut{margin-left:0}   /* the LoRA row has no label in front of its box (Nov 23, 2026) */
.probeout .pick{margin:2px 6px 2px 0;padding:2px 8px;border:1px solid var(--c-line,var(--line2));border-radius:5px;background:none;color:var(--c-text,var(--ink));font:12px var(--mono);cursor:pointer}
.probeout .pick:hover{border-color:var(--c-accent,var(--amber))}
.loras{display:flex;flex-direction:column;gap:4px;margin:4px 0}
.lorarow{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--c-line,var(--line));border-radius:6px}
.lorarow .lp{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12.5px var(--mono)}
.lorarow input[type=number]{flex:0 0 76px}
.loras:empty::before,.chips:empty::before{content:"—";color:var(--c-muted,var(--muted))}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 9px;border:1px solid var(--c-line,var(--line2));border-radius:14px;font:12.5px var(--mono)}
.chip button{border:0;background:none;color:var(--c-muted,var(--muted));font:15px/1 var(--sans);cursor:pointer}
.chip button:hover{color:var(--c-danger,var(--ember2))}
.plist{margin:4px 0 8px;padding-left:20px;color:var(--c-muted,var(--muted));font:12.5px/1.6 var(--mono)}
.hw{padding:10px 12px;border:1px solid var(--c-line,var(--line2));border-radius:8px;font:12.5px/1.6 var(--mono);color:var(--c-text,var(--ink))}
.hw .warnline{color:var(--c-warn,var(--amber2))}
.wsteps{display:flex;gap:6px;margin:0 0 0 12px;padding:0;list-style:none;counter-reset:ws}
.wsteps li{counter-increment:ws;padding:3px 10px;border:1px solid var(--c-line,var(--line2));border-radius:12px;color:var(--c-muted,var(--muted));font:12px var(--sans)}
.wsteps li::before{content:counter(ws) ". "}
.wsteps li[aria-current=step]{color:var(--c-on-accent,#1d1205);background:var(--c-accent,var(--amber));border-color:var(--c-accent,var(--amber))}
.summary{display:grid;grid-template-columns:200px 1fr;gap:6px 12px;margin:6px 0;font:13px/1.45 var(--sans)}
.summary dt{color:var(--c-muted,var(--muted))}
.summary dd{margin:0;font-family:var(--mono);word-break:break-word}
@media (max-width:760px){.frow>label,.flabel{flex-basis:100%}.fnote,.probeout{margin-left:0}.fgrid{grid-template-columns:140px minmax(0,1fr)}.summary{grid-template-columns:120px 1fr}}/* ---- Day 3A: the wizard's step 2: the hardware band, the four backends in a 2×2 grid, the model cards, the download bar ---- */
.be4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;flex:1 1 400px}
.be4 .lookcard{width:auto;min-width:0}
.hwband{padding:10px 12px;border:1px solid var(--c-line,var(--line2));border-radius:8px}
.hwband .chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{padding:3px 9px;border:1px solid var(--c-line,var(--line2));border-radius:999px;color:var(--c-text,var(--ink));font:12px/1.4 var(--mono);font-variant-numeric:tabular-nums}
.chip.hl{border-color:var(--c-accent,var(--amber));color:var(--c-accent,var(--amber));font-weight:600}
.hwband .warnline{margin-top:7px;color:var(--c-warn,var(--amber2));font:12.5px/1.45 var(--sans)}
.srvnote{margin:-3px 0 6px;color:var(--c-muted,var(--muted));font:12.5px/1.45 var(--sans)}
.srvnote:empty{display:none}
.srvnote.ok{color:var(--c-ok,var(--verdi2))}
.srvnote.err{color:var(--c-warn,var(--amber2))}
.srvnote a{color:var(--c-accent,var(--amber));text-decoration:underline}
.starters{display:flex;flex-wrap:wrap;gap:6px}
.tier h4{margin:14px 0 6px}
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.mcard{display:flex;flex-direction:column;gap:5px;min-width:0;padding:10px 12px;border:1px solid var(--c-line,var(--line2));border-radius:9px;background:var(--c-surface2,rgba(255,255,255,.04))}
.mcard.on{border-color:var(--c-accent,var(--amber));box-shadow:0 0 0 2px color-mix(in srgb,var(--c-accent,var(--amber)) 30%,transparent)}
.mcard.fit-more{opacity:.62}
.mtop{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.mtop b{min-width:0;font:600 13.5px/1.3 var(--sans)}
.fit{flex:none;padding:2px 8px;border:1px solid;border-radius:999px;font:600 11px/1.4 var(--sans);white-space:nowrap}
.fit-recommended .fit{background:none;border-color:var(--c-accent,var(--amber));color:var(--c-accent,var(--amber))}
.fit-easy .fit{color:var(--c-ok,var(--verdi2))}
.fit-tight .fit{color:var(--c-warn,var(--amber2))}
.fit-more .fit{color:var(--c-danger,var(--ember2))}
.mcard small{color:var(--c-muted,var(--muted));font:12px/1.4 var(--sans)}
.mmeta,.mid,.lmid{color:var(--c-muted,var(--muted));font:11.5px/1.4 var(--mono);font-variant-numeric:tabular-nums}
.mid{color:var(--c-text,var(--ink));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mact{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:3px}
.mact .sbtn{padding:4px 10px;font-size:12px}
.okmark{color:var(--c-ok,var(--verdi2));font:600 12px var(--sans)}
.dlbar{display:flex;align-items:center;gap:10px;margin:12px 0 4px;padding:8px 10px;border:1px solid var(--c-line,var(--line2));border-radius:8px}
.dlbar[hidden]{display:none}
.dlmeter{flex:0 0 min(220px,30%);height:8px;border-radius:4px;background:var(--c-track,rgba(255,255,255,.1));overflow:hidden}
.dlmeter i{display:block;width:0;height:100%;background:var(--c-accent,var(--amber));transition:width .5s}
.dlbar.done .dlmeter i{background:var(--c-ok,var(--verdi2))}
.dlbar.error .dlmeter i{background:var(--c-danger,var(--ember2))}
.dlbar.error .dltext{color:var(--c-danger,var(--ember2))}
.dltext{flex:1;min-width:0;color:var(--c-text,var(--ink));font:12.5px/1.4 var(--mono);font-variant-numeric:tabular-nums}
#wAuto,#wHave{margin:8px 0;color:var(--c-muted,var(--muted));font:13px/1.45 var(--sans)}
#wAuto:empty,#wHave:empty{display:none}
#wAuto.ok,#wHave.ok{color:var(--c-ok,var(--verdi2))}
#wAuto.err,#wHave.err{color:var(--c-danger,var(--ember2))}
#wHave .pick{margin:2px 6px 2px 0;padding:2px 8px;border:1px solid var(--c-line,var(--line2));border-radius:5px;background:none;color:var(--c-text,var(--ink));font:12px var(--mono);cursor:pointer}
.own{margin:14px 0 4px}
.own summary{cursor:pointer;color:var(--c-muted,var(--muted));font:13px var(--sans)}
/* ---- Day 3B: the walkthrough: the guide box, the model chosen for this PC first, the rest folded away ---- */
.guide{margin:10px 0;padding:10px 12px;border:1px solid var(--c-line,var(--line2));border-radius:8px;color:var(--c-text,var(--ink));font:13px/1.5 var(--sans)}
.guide:empty{display:none}
.guide.ok{border-color:color-mix(in srgb,var(--c-ok,var(--verdi2)) 55%,transparent);color:var(--c-ok,var(--verdi2))}
.guide.todo{border-color:color-mix(in srgb,var(--c-accent,var(--amber)) 60%,transparent)}
.guide b{display:block;margin-bottom:4px;font-weight:600}
.guide p{margin:2px 0 8px;color:var(--c-muted,var(--muted))}
.gsteps{margin:6px 0 8px;padding-left:22px}
.gsteps li{margin:3px 0}
.guide a{color:var(--c-accent,var(--amber));text-decoration:underline}
/* Pass 4A: an install's progress right inside the guide, by its button; while the size isn't known the bar sweeps */
.guide .ginst{margin:10px 0 2px;border-color:color-mix(in srgb,var(--c-accent,var(--amber)) 45%,transparent)}
.guide .ginst .dlmeter{flex-basis:min(260px,38%)}
.guide .ginst.indet .dlmeter i{width:35%!important;animation:gsweep 1.3s ease-in-out infinite alternate}
@keyframes gsweep{from{transform:translateX(-10%)}to{transform:translateX(200%)}}
@media (prefers-reduced-motion:reduce){.guide .ginst.indet .dlmeter i{animation:none;width:100%!important;opacity:.55}}
.guide .sbtn:disabled{opacity:.75;cursor:progress}
.own.conn{margin-top:12px}
.gact{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px}
.sbtn.primary{background:var(--c-accent,var(--amber));border-color:var(--c-accent,var(--amber));color:var(--c-on-accent,#1b130c);font-weight:600}
.gsmall{font-size:12px}
.gmodels .pick{margin:2px 6px 2px 0;padding:2px 8px;border:1px solid var(--c-line,var(--line2));border-radius:5px;background:none;color:var(--c-text,var(--ink));font:12px var(--mono);cursor:pointer}
.recbox{margin:6px 0 10px;padding:10px;border:1px solid var(--c-line,var(--line2));border-radius:10px;background:none}
.rechead{margin:0 0 8px;color:var(--c-accent,var(--amber));font:600 12px/1 var(--sans);letter-spacing:.06em;text-transform:uppercase}
.recbox .mcard{max-width:520px}
.why{margin:8px 2px 0;color:var(--c-text,var(--ink));font:13px/1.5 var(--sans)}
.others{margin:6px 0}
.others>summary{cursor:pointer;color:var(--c-muted,var(--muted));font:600 13px var(--sans)}
.berec{display:block;margin:3px 0 1px;color:var(--c-ok,var(--verdi2));font:600 11.5px/1.3 var(--sans)}
.warnnote{color:var(--c-warn,var(--amber2))}
textarea.rules{display:block;width:100%;min-height:180px;padding:8px 10px;border:1px solid var(--c-line,var(--line2));border-radius:7px;background:var(--c-bg,rgba(0,0,0,.25));color:var(--c-text,var(--ink));font:12.5px/1.5 var(--mono);resize:vertical}
.tape.ext{--tc:#7a5410;max-width:260px;overflow:hidden;text-overflow:ellipsis;cursor:help}
:root:not([data-theme=lab]) .tape.ext{color:var(--c-warn);border-color:color-mix(in srgb,var(--c-warn) 50%,var(--c-line))}
.tape[hidden]{display:none!important}
/* Pass 4B: the four-step wizard. A card picks its model wherever it is clicked; where the model runs; a green success
   banner right above the models; a short line by Next saying what this step still needs; Browse… buttons */
.mcard{position:relative;cursor:pointer}
.mcard:hover{border-color:color-mix(in srgb,var(--c-accent,var(--amber)) 55%,var(--c-line,var(--line2)))}
.mcard:focus-visible{outline:2px solid var(--c-accent,var(--amber));outline-offset:2px}
.mcard.on{border-width:2px;padding:9px 11px}
.msel{margin-left:auto;color:var(--c-accent,var(--amber));font:600 12px var(--sans);white-space:nowrap}
.mplace{color:var(--c-text,var(--ink));font:600 12px/1.4 var(--sans)}
.mplace.place-split::before,.mplace.place-one::before,.mplace.place-single::before,.mplace.place-cpu::before{content:"\25B8\00a0";color:var(--c-accent,var(--amber))}
.mplace.place-none{color:var(--c-muted,var(--muted));font-weight:500}
#wAuto.ok.big{padding:9px 12px;border:1px solid color-mix(in srgb,var(--c-ok,var(--verdi2)) 60%,transparent);border-radius:8px;background:color-mix(in srgb,var(--c-ok,var(--verdi2)) 12%,transparent);font-weight:600}
#wAuto.err{padding:9px 12px;border:1px solid color-mix(in srgb,var(--c-danger,var(--ember2)) 60%,transparent);border-radius:8px}
.guide.ok .gsmall{display:block;margin-top:3px;color:var(--c-muted,var(--muted));font:12px/1.4 var(--mono);word-break:break-all}
.has{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0}
.has:empty,.has[hidden]{display:none}
.has .gmodels .pick:hover{border-color:var(--c-accent,var(--amber))}
.whint{color:var(--c-muted,var(--muted));font:12.5px var(--sans)}
.whint:empty{display:none}
.sbtn.browse[hidden]{display:none}
#wHaveRow .sbtn{margin-left:0}
/* Pass 4B.1: only the selected card is highlighted (border, a light wash and "Selected ✓"); "Recommended" is a quiet
   outlined pill, and the box around it is plain; Step 2's heading; Check again's timestamp; the hardware above steps 2-3 */
.mcard.on{background:color-mix(in srgb,var(--c-accent,var(--amber)) 9%,var(--c-surface2,rgba(255,255,255,.04)))}
.msel{padding:2px 8px;border-radius:999px;background:var(--c-accent,var(--amber));color:var(--c-on-accent,#1b130c)}
.wtitle{margin-top:14px!important}
.wsub{margin:0 0 10px}
.gchecked{margin:8px 0 0;color:var(--c-muted,var(--muted));font:12.5px/1.4 var(--sans)}
.hwband[hidden]{display:none}
.wizbody>.hwband{margin:2px 0 6px}
.picked{color:var(--c-ok,var(--verdi2));font:12.5px var(--mono);word-break:break-all}
.picked:empty{display:none}
.wizbody{padding-bottom:40px}
/* Pass 4B.2: a chosen model that isn't there yet gets a quiet "Not downloaded yet" (no tick), and the line above the
   models is a plain info line until the model is really there */
.msel.pending{background:none;border:1px solid var(--c-line,var(--line2));color:var(--c-muted,var(--muted));font-weight:500}
#wAuto.info{padding:8px 12px;border:1px dashed var(--c-line,var(--line2));border-radius:8px;color:var(--c-text,var(--ink))}
/* Pass 5A: the Custom look's palette builder (Settings → General, wizard step 1) */
.palfrow{align-items:flex-start}
.palbox{flex:1 1 400px;min-width:0;display:flex;flex-direction:column;gap:9px;padding:11px 12px;border:1px solid var(--c-line,var(--line2));border-radius:8px}
.palfrom{display:flex;align-items:center;gap:10px;color:var(--c-muted,var(--muted));font:13px var(--sans)}
.setwin .palfrom select{flex:0 1 240px}
.palgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:7px 12px}
.palrow{display:flex;align-items:center;gap:8px;min-width:0;font:13px var(--sans);color:var(--c-text,var(--ink))}
.palname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.setwin .palrow input[type=color]{flex:none;width:34px;height:28px;padding:2px;cursor:pointer}
.setwin .palrow .palhex{flex:0 0 84px;width:84px;padding:5px 7px;font:12.5px var(--mono)}
.setwin .palrow .palhex.bad{border-color:var(--c-danger,var(--ember))}
.palcheck{font:12px/1.5 var(--sans);color:var(--c-muted,var(--muted))}.palcheck b{color:var(--c-text,var(--ink));font-weight:600}
.palcheck.warn{color:var(--c-warn,var(--copper))}
.palio,.palimp{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.palimp[hidden]{display:none}
.palmsg{font:12px var(--sans);color:var(--c-muted,var(--muted))}.palmsg.ok{color:var(--c-ok,var(--verdi2))}.palmsg.err{color:var(--c-danger,var(--ember2))}
.setwin .palimp textarea{flex:1 1 260px;font:12px var(--mono)}
.lookcard .sw i{min-width:0}
/* Brain Profiles (Dec 5, 2026): the list under the LCD — the clean palette's surface where the look has one, else the Lab's
   brass-edged dark, like the thread search; a quiet dot marks the active profile */
.brainpop{position:fixed;z-index:40;max-width:min(360px,calc(100vw - 16px));max-height:min(60vh,420px);overflow:auto;padding:5px;border:1px solid var(--c-line,var(--brass3));border-radius:8px;background:var(--c-surface,linear-gradient(180deg,#2c1f14,#150e08));color:var(--c-text,var(--ink));box-shadow:0 12px 28px var(--c-shade,rgba(0,0,0,.75));font:13px/1.35 var(--sans)}
.brainpop:focus{outline:none}
.bphead{padding:6px 8px 3px;color:var(--c-muted,var(--muted));font:600 10.5px/1.2 var(--mono);letter-spacing:.1em;text-transform:uppercase}
.bpgroup+.bpgroup{margin-top:3px;padding-top:2px;border-top:1px solid var(--c-line,var(--line2))}
.bpopt{display:grid;grid-template-columns:12px minmax(0,1fr);column-gap:7px;align-items:center;padding:5px 8px;border-radius:5px;cursor:pointer}
.bpopt:hover,.bpopt:focus{outline:none;background:var(--c-surface2,rgba(255,226,170,.07))}
.bpopt:focus-visible{box-shadow:inset 0 0 0 1px var(--c-accent,var(--amber))}
.bpopt[aria-disabled=true]{opacity:.5;cursor:default}
.bpdot{grid-row:1/span 2;justify-self:center;width:6px;height:6px;border-radius:50%}
.bpopt.on .bpdot{background:var(--c-accent,var(--amber))}
.bpopt.staged{box-shadow:inset 2px 0 0 var(--c-accent,var(--amber))}
.bpopt.staged .bpdot{box-shadow:inset 0 0 0 1px var(--c-accent,var(--amber))}
.bpname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bpopt.on .bpname{font-weight:600}
.bpsub{grid-column:2;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-muted,var(--muted));font:11.5px/1.3 var(--mono)}
.bpnote{max-width:300px;padding:7px 8px;color:var(--c-muted,var(--muted));font:12.5px/1.4 var(--sans)}
/* Settings → Advanced → Brain Profiles: one row per saved profile */
.proflist{display:flex;flex-direction:column;gap:4px;margin:4px 0}
.profrow{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--c-line,var(--line));border-radius:6px}
.profrow.editing{border-color:var(--c-accent,var(--amber))}
.profrow .pn{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 13px var(--sans)}
.profrow .pg{flex:none;padding:1px 7px;border:1px solid var(--c-line,var(--line2));border-radius:999px;color:var(--c-muted,var(--muted));font:11.5px var(--sans)}
.profrow .pd{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-muted,var(--muted));font:12px var(--mono)}
#pMsg{font:13px/1.4 var(--sans);color:var(--c-muted,var(--muted))}
#pMsg.err{color:var(--c-danger,var(--ember2))}
#pMsg.ok{color:var(--c-ok,var(--verdi2))}
`;

export { CSS_DIALOGS };
