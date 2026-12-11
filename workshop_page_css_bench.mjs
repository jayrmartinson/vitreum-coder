// workshop_page_css_bench.mjs — the page's styles, part 3: the bench, thread bar, drawers, steps drawer, replies and code panels
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_BENCH = String.raw`/* ---- the workbench ---- */
main{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;background:var(--walnut);container:bench/inline-size;--G:14px;--V:clamp(34px,calc((100cqw - 880px)/2 - var(--kw) - 12px - 2*var(--G)),140px);--lane:calc(var(--kw) + 12px + 2*var(--G) + var(--V));--padr:max(32px,min(var(--lane),calc(2*var(--lane) - 100cqw + 912px)));--tpr:calc(var(--kw) + 55px + var(--roh)*1.650);--dw:calc(var(--tbh)*7 - 14px);--wm:calc((100cqw - min(1040px,100cqw - 108px))/2)}
.bench{position:absolute;inset:0;overflow:hidden;pointer-events:none;--H:clamp(214px,36vh,520px);--PW:calc(var(--H)*.6875);--PR:calc(var(--kw) + 12px + clamp(24px,4cqw,84px) - var(--PW)*.2625);--PT:calc(var(--tbh) - 6px)}
.wood{position:absolute;inset:0;width:100%;height:100%;isolation:isolate;will-change:transform}
/* the tabletop painting is the wood layer's own background (Day 2: out of the markup, so other themes never load it);
   it is painted first in the layer, so the dark film, the lamp's wash and the bulbs still blend over it as before */
:where([data-theme=lab]) .wood{background:url(/assets/bench_wood.webp) 50% 50%/cover no-repeat}
.wash{mix-blend-mode:screen;opacity:var(--w);transition:opacity 1.1s cubic-bezier(.3,.6,.2,1)}
/* the bulb's glass fills the middle 47.5% of the painting's width, so the box is placed by where the glass should be */
body:not(.fresh) .bench{--PW:calc(var(--V)/.475);--H:calc(var(--PW)*1.4545);--PR:calc(var(--kw) + 12px + var(--G) - var(--V)*.5526);--PT:var(--tbh)}
.pendant{position:absolute;top:var(--PT);right:var(--PR);width:var(--PW);height:var(--H)}
.anchor{position:absolute;left:5px;bottom:16px;width:clamp(24px,calc(var(--wm) - 12px),112px);height:auto;aspect-ratio:1;opacity:.42}
body:not(.fresh) main{--wm:max(32px,calc((100cqw - 32px - var(--padr) - min(1040px,100cqw - 108px))/2 + 32px))}
.hum{position:absolute;left:0;right:0;top:100%;height:54px;background:linear-gradient(180deg,rgba(255,190,96,.75) 0 2px,rgba(232,150,60,.2) 2px,rgba(232,150,60,.06) 45%,transparent);opacity:0;pointer-events:none}
body[data-lamp=off] .hum{opacity:.4;animation:humline 3.4s ease-in-out infinite}
@keyframes humline{0%,100%{opacity:.25}50%{opacity:.85}}
.blackout{position:fixed;inset:0;z-index:90;background:#000;opacity:0;pointer-events:none}
body.powercut .blackout{animation:cut 1.1s linear both}
@keyframes cut{0%{opacity:0}3%{opacity:.84}7%{opacity:.1}13%{opacity:.92}17%{opacity:.3}24%{opacity:.05}31%{opacity:.88}36%{opacity:.5}45%{opacity:.96}62%{opacity:.9}100%{opacity:0}}
body.powercut .pb,body.powercut .halo,body.powercut .tube,body.powercut .wash,body.powercut .lcdglass::before,body.powercut .d7>*{transition-duration:.14s}
.threadbar{position:relative;z-index:2;flex:none;display:grid;grid-template-columns:minmax(0,min(calc(50cqw - var(--dw)/2 - 40px),calc(100cqw - var(--tpr) - var(--dw) - var(--bw) - 54px))) auto minmax(0,1fr);align-items:center;gap:0 14px;min-height:var(--tbh);padding:0 var(--tpr) 0 26px;background:linear-gradient(180deg,rgba(12,9,7,.9),rgba(12,9,7,.74));border-bottom:1px solid rgba(0,0,0,.7);box-shadow:0 1px 0 rgba(185,147,90,.28)}
body.fresh .threadbar{background:none;border-color:transparent;box-shadow:none}body.fresh .threadbar>.ttl,body.fresh .threadbar>.badge{visibility:hidden}
.ttl{min-width:0;text-align:left;background:none;border:0;padding:2px 0;font:400 22px/1.25 var(--serif);color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ttl:not(:disabled):hover{color:var(--amber2)}.ttl:disabled{cursor:default}
.threadbar .rn{min-width:0;font:400 21px var(--serif)}
.badge{justify-self:end}
/* the twin drawers: the painted drawer front, shortened (its two ends and its pull kept, the plain wood between taken in) */
.hutch{align-self:start;display:flex;gap:7px;height:var(--tbh);filter:drop-shadow(0 5px 5px rgba(0,0,0,.7))}
.dwr{position:relative;flex:none;height:calc(var(--tbh) - 3px);aspect-ratio:3.5;margin:0;padding:0;border:0;border-radius:0 0 4px 4px;color:#EBD3A0;box-shadow:0 0 0 1px #050302;transition:transform .18s cubic-bezier(.3,1.4,.5,1)}
:where([data-theme=lab]) .dwr{background:#2a1b10 url(/assets/drawer_pull.webp) center/auto 100% no-repeat}
.dwr::before{content:"";position:absolute;top:0;bottom:0;left:0;width:13%;border-radius:0 0 0 4px;-webkit-mask-image:linear-gradient(90deg,#000 45%,transparent);mask-image:linear-gradient(90deg,#000 45%,transparent)}
:where([data-theme=lab]) .dwr::before{background:url(/assets/drawer_pull.webp) left center/auto 100% no-repeat}
.dwr::after{content:"";position:absolute;top:0;bottom:0;right:0;width:13%;border-radius:0 0 4px 0;-webkit-mask-image:linear-gradient(90deg,transparent,#000 55%);mask-image:linear-gradient(90deg,transparent,#000 55%)}
:where([data-theme=lab]) .dwr::after{background:url(/assets/drawer_pull.webp) right center/auto 100% no-repeat}
.dwr:not(:disabled):hover{transform:translateY(2.5px)}.dwr:not(:disabled):active{transform:translateY(4px)}
.dwr:disabled{cursor:default;opacity:.6}
.dlabel{position:absolute;z-index:1;left:0;right:0;top:12%;height:30%;display:grid;grid-auto-flow:column;place-content:center;gap:.5em;font:600 clamp(9.5px,calc(var(--tbh)*.235),13.5px)/1 var(--sans);letter-spacing:.08em;white-space:nowrap;color:#E6C98F;text-shadow:0 -1px 0 rgba(0,0,0,.95),0 1px 0 rgba(255,226,180,.22)}
#libCount{font:500 .92em/1 var(--mono);letter-spacing:.02em;color:#D9B77A}
/**/
/**/
#scroller{position:relative;z-index:1;flex:1;overflow:auto;will-change:scroll-position}
#col{max-width:1280px;margin:0 auto;padding:30px 32px 26px}
body:not(.fresh) #col,body:not(.fresh) .dockwrap{padding-right:var(--padr)}
body.fresh #col{min-height:100%;display:flex;flex-direction:column;justify-content:center;padding-block:18px}
#hero{max-width:720px;margin:0 auto;text-align:center;padding:26px 40px 30px;background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(8,5,3,.6),rgba(8,5,3,.36) 55%,transparent 100%)}
#hero h1{margin:0 0 12px;font:400 clamp(44px,6.2vh,74px)/1.05 var(--serif);letter-spacing:.005em;color:transparent;background:linear-gradient(180deg,#8d6c3c 12%,#D9B77A 58%,#F1DCA8 92%);-webkit-background-clip:text;background-clip:text;filter:drop-shadow(0 -1px 0 rgba(0,0,0,.9)) drop-shadow(0 1px 0 rgba(255,236,196,.13))}
#hero p{margin:0 auto;color:#CFC3AD;font-size:16px;line-height:1.6;max-width:520px;text-shadow:0 1px 2px rgba(0,0,0,.9)}
.turn{display:flex;flex-direction:column;gap:16px;margin-bottom:52px}
.turn>*{width:100%;max-width:880px;margin-inline:auto}
.turn.wide>.drawer{max-width:1280px}

/* your messages: clipped leather field-note cards on the right */
.you{display:flex;justify-content:flex-end}
.youcard{position:relative;max-width:80%;padding:15px 20px 14px;border-radius:4px;border:1px solid #0b0806;background-color:#241910;background-image:radial-gradient(rgba(255,220,170,.035) .6px,transparent .9px),radial-gradient(rgba(0,0,0,.2) .6px,transparent .9px),linear-gradient(160deg,rgba(255,214,160,.07),transparent 46%,rgba(0,0,0,.24));background-size:5px 5px,7px 7px,100% 100%;background-position:0 0,3px 2px,0 0;box-shadow:inset 0 1px 0 rgba(255,226,170,.1),0 12px 22px -12px rgba(0,0,0,.9),0 1px 2px rgba(0,0,0,.6)}
.youcard::before{content:"";position:absolute;inset:5px;border:1px dashed rgba(185,147,90,.3);border-radius:2px;pointer-events:none}
.youcard::after{content:"";position:absolute;right:26px;top:-9px;width:15px;height:27px;border-radius:3px 3px 5px 5px;background:linear-gradient(90deg,#5a4426,#D9B77A 30%,#FFF0C4 44%,#B9935A 62%,#4f3b20);box-shadow:0 2px 3px rgba(0,0,0,.7),inset 0 -9px 0 -6px rgba(0,0,0,.3)}
.youmeta{font:11px/1.4 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:6px;padding-right:34px}
.youmeta .m-build{color:var(--ember2)}.youmeta .m-inspect{color:var(--verdi2)}
.youtext{position:relative;white-space:pre-wrap;word-break:break-word;font:14px/1.6 var(--mono);color:var(--ink)}
.youtext.clamp{max-height:15em;overflow:hidden;-webkit-mask-image:linear-gradient(#000 72%,transparent);mask-image:linear-gradient(#000 72%,transparent)}
.more{position:relative;background:none;border:0;color:var(--amber2);font:13px var(--sans);padding:6px 0 0}

/* the workshop steps drawer: smoked glass, a brass latch, a filament that runs while the Coder works */
.drawer{position:relative;border:1px solid rgba(160,150,132,.2);border-radius:9px;background:linear-gradient(180deg,rgba(28,24,20,.9),rgba(13,11,9,.93));overflow:hidden;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 12px 24px -14px rgba(0,0,0,.9);transition:border-color .5s,box-shadow .5s}
.drawer.running{border-color:rgba(232,166,68,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 0 0 1px rgba(184,116,70,.3),0 0 34px rgba(232,166,68,.2),0 12px 24px -14px rgba(0,0,0,.9)}
.dhead{position:relative;display:flex;align-items:center;gap:10px;width:100%;min-height:44px;background:linear-gradient(180deg,rgba(255,255,255,.035),transparent);border:0;padding:7px 8px 7px 14px;text-align:left;color:var(--muted);font:13px var(--mono)}
.dhead:hover{color:var(--ink)}
.dhead .cog{width:16px;height:16px;color:var(--brass3)}
.drawer.running .cog{animation:spin 6s linear infinite;color:var(--amber)}
@keyframes spin{to{transform:rotate(360deg)}}
.dsum{white-space:nowrap}
.dlive{flex:1;min-width:0;color:var(--amber2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dlive:empty{visibility:hidden}
.dlive::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:var(--tung);box-shadow:0 0 8px var(--amber);animation:pulse 1.4s ease-in-out infinite}
/* the scope: a flat trace at rest, a pulse train sliding through while the Coder works (green on a read-only turn, amber on a build) */
.scope{position:relative;flex:none;width:64px;height:22px;margin-left:auto;border-radius:4px;overflow:hidden;color:#7DF0A6;background:radial-gradient(ellipse at 50% 40%,#0c1a12,#040806 75%);background-size:100% 100%;box-shadow:inset 0 2px 5px #000,inset 0 0 0 1px rgba(0,0,0,.9),0 1px 0 rgba(255,255,255,.07),0 0 0 1px rgba(110,85,53,.55)}
.drawer.mb .scope{color:#FFC062;background:radial-gradient(ellipse at 50% 40%,#1c1408,#080503 75%)}
.scope::before{content:"";position:absolute;inset:0;background-image:linear-gradient(currentColor 1px,transparent 1px),linear-gradient(90deg,currentColor 1px,transparent 1px);background-size:8px 5.5px;background-position:-1px -1px;opacity:.11}
.scope::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,.14),transparent 38%)}
.scope i{position:absolute;left:3px;right:3px;top:50%;height:1.5px;margin-top:-.75px;border-radius:1px;background:currentColor;box-shadow:0 0 4px currentColor;opacity:.75;transition:opacity .4s}
.scope svg{position:absolute;left:0;top:0;width:200%;height:100%;opacity:0;transition:opacity .4s;filter:drop-shadow(0 0 2px currentColor)}
.scope path{fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.drawer.running .scope i{opacity:0}.drawer.running .scope svg{opacity:1;animation:trace 1.5s linear infinite}
@keyframes trace{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.scope+.latch{margin-left:8px}
.latch{flex:none;margin-left:auto;display:grid;place-items:center;width:44px;height:30px;border-radius:5px;background-color:#1a1109;background-image:var(--mesh),radial-gradient(ellipse at 50% 100%,rgba(232,166,68,.2),transparent 75%);background-size:5px 5px,5px 5px,100% 100%;box-shadow:inset 0 2px 5px rgba(0,0,0,.9),0 1px 0 rgba(255,255,255,.05)}
.latch .chev{display:grid;place-items:center;width:22px;height:18px;border-radius:3px;font-size:10px;line-height:1;color:#241708;background:linear-gradient(180deg,#F1DCA8,#B9935A 45%,#7a5d32);box-shadow:0 1px 2px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.4);transition:transform .2s}
.drawer.open .latch .chev{transform:rotate(90deg)}
.filament{position:absolute;left:0;right:0;bottom:0;height:2px;overflow:hidden;background:rgba(184,116,70,.25);opacity:0;transition:opacity .4s}
.drawer.running .filament{opacity:1}
.filament i{position:absolute;top:0;bottom:0;left:0;width:34%;background:linear-gradient(90deg,transparent,#B87446 25%,#FFE2A0 50%,#B87446 75%,transparent);transform:translateX(-110%)}
.drawer.running .filament i{animation:run 2.2s cubic-bezier(.45,.05,.55,.95) infinite}
@keyframes run{to{transform:translateX(400%)}}
.dbody{border-top:1px solid rgba(0,0,0,.7);box-shadow:inset 0 1px 0 rgba(255,255,255,.04);padding:12px 16px 14px}
ol.steps{list-style:none;counter-reset:st;margin:0;padding:0 0 0 2px}
ol.steps>li{counter-increment:st;position:relative;margin-left:13px;padding:5px 0 7px 26px;border-left:1px solid var(--line2)}
ol.steps>li:last-child{border-left-color:transparent}
ol.steps>li::before{content:counter(st);position:absolute;left:-13px;top:5px;min-width:26px;padding:0 4px;text-align:center;font:11px/19px var(--mono);color:var(--muted);background:#15120f;border:1px solid var(--line2);border-radius:999px;transition:box-shadow .4s,border-color .4s}
ol.steps>li.ok::before{border-color:#40705f;color:var(--verdi2)}ol.steps>li.no::before{border-color:#80402c;color:var(--ember2)}ol.steps>li.warm::before{border-color:var(--brass2);color:var(--amber2)}
.drawer.running ol.steps>li:last-child::before{border-color:var(--amber);color:var(--tung);box-shadow:0 0 10px rgba(232,166,68,.6)}
.step>summary{list-style:none;cursor:pointer;font-size:14px;line-height:1.5;color:var(--ink)}.step>summary::-webkit-details-marker{display:none}
.step.plain>summary{cursor:default}
li.no .step>summary{color:var(--ember2)}
.tag{font:10.5px var(--mono);letter-spacing:.12em;color:var(--muted);margin-right:8px;text-transform:uppercase}
li.ok .tag{color:var(--verdi2)}li.warm .tag{color:var(--amber2)}
.k{font:10.5px var(--mono);letter-spacing:.12em;color:var(--muted);margin-top:10px;text-transform:uppercase}
.cards{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}
.cards span{font-size:12.5px;color:var(--ink);border:1px solid var(--line2);border-radius:999px;padding:2px 10px 2px 3px;background:#17130f}
.cards span b{font:500 11px var(--mono);color:#1a1209;background:var(--amber);border-radius:999px;padding:1px 7px;margin-right:6px}
pre{white-space:pre-wrap;word-break:break-word;font:13px/1.6 var(--mono);background:rgba(6,7,8,.82);border:1px solid rgba(150,165,172,.16);border-radius:8px;padding:10px 12px;max-height:440px;overflow:auto;margin:6px 0;color:#DDD3C3;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
.thinkBox{margin-top:10px}.thinkBox>summary{cursor:pointer;font:italic 16px var(--serif);color:var(--muted);list-style:none}.thinkBox>summary::-webkit-details-marker{display:none}
.think{color:var(--muted);max-height:320px}
.live{font:13.5px/1.6 var(--mono);color:#C9BDA6;white-space:pre-wrap;word-break:break-word;border-left:2px solid var(--brass2);border-radius:0 8px 8px 0;background:rgba(12,10,8,.8);padding:9px 14px 9px 14px;max-height:300px;overflow:auto}

/* the Coder's reply: lamp light through glass onto smoked vellum */
.reply{position:relative;padding:28px 34px 30px;border-radius:3px;border:1px solid rgba(185,147,90,.42);background-color:var(--paper);background-image:linear-gradient(180deg,rgba(255,200,116,.13),rgba(255,190,110,.05) 150px,transparent 380px),linear-gradient(100deg,rgba(0,0,0,.12),transparent 14%,transparent 88%,rgba(0,0,0,.14)),linear-gradient(180deg,#221C15,#1D1813);box-shadow:inset 0 1px 0 rgba(255,236,196,.14),inset 0 0 0 4px var(--paper),inset 0 0 0 5px rgba(185,147,90,.16),0 22px 34px -22px rgba(0,0,0,.95),0 2px 5px rgba(0,0,0,.5)}
.reply:empty{display:none}
.vellum{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:3px}
.md{font-size:16px;line-height:1.72;color:var(--ink)}
.md>*{position:relative}
.md>.vellum{position:absolute}
.md>.vellum+*{margin-top:0}
.md h1,.md h2{font:400 28px/1.25 var(--serif);color:var(--amber2);margin:28px 0 8px}
.md h3{font:400 22px/1.3 var(--serif);color:#F6EEE2;margin:22px 0 6px}
.md h4,.md h5{font:600 12px/1.4 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:18px 0 4px}
.md p{margin:10px 0}.md ul,.md ol{padding-left:24px;margin:8px 0}.md li{margin:4px 0}.md li::marker{color:var(--brass3)}
.md>:last-child{margin-bottom:0}
.md b,.md strong{color:#FBF4E8;font-weight:600}
.md code{font:0.88em var(--mono);background:rgba(8,9,10,.6);border:1px solid rgba(150,165,172,.2);border-radius:5px;padding:1px 5px;color:#F2D9B0}
.md blockquote{margin:10px 0;padding:2px 0 2px 14px;border-left:2px solid var(--brass2);color:var(--muted)}
.md hr{border:0;height:1px;background:linear-gradient(90deg,transparent,rgba(185,147,90,.5) 18%,rgba(185,147,90,.5) 82%,transparent);margin:24px 0}
.md table{border-collapse:collapse;margin:14px 0;font-size:14.5px;display:block;max-width:100%;overflow-x:auto}
.md th,.md td{border:1px solid rgba(185,147,90,.22);padding:6px 11px;text-align:left;vertical-align:top}
.md th{background:rgba(0,0,0,.25);font-weight:600;color:var(--amber2)}
/* code, diffs and tool output: tempered-glass telemetry panels set into the page (tint and edge light only: a
   backdrop blur on every block halved the scrolling frame rate at 2560x1440, so only the composer has one) */
.cb{position:relative;margin:16px 0;border:1px solid rgba(160,178,186,.26);border-radius:12px;overflow:hidden;background:linear-gradient(180deg,rgba(12,14,16,.86),rgba(5,6,7,.9));box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 0 0 1px rgba(255,255,255,.035),inset 0 -1px 0 rgba(0,0,0,.6),0 14px 26px -12px rgba(0,0,0,.85)}
.cb::before{content:"";position:absolute;inset:0;border-radius:12px;background:linear-gradient(112deg,rgba(255,255,255,.075),rgba(255,255,255,.02) 20%,transparent 20.5%,transparent 70%,rgba(255,255,255,.022) 70.5%,transparent 86%);pointer-events:none}
.cbh{position:relative;display:flex;align-items:center;gap:10px;padding:5px 7px 5px 14px;border-bottom:1px solid rgba(160,178,186,.14);background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012));font:11px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:#A9B4B6}
.cbh .led{margin-left:auto}
.led{flex:none;width:6px;height:6px;border-radius:50%;background:var(--amber);box-shadow:0 0 6px 1px rgba(232,166,68,.75),inset 0 -1px 1px rgba(0,0,0,.3)}
.led.v{background:var(--verdi2);box-shadow:0 0 6px 1px rgba(92,158,140,.85),inset 0 -1px 1px rgba(0,0,0,.3)}
.cbh button{border:1px solid rgba(160,178,186,.28);background:rgba(255,255,255,.04);color:#C9D0D0;border-radius:6px;padding:3px 10px;font:12px var(--sans);letter-spacing:0;text-transform:none}
.cbh button:hover{color:var(--tung);border-color:var(--amber)}
.cb pre{position:relative;margin:0;border:0;border-radius:0;background:none;box-shadow:none;max-height:620px;white-space:pre;overflow:auto;word-break:normal;padding:12px 14px;color:#E4DCCD}
.dl{display:block;padding:0 6px;margin:0 -6px;min-height:1.6em}
.dl.add{background:rgba(92,158,140,.17);color:#B4E2D2}.dl.del{background:rgba(201,93,66,.18);color:#F2B19C}.dl.hunk{color:var(--amber2)}.dl.hdr{color:var(--muted)}
/* visual diff cards (Pass B, Dec 5, 2026; workshop_page_script_diff.mjs): only the theme's own colour names, so every look and
   every skin pack restyles them; one card shows either the table (data-mode=visual) or the raw text (data-mode=raw) */
.vdiff{margin:4px 0 10px;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--obs);font:12.5px/1.55 var(--mono);animation:vdin .18s ease-out}
@keyframes vdin{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
.vdh{display:flex;align-items:center;gap:8px;padding:5px 8px 5px 12px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--ink) 6%,transparent)}
.vdf{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink)}
.vdb{flex:none;padding:0 7px;border-radius:999px;font-size:11.5px;font-variant-numeric:tabular-nums}
.vdb.add{color:var(--verdi2);background:color-mix(in srgb,var(--verdi) 20%,transparent)}.vdb.del{color:var(--ember2);background:color-mix(in srgb,var(--ember) 20%,transparent)}
.vdt{flex:none;border:1px solid var(--line);background:transparent;color:var(--muted);border-radius:6px;padding:2px 10px;font:12px var(--sans);cursor:pointer}
.vdt:hover,.vdt:focus-visible{color:var(--ink);border-color:var(--amber)}
.vdv{max-height:620px;overflow:auto}
.vdtab{border-collapse:collapse;width:100%;min-width:max-content}
.vdtab td{padding:0 8px;white-space:pre;vertical-align:top;color:var(--ink)}
.vdtab .lo,.vdtab .ln{width:1%;min-width:2.6em;text-align:right;color:var(--muted);user-select:none;border-right:1px solid color-mix(in srgb,var(--line) 70%,transparent)}
.vdtab .sg{width:1%;padding:0 4px 0 6px;color:var(--muted);user-select:none}
.vdtab tr.va{background:color-mix(in srgb,var(--verdi) 16%,transparent)}.vdtab tr.va .sg,.vdtab tr.va .cd{color:var(--verdi2)}
.vdtab tr.vd{background:color-mix(in srgb,var(--ember) 16%,transparent)}.vdtab tr.vd .sg,.vdtab tr.vd .cd{color:var(--ember2)}
.vdtab tr.vh td{padding:3px 12px;color:var(--amber2);background:color-mix(in srgb,var(--amber) 9%,transparent);border-block:1px solid color-mix(in srgb,var(--line) 70%,transparent)}
.vdtab tr.vn td{padding:2px 12px;color:var(--muted);font-style:italic}
.vdiff .vdr{margin:0;border:0;border-radius:0;max-height:620px}
.vdiff[data-mode=visual] .vdr,.vdiff[data-mode=raw] .vdv{display:none}
.actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:-4px;padding:3px 8px 3px 4px;border-radius:9px;background:rgba(12,10,8,.72)}
.act{display:inline-flex;align-items:center;gap:7px;min-height:34px;border:1px solid transparent;background:none;color:var(--muted);border-radius:8px;padding:5px 10px;font:13px var(--sans)}
.act svg{width:15px;height:15px}
.act:hover{color:var(--ink);background:rgba(12,9,7,.6);border-color:var(--line2)}
.act.adv{border-color:rgba(138,107,62,.8);color:var(--amber2);background:rgba(12,9,7,.5)}
.act.adv:hover{border-color:var(--amber);box-shadow:0 0 0 3px var(--glow)}
.act.done{color:var(--verdi2);border-color:#40705f}
.snap{font:12px var(--mono);color:var(--muted);padding:2px 8px;border:1px dashed var(--line2);border-radius:999px;cursor:default}
.act.undo{border-color:var(--line2)}
.act.undo[hidden],.snap[hidden]{display:none}
.act.undo:hover{color:var(--amber2);border-color:var(--amber)}
.act.undo.did,.act.undo:disabled{opacity:.7;cursor:default;color:var(--muted);border-color:transparent;background:none;box-shadow:none}
.tmeta{margin-left:auto;font:12px var(--mono);color:var(--muted)}
.saved{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;border:1px solid var(--line2);color:var(--muted);font:italic 13px var(--serif);cursor:help}
/* live plan checklist inside the active turn card (plan_task / complete_step events) */
.planbox{margin:8px 14px;padding:7px 10px;border:1px solid var(--c-line,var(--line2));border-radius:8px;background:var(--c-surface2,var(--obs));font:12px var(--mono)}
.plantitle{color:var(--c-accent,var(--amber));font-weight:600;letter-spacing:.04em;margin-bottom:3px}
.planstep{display:flex;gap:6px;align-items:baseline;color:var(--c-muted,var(--muted));line-height:1.55}
.planstep.done{color:var(--c-text,var(--ink))}
.planstep .pmark{flex:none;color:var(--c-muted,var(--muted))}
.planstep.done .pmark{color:var(--c-ok,var(--verdi2))}
.planstep .ptitle{min-width:0}
.planstep .psum{margin-left:auto;flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-muted,var(--muted));font-size:11px}`;

export { CSS_BENCH };
