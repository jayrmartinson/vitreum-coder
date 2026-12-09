// workshop_themes.mjs — the five looks of the page, switched by <html data-theme="lab|clean-dark|clean-light|terminal|custom">
// Part of the Workshop Lead (Day 2, Nov 20, 2026). One page, one script, the same elements in every theme: a theme only
// restyles. "lab" is the painted Brass & Walnut workshop (its pictures load only under [data-theme=lab], see the
// :where([data-theme=lab]) rules in the page's styles). The three clean themes share one layer below (the readings stay,
// the paintings go): six LED dots for the tubes, bar meters for the vials, a plain readout grid, a plain two-click
// Stop button, a plain thread list, plain labelled buttons. No flicker or bubbles; prefers-reduced-motion is honoured
// for every theme (in the composer styles).
const THEMES = Object.freeze([
  { id: "lab", nameKey: "theme.lab", noteKey: "theme.labNote", swatch: ["#15100C", "#B9935A", "#E8A644"] },
  { id: "clean-dark", nameKey: "theme.cleanDark", noteKey: "theme.cleanDarkNote", swatch: ["#111315", "#2c3238", "#6ea8fe"] },
  { id: "clean-light", nameKey: "theme.cleanLight", noteKey: "theme.cleanLightNote", swatch: ["#f3eee3", "#d8cdb8", "#2d5b88"] },
  { id: "terminal", nameKey: "theme.terminal", noteKey: "theme.terminalNote", swatch: ["#050806", "#11502a", "#39ff6a"] },
  // Pass 5A: the user's own six colours (customPalette in the settings); its swatch is drawn from them on the page
  { id: "custom", nameKey: "theme.custom", noteKey: "theme.customNote", swatch: [] },
]);
const THEME_IDS = Object.freeze(THEMES.map((x) => x.id));

// P = every theme but lab
const CSS_THEMES = String.raw`
/* ======================== the clean themes (Day 2): palettes ======================== */
:root[data-theme=clean-dark]{--c-bg:#111315;--c-surface:#181b1e;--c-surface2:#1f2327;--c-code:#0c0e10;--c-text:#e3e6e8;--c-muted:#8d969e;--c-line:#2c3238;--c-accent:#6ea8fe;--c-on-accent:#0b1220;--c-ok:#4cc38a;--c-warn:#e0b252;--c-danger:#f0716b;--c-led:#4cc38a;--c-led-off:#2a3036;--c-track:#262b30;--c-shade:rgba(0,0,0,.45);color-scheme:dark}
:root[data-theme=clean-light]{--c-bg:#f3eee3;--c-surface:#faf7f0;--c-surface2:#ece5d6;--c-code:#efe9dc;--c-text:#2a2621;--c-muted:#6e6556;--c-line:#d8cdb8;--c-accent:#2d5b88;--c-on-accent:#fbf8f2;--c-ok:#2f7a4a;--c-warn:#9a6a12;--c-danger:#b03a2e;--c-led:#2f7a4a;--c-led-off:#d6ccb8;--c-track:#e2d9c6;--c-shade:rgba(60,45,20,.18);color-scheme:light}
:root[data-theme=terminal]{--c-bg:#050806;--c-surface:#070b08;--c-surface2:#0b120d;--c-code:#030503;--c-text:#39ff6a;--c-muted:#1fa347;--c-line:#11502a;--c-accent:#ffb000;--c-on-accent:#050806;--c-ok:#39ff6a;--c-warn:#ffb000;--c-danger:#ff5240;--c-led:#39ff6a;--c-led-off:#0d3a1b;--c-track:#0c2414;--c-shade:rgba(0,0,0,.6);color-scheme:dark}
/* the Lab's own colour names, pointed at the palette, so every rule that uses them follows the theme */
:root:not([data-theme=lab]){--iron:var(--c-bg);--iron2:var(--c-surface);--walnut:var(--c-bg);--walnut2:var(--c-surface);--brass:var(--c-line);--brass2:var(--c-line);--brass3:var(--c-line);--brass4:var(--c-text);
  --amber:var(--c-accent);--amber2:var(--c-accent);--tung:var(--c-accent);--glow:transparent;--verdi:var(--c-ok);--verdi2:var(--c-ok);--ember:var(--c-danger);--ember2:var(--c-danger);--copper:var(--c-warn);
  --ink:var(--c-text);--muted:var(--c-muted);--line:var(--c-line);--line2:var(--c-line);--paper:var(--c-surface);--obs:var(--c-code);--grain:linear-gradient(transparent,transparent);--mesh:linear-gradient(transparent,transparent)}
:root[data-theme=clean-dark]{--serif:var(--sans)}
:root[data-theme=terminal]{--sans:var(--mono);--serif:var(--mono)}
/* no knife switch, no hanging bulb, a slimmer plate: nothing is kept free for them */
:root:not([data-theme=lab]) body{--ph:58px;--kw:0px;--kh:0px;--tbh:46px;--roh:46px;--sw:clamp(230px,19vw,320px);--g:0;--h:0;--w:0;background:var(--c-bg);color:var(--c-text)}
:root:not([data-theme=lab]) main{--V:0px;--lane:0px;--padr:32px;--tpr:20px;background:var(--c-bg)}
:root:not([data-theme=lab]) *,:root:not([data-theme=lab]) *::before,:root:not([data-theme=lab]) *::after{animation:none!important;text-shadow:none!important}
:root:not([data-theme=lab]) ::selection{background:color-mix(in srgb,var(--c-accent) 35%,transparent)}

/* ---- the paintings and the decorations go; what they showed stays ---- */
:root:not([data-theme=lab]) :is(.bench,.blackout,.hum,.rivet,.loom,.lcdimg,.racksprite,.roimg,.rack,.ro,.ks,.kglow,.sidewood,.shback,.shlegs,.bk,.lthumb,.magimg,.roloimg,.fdot,.bub,.men,.ring,.vellum,.cnr,.reticle,.hex,.tele,.throw,.warn,.clip,.rname,.filament,.scope){display:none!important}
/* pseudo-elements can't go inside :is(), so they get their own list */
:root:not([data-theme=lab]) .youcard::before,:root:not([data-theme=lab]) .youcard::after,:root:not([data-theme=lab]) .guard::before,:root:not([data-theme=lab]) .guard::after,:root:not([data-theme=lab]) .lcdglass::before,:root:not([data-theme=lab]) .lcdglass::after,:root:not([data-theme=lab]) .rack::before,:root:not([data-theme=lab]) .chassis::after,:root:not([data-theme=lab]) .dwr::before,:root:not([data-theme=lab]) .dwr::after,:root:not([data-theme=lab]) .case::before,:root:not([data-theme=lab]) .case::after,:root:not([data-theme=lab]) .cb::before,:root:not([data-theme=lab]) .breaker .bv::before{display:none!important}

/* ---- the plate ---- */
:root:not([data-theme=lab]) .plate{min-height:var(--ph);padding:6px 16px;gap:8px 14px;background:var(--c-surface);border-bottom:1px solid var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .brand{font:600 18px/1.2 var(--sans);color:var(--c-text);letter-spacing:0}
:root:not([data-theme=lab]) .iconbtn{border:1px solid var(--c-line);background:var(--c-surface2);color:var(--c-muted);box-shadow:none;border-radius:7px}
:root:not([data-theme=lab]) .iconbtn:hover{color:var(--c-text);border-color:var(--c-muted)}
:root:not([data-theme=lab]) :is(.tape,.badge){background:var(--c-surface2);color:var(--c-muted);box-shadow:none;border:1px solid var(--c-line);border-radius:5px;font:600 10.5px/1 var(--mono);letter-spacing:.06em;padding:.5em .7em}
:root:not([data-theme=lab]) :is(.tape.on,.badge.inspect){color:var(--c-ok);border-color:color-mix(in srgb,var(--c-ok) 45%,var(--c-line))}
:root:not([data-theme=lab]) :is(.tape.crim,.tape.off,.badge.build){color:var(--c-danger);border-color:color-mix(in srgb,var(--c-danger) 45%,var(--c-line))}
:root:not([data-theme=lab]) .chassis{background:none;padding:0;gap:14px;border-radius:0;box-shadow:none;align-self:center;flex-wrap:nowrap}
/* six painted tubes -> six LED dots: off, a green first dot when the Coder answers, the rounds lit while a turn runs */
:root:not([data-theme=lab]) .tubes{display:flex;align-items:center;gap:6px;height:auto;width:auto;aspect-ratio:auto;overflow:visible;border-radius:0;box-shadow:none;background:none}
:root:not([data-theme=lab]) .tube{position:static;flex:none;width:9px;height:9px;border-radius:50%;background:var(--c-led-off);opacity:1!important;transition:background-color .3s}
:root:not([data-theme=lab]) body:is([data-lamp=idle],[data-lamp=lit]) .tube:first-child{background:var(--c-ok)}
:root:not([data-theme=lab]) body.running .tube.on{background:var(--c-led)}
:root:not([data-theme=lab]) body.running .tube.now{background:var(--c-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--c-accent) 30%,transparent)}
/* the LCD -> a small two-line status box */
:root:not([data-theme=lab]) .lcd{position:relative;height:auto;aspect-ratio:auto;filter:none;flex:0 1 auto;min-width:0}
:root:not([data-theme=lab]) .lcdglass{position:static;container-type:normal;display:flex;flex-direction:column;padding:4px 10px;border:1px solid var(--c-line);border-radius:7px;background:var(--c-surface2);box-shadow:none}
:root:not([data-theme=lab]) .lcdl{font:600 12px/1.35 var(--mono)!important;color:var(--c-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:36ch}
:root:not([data-theme=lab]) #model{color:var(--c-muted);font-weight:500!important}
:root:not([data-theme=lab]) body:is([data-lamp=off],[data-lamp=boot]) .lcdl{color:var(--c-muted)}
/* Day 3A: the vials and the seven-segment readout -> one plain table: GPU n | memory bar | used / total GB | load | temp,
   then CTX | bar | peak / room | % full. Tabular figures, a visible decimal, every bar on its own row with its label. */
:root:not([data-theme=lab]) :is(.lstack,.tblock){flex-direction:row;align-items:center;gap:10px}
:root:not([data-theme=lab]) .lstack .iconbtn{width:36px;height:36px}
:root:not([data-theme=lab]) .pro{display:grid;grid-template-columns:auto clamp(56px,6vw,110px) auto auto auto;align-items:center;gap:2px 10px;align-self:center;font:500 11.5px/1.25 var(--mono);font-variant-numeric:tabular-nums;color:var(--c-text);white-space:nowrap}
:root:not([data-theme=lab]) .prow{display:contents}
:root:not([data-theme=lab]) .prow .pl{font-weight:600;color:var(--c-muted);letter-spacing:.02em}
:root:not([data-theme=lab]) .pbar{position:relative;display:block;height:6px;border-radius:3px;background:var(--c-track);overflow:hidden}
:root:not([data-theme=lab]) .pbar i{position:absolute;inset:0 auto 0 0;border-radius:3px;background:var(--c-accent);transition:width .8s}
:root:not([data-theme=lab]) .prow.hot .pbar i{background:var(--c-danger)}
:root:not([data-theme=lab]) .prow.hot :is(.pv,.pp){color:var(--c-danger)}
:root:not([data-theme=lab]) .prow.idle :is(.pv,.pp,.pt){color:var(--c-muted)}
:root:not([data-theme=lab]) :is(.pp,.pt){min-width:4ch;text-align:right;color:var(--c-muted)}
:root:not([data-theme=lab]) body:is([data-lamp=off],[data-lamp=boot]) .pbar i{background:var(--c-muted);opacity:.5}
/* the knife switch -> a plain button: Stop brain, then "Click again to cut" (and "Start brain" when the brain is off) */
:root:not([data-theme=lab]) .breaker{position:static;order:20;flex:none;width:auto;align-self:center}
:root:not([data-theme=lab]) .breaker .bv{position:static;display:inline-block;min-width:0;transform:none;padding:7px 12px;border:1px solid color-mix(in srgb,var(--c-danger) 55%,var(--c-line));border-radius:7px;background:transparent;color:var(--c-danger);font:600 12.5px/1.2 var(--sans);letter-spacing:0;text-transform:none;box-shadow:none}
:root:not([data-theme=lab]) .breaker:hover .bv{background:color-mix(in srgb,var(--c-danger) 10%,transparent)}
:root:not([data-theme=lab]) :is(.breaker.armed .bv,body[data-lamp=off] .breaker:not(.armed) .bv){font-size:0}
:root:not([data-theme=lab]) .breaker.armed .bv::after{content:attr(data-plain-armed);font-size:12.5px}
:root:not([data-theme=lab]) .breaker.armed .bv{background:var(--c-danger);border-color:var(--c-danger)}
:root:not([data-theme=lab]) .breaker.armed .bv::after{color:var(--c-on-accent)}
:root:not([data-theme=lab]) body[data-lamp=off] .breaker:not(.armed) .bv{color:var(--c-ok);border-color:color-mix(in srgb,var(--c-ok) 55%,var(--c-line))}
:root:not([data-theme=lab]) body[data-lamp=off] .breaker:not(.armed) .bv::after{content:attr(data-plain-off);font-size:12.5px}

/* ---- the side list: the painted shelf -> a plain list (the same nine places, the Library drawer has the rest) ---- */
:root:not([data-theme=lab]) #side{background:var(--c-surface);border-right:1px solid var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .sidein{padding:10px 8px;align-items:stretch}
:root:not([data-theme=lab]) .shelf{display:flex;flex-wrap:wrap;align-content:flex-start;gap:6px;width:100%;margin:0;aspect-ratio:auto;container-type:normal}
:root:not([data-theme=lab]) .mag{position:static;flex:1 1 0;width:auto;aspect-ratio:auto;padding:7px 10px;border:1px solid var(--c-line);border-radius:7px;background:var(--c-surface2);color:var(--c-text);font:500 12.5px/1.2 var(--sans);text-align:center}
:root:not([data-theme=lab]) .mag::after{content:attr(aria-label)}
/* Pass 5A: the card wheel left the shelf; in the clean looks the Cards button beside Library opens the deck */
:root:not([data-theme=lab]) .rolo{display:none}
:root:not([data-theme=lab]) .mag:hover,:root:not([data-theme=lab]) .mag.on{border-color:var(--c-accent)}
:root:not([data-theme=lab]) #slots{flex:0 0 100%;width:100%;min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:8px 0 0;margin:0}
:root:not([data-theme=lab]) .bay{display:contents!important}
:root:not([data-theme=lab]) .slot{position:relative!important;display:flex;align-items:center;flex:none!important;align-self:stretch;width:100%!important;min-width:0;height:auto!important;min-height:34px;margin:0!important;left:auto!important;top:auto!important;transform:none!important;aspect-ratio:auto!important;border:1px solid transparent;border-radius:7px}
:root:not([data-theme=lab]) :is(.slot:hover,.slot.hot){background:var(--c-surface2)}
:root:not([data-theme=lab]) .slot.cur{background:color-mix(in srgb,var(--c-accent) 14%,var(--c-surface));border-color:color-mix(in srgb,var(--c-accent) 60%,transparent);box-shadow:inset 3px 0 0 var(--c-accent)}
:root:not([data-theme=lab]) .stack{position:absolute;inset:0;z-index:1;border-radius:7px;filter:none!important;transform:none!important}
:root:not([data-theme=lab]) .plaque{position:static;display:block;flex:1 1 auto;min-width:0;height:auto;padding:7px 52px 7px 12px;border:0;border-radius:0;background:none;box-shadow:none;color:var(--c-text);font:500 13px/1.3 var(--sans);text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
:root:not([data-theme=lab]) .slot.cur .plaque{color:var(--c-text);font-weight:600}
:root:not([data-theme=lab]) .slot.running .plaque{color:var(--c-accent)}
:root:not([data-theme=lab]) .tmore{top:50%;right:6px;left:auto!important;z-index:2;transform:translateY(-50%);border-color:var(--c-line);background:var(--c-surface);color:var(--c-text)}
/* ribbons -> small coloured dots (pinned, bookmark) */
:root:not([data-theme=lab]) .rib{position:absolute;top:50%!important;bottom:auto!important;left:auto!important;right:34px;width:7px!important;height:7px!important;margin-top:-3.5px;border-radius:50%;transform:none!important;clip-path:none!important;background:var(--rc,var(--c-muted))!important}
:root:not([data-theme=lab]) .rib+.rib{right:44px}
:root:not([data-theme=lab]) .shelfnote{color:var(--c-muted);padding:8px 6px;font:13px/1.4 var(--sans)}
:root:not([data-theme=lab]) .searchpop{position:static;flex-basis:100%;display:none;transform:none;opacity:1;visibility:visible;background:var(--c-surface2);border-color:var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .searchpop.open{display:flex}

/* ---- panels, lists and fields (thread card, Library, prompt cards, pins, Settings) ---- */
:root:not([data-theme=lab]) :is(.tcard,.libpanel,.pinpop){background:var(--c-surface);background-image:none;border:1px solid var(--c-line);box-shadow:0 14px 40px var(--c-shade);color:var(--c-text)}
:root:not([data-theme=lab]) .lib{background:color-mix(in srgb,var(--c-bg) 70%,transparent)}
:root:not([data-theme=lab]) :is(#search,#libSearch,.pinpop input,.deckedit input,.deckedit textarea,.rn){background:var(--c-bg);color:var(--c-text);border:1px solid var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) :is(.lacts>button,.libtabs button,.libx,.popx,.libfoot button,.pacts button,.padd,.deckbtns button,.cbh button,.act,.ftag button,.qp,.more,.latch,.marks button){background:var(--c-surface2);color:var(--c-text);border:1px solid var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) :is(.lacts>button,.libtabs button,.libfoot button,.pacts button,.padd,.deckbtns button,.cbh button,.act,.qp,.more):hover{border-color:var(--c-muted)}
:root:not([data-theme=lab]) :is(.deckbtns .primary,.libtabs button[aria-pressed=true]){background:var(--c-accent);color:var(--c-on-accent);border-color:var(--c-accent)}
:root:not([data-theme=lab]) :is(.lacts>button.danger,.pacts button.danger,.pacts .sure,.lacts .sure){color:var(--c-danger)}
:root:not([data-theme=lab]) :is(.libtabs,.lopen,.libpath,.ftag){background:none;color:var(--c-text);box-shadow:none}
:root:not([data-theme=lab]) :is(.lrow:hover,.lrow.cur,.pcard,.puse){background:var(--c-surface2);border-color:var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) :is(.tcard .tt,.lrow .tt,.puse .pt,.lopen:hover .tt){color:var(--c-text)}
:root:not([data-theme=lab]) :is(.puse .px,.libpath,#libCount,.tcard .tm,.lrow .tm){color:var(--c-muted)}
:root:not([data-theme=lab]) :is(.libhead,.libfoot){border-color:var(--c-line);box-shadow:none}

/* ---- the bench: the thread bar, the drawers, the messages, the steps, the code ---- */
:root:not([data-theme=lab]) .threadbar{display:flex;align-items:center;gap:10px;min-height:var(--tbh);padding:6px 20px;background:var(--c-surface);border-bottom:1px solid var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .threadbar>*{position:static!important;transform:none!important;margin:0!important}
:root:not([data-theme=lab]) .ttl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
:root:not([data-theme=lab]) #tMode{display:inline-block!important;flex:none;height:30px;padding:0 10px;line-height:28px;visibility:visible!important;opacity:1!important}
:root:not([data-theme=lab]) #tMode .lx{display:inline!important}
:root:not([data-theme=lab]) .ttl{font:600 16px/1.3 var(--sans);color:var(--c-text)}
:root:not([data-theme=lab]) .hutch{display:flex;flex:none;align-self:center;height:auto;width:auto!important;gap:8px;filter:none}
:root:not([data-theme=lab]) .dwr{display:inline-flex;align-items:center;width:auto!important;height:30px;aspect-ratio:auto;padding:0 14px;border:1px solid var(--c-line);border-radius:7px;background:var(--c-surface2);color:var(--c-text);box-shadow:none}
:root:not([data-theme=lab]) .dwr:not(:disabled):hover{transform:none;border-color:var(--c-muted)}
:root:not([data-theme=lab]) .dlabel{position:static;height:auto;font:500 12.5px/1.2 var(--sans);letter-spacing:0;color:var(--c-text)}
:root:not([data-theme=lab]) #libCount{color:var(--c-muted)}
:root:not([data-theme=lab]) #hero{background:none}
:root:not([data-theme=lab]) #hero h1{color:var(--c-text);background:none;-webkit-background-clip:border-box;background-clip:border-box;filter:none;font:600 clamp(28px,4vh,40px)/1.15 var(--serif)}
:root:not([data-theme=lab]) #hero p{color:var(--c-muted)}
:root:not([data-theme=lab]) .youcard{background:var(--c-surface2);background-image:none;border:1px solid var(--c-line);border-radius:9px;box-shadow:none}
:root:not([data-theme=lab]) .reply{background:var(--c-surface);background-image:none;border:1px solid var(--c-line);border-radius:9px;box-shadow:none}
:root:not([data-theme=lab]) :is(.md,.youtext){color:var(--c-text)}
:root:not([data-theme=lab]) :is(.md h3,.md b,.md strong,.cards span b){color:var(--c-text)}
:root:not([data-theme=lab]) :is(.md code,pre,.cb,.cbh,.cb pre,.live,.thinkBox){background:var(--c-code);color:var(--c-text);border-color:var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) :is(.md th,.cards span){background:var(--c-surface2);color:var(--c-text)}
:root:not([data-theme=lab]) .md hr{background:var(--c-line)}
:root:not([data-theme=lab]) .dl.add{color:var(--c-ok);background:color-mix(in srgb,var(--c-ok) 12%,transparent)}
:root:not([data-theme=lab]) .dl.del{color:var(--c-danger);background:color-mix(in srgb,var(--c-danger) 12%,transparent)}
:root:not([data-theme=lab]) .drawer{background:var(--c-surface);border-color:var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .drawer.running{border-color:var(--c-accent)}
:root:not([data-theme=lab]) .dhead{background:none;color:var(--c-muted)}
:root:not([data-theme=lab]) .actions{background:none}

/* ---- the composer: a plain box ---- */
:root:not([data-theme=lab]) .well{padding:0;background:none;box-shadow:none}
:root:not([data-theme=lab]) .dock{padding:1px;border-radius:11px;background:var(--c-line);box-shadow:none}
:root:not([data-theme=lab]) .dock:focus-within{background:var(--c-accent)}
:root:not([data-theme=lab]) .dock.build{background:var(--c-danger)}
:root:not([data-theme=lab]) .case{border-radius:10px;background:var(--c-surface);-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none}
:root:not([data-theme=lab]) #task{background:transparent;color:var(--c-text)}
:root:not([data-theme=lab]) #task::placeholder{color:var(--c-muted)}
:root:not([data-theme=lab]) .rail{background:var(--c-surface2);border:1px solid var(--c-line);border-radius:8px;box-shadow:none}
:root:not([data-theme=lab]) .seg{display:inline-flex;align-items:stretch;height:32px;padding:2px;gap:2px;background:var(--c-surface);border:1px solid var(--c-line);border-radius:7px;box-shadow:none}
:root:not([data-theme=lab]) .seg button{display:inline-flex;align-items:center;gap:7px;height:100%;margin:0;padding:0 10px;border-radius:5px;color:var(--c-muted);font:500 12.5px/1 var(--sans);transform:none}
:root:not([data-theme=lab]) .seg button[aria-checked=true]{background:var(--c-surface2);color:var(--c-text);font-weight:600}
:root:not([data-theme=lab]) .seg .led{background:var(--c-led-off);box-shadow:none}
:root:not([data-theme=lab]) .seg button[aria-checked=true][data-mode=inspect] .led{background:var(--c-ok)}
:root:not([data-theme=lab]) .seg button[aria-checked=true][data-mode=build] .led{background:var(--c-danger)}
:root:not([data-theme=lab]) :is(.flick,.pilot){background:var(--c-track);box-shadow:none;border-color:var(--c-line)}
:root:not([data-theme=lab]) .flick i{background:var(--c-muted);box-shadow:none}
:root:not([data-theme=lab]) .toggle input:checked+.flick i,:root:not([data-theme=lab]) .toggle.on .pilot{background:var(--c-accent)}
:root:not([data-theme=lab]) :is(.toggle,.tool,.keypref,#state){color:var(--c-muted);background:none;box-shadow:none}
/* the memory light in the clean looks: plain words, a steady dot (no pulse), the accent while working, the success colour after */
:root:not([data-theme=lab]) .mempill{color:var(--c-muted);background:none;text-shadow:none;font-family:var(--sans)}
:root:not([data-theme=lab]) .mled{background:var(--c-accent);box-shadow:none}
:root:not([data-theme=lab]) .mempill.done{color:var(--c-ok)}:root:not([data-theme=lab]) .mempill.done .mled{background:var(--c-ok)}
:root:not([data-theme=lab]) .tool{border:1px solid var(--c-line);border-radius:7px;padding:4px 10px}
:root:not([data-theme=lab]) .tool:hover,:root:not([data-theme=lab]) .tool[aria-expanded=true]{color:var(--c-text);border-color:var(--c-muted)}
:root:not([data-theme=lab]) .tclock{height:30px;padding:0 10px;border:1px solid var(--c-line);border-radius:7px;background:var(--c-surface);box-shadow:none;color:var(--c-text);font:600 13px/1 var(--mono);font-variant-numeric:tabular-nums}
:root:not([data-theme=lab]) .tclock :is(.segs,.col){display:none!important}
:root:not([data-theme=lab]) .tclock::after{content:attr(data-t)}
:root:not([data-theme=lab]) .tclock:not(.live):not(.held){color:var(--c-muted)}
:root:not([data-theme=lab]) .tclock.live{color:var(--c-accent);border-color:color-mix(in srgb,var(--c-accent) 50%,var(--c-line))}
:root:not([data-theme=lab]) .guard{padding:0;border:0;background:none;box-shadow:none}
:root:not([data-theme=lab]) #stop{background:var(--c-surface);color:var(--c-muted);border:1px solid var(--c-line);border-radius:7px;box-shadow:none}
:root:not([data-theme=lab]) #stop:not(:disabled){color:var(--c-danger);border-color:var(--c-danger)}
:root:not([data-theme=lab]) .send{background:var(--c-accent);color:var(--c-on-accent);border-radius:7px;box-shadow:none;margin:0 2px 0 auto}
:root:not([data-theme=lab]) .send:hover{filter:brightness(1.08)}

/* ---- Phosphor Terminal: square, monospace, no shadows ---- */
:root[data-theme=terminal] *,:root[data-theme=terminal] *::before,:root[data-theme=terminal] *::after{border-radius:0!important;box-shadow:none!important}
/* the one shadow Phosphor keeps (Dec 8, 2026): the staged brain swap's pulsing ring around the switch (workshop_page_css_plate.mjs,
   .breaker.swap-armed::after) is drawn with box-shadow, so the flat rule above wiped it. Amber ring, amber and phosphor halo */
:root[data-theme=terminal] .breaker.swap-armed::after{box-shadow:0 0 0 2px var(--c-accent),0 0 14px 3px rgba(255,176,0,.8),0 0 30px 8px rgba(57,255,106,.4)!important}
:root[data-theme=terminal] body{font-family:var(--mono)}
:root[data-theme=terminal] :is(.brand,#hero h1){letter-spacing:.04em;text-transform:uppercase}
:root[data-theme=terminal] :is(.send,.deckbtns .primary){background:var(--c-accent);color:var(--c-on-accent)}
/* ---- Drafting Paper: ink lines on warm paper ---- */
:root[data-theme=clean-light] :is(.reply,.youcard,.drawer,.case){box-shadow:0 1px 0 var(--c-line)}
`;

export { CSS_THEMES, THEMES, THEME_IDS };
