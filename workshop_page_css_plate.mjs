// workshop_page_css_plate.mjs — the page's styles, part 1: colours and fonts, the lamp, the hero bulb, the instrument plate (tubes, LCD, rack, readout, knife switch)
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_PLATE = String.raw`<style>
/*__FONTS__*/
:root{--iron:#0f0d0b;--iron2:#16130f;--walnut:#15100C;--walnut2:#1E1610;--brass:#6E5535;--brass2:#8A6B3E;--brass3:#B9935A;--brass4:#D9B77A;--amber:#E8A644;--amber2:#F5C16C;--tung:#FFE2A0;--glow:rgba(232,166,68,.22);
--verdi:#5C9E8C;--verdi2:#86C2B0;--ember:#C95D42;--ember2:#F0A08A;--copper:#B87446;--ink:#F0E7D8;--muted:#AC9E88;--line:#2b241d;--line2:#3a3026;--paper:#1F1914;--obs:#0a0b0c;
--grain:repeating-linear-gradient(91deg,rgba(255,214,160,.016) 0 1px,transparent 1px 6px,rgba(0,0,0,.06) 6px 7px,transparent 7px 13px);
--mesh:linear-gradient(#0a0807 1.5px,transparent 1.5px),linear-gradient(90deg,#0a0807 1.5px,transparent 1.5px);
--serif:"Instrument Serif",Constantia,Georgia,serif;--sans:"Geist","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;--mono:"Geist Mono","Cascadia Mono","Cascadia Code",Consolas,ui-monospace,monospace;color-scheme:dark}
/* the lamp: one set of levels drives the bulb, its halo and the light on the bench */
body{--g:0;--h:0;--w:.05;--ph:120px;--kh:min(40vh,196px);--kw:calc(var(--kh)*.3225);--sw:clamp(292px,min(21vw,calc((100vh - 200px)*.62)),540px)}
body[data-lamp=idle]{--g:.1;--h:.26;--w:.3}
body[data-lamp=run]{--g:1;--h:1;--w:1}
body[data-lamp=lit]{--g:.7;--h:.7;--w:.72}
*{box-sizing:border-box;scrollbar-color:#4a3a28 transparent}
[hidden]{display:none!important}
html,body{height:100%}
body{margin:0;background:var(--iron);color:var(--ink);font:16px/1.65 var(--sans);display:flex;flex-direction:column;overflow:hidden;-webkit-font-smoothing:antialiased}
::selection{background:rgba(232,166,68,.32)}
button{font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
svg{flex:none}
.defs{position:absolute;width:0;height:0;overflow:hidden}

/* ---- the hero bulb: the dim and the lit painting, pixel on pixel, hung as a pendant; "screen" melts the black away ---- */
/* they are drawn inside the wood's own layer (see .wood), placed by the same four numbers as the halo's box: --PW wide, --H tall, --PR from the right, --PT from the top */
.pb{x:calc(100% - var(--PR) - var(--PW));y:var(--PT);width:var(--PW);height:var(--H);transform-box:fill-box;transform-origin:50% 50%;transform:scaleY(-1);mix-blend-mode:screen}
.pb.dim{opacity:.5;filter:saturate(.15) brightness(.8);transition:opacity .9s ease}
body[data-lamp=idle] .pb.dim,body[data-lamp=run] .pb.dim,body[data-lamp=lit] .pb.dim{opacity:1;filter:none}
.pb.lit{opacity:var(--g);transition:opacity .9s ease}
/* each bulb painting fills its box, stretched as before (the old <image preserveAspectRatio="none">) */
.pbi{display:block;width:100%;height:100%}
:where([data-theme=lab]) .pb.dim .pbi{background:url(/assets/bulb_dim.webp) 0 0/100% 100% no-repeat}
:where([data-theme=lab]) .pb.lit .pbi{background:url(/assets/bulb_lit.webp) 0 0/100% 100% no-repeat}
.psock{x:calc(100% - var(--PR) - var(--PW)*.597);y:var(--PT);width:calc(var(--PW)*.208);height:calc(var(--H)*.254)}
.halo{position:absolute;left:50%;top:55%;width:190%;aspect-ratio:1;margin:-95% 0 0 -95%;border-radius:50%;background:radial-gradient(circle,rgba(255,196,104,.3) 0,rgba(240,160,64,.13) 30%,rgba(232,150,60,.05) 50%,transparent 68%);opacity:var(--h);transition:opacity 1s ease;pointer-events:none}
body[data-lamp=run] .halo{animation:surge 2.6s ease-in-out infinite}
@keyframes surge{0%,100%{opacity:1}50%{opacity:.74}}

/* ---- the instrument plate: one wired bench rack ---- */
.plate{position:relative;z-index:6;flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px;min-height:var(--ph);padding:5px calc(var(--kw) + 30px) 7px 16px;background-color:#1d150e;background-image:linear-gradient(180deg,rgba(255,226,170,.05),transparent 30%,rgba(0,0,0,.28)),var(--grain);border-bottom:1px solid #070504;box-shadow:inset 0 -3px 0 -1px var(--brass),inset 0 -4px 0 -1px rgba(255,236,196,.14),inset 0 1px 0 rgba(255,226,170,.07),0 8px 22px rgba(0,0,0,.55)}
.rivet{position:absolute;width:5px;height:5px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#f0d49a,#6E5535 72%);box-shadow:0 1px 1px rgba(0,0,0,.7)}
.rivet.a{left:6px;top:6px}.rivet.b{right:6px;top:6px}.rivet.c{left:6px;bottom:8px}.rivet.d{right:6px;bottom:8px}
.iconbtn{display:inline-grid;place-items:center;width:36px;height:36px;border:1px solid var(--brass);border-radius:8px;background:linear-gradient(180deg,#261b12,#150f0a);color:var(--muted);box-shadow:inset 0 1px 0 rgba(255,226,170,.1),0 1px 0 #000}
.iconbtn:hover{color:var(--amber2);border-color:var(--brass3)}
.iconbtn svg{width:18px;height:18px}
.brand{max-width:min(24ch,30vw);overflow:hidden;text-overflow:ellipsis;padding:.1em 0 .14em;font:400 28px/1 var(--serif);color:var(--brass4);letter-spacing:.01em;text-shadow:0 -1px 0 rgba(0,0,0,.9),0 1px 0 rgba(255,236,196,.12);white-space:nowrap}
/* embossed label tape: glossy strip, raised white letters. Black by default; crimson and dark green by class */
.tape,.badge{position:relative;display:inline-block;flex:none;padding:.5em .75em .42em;border-radius:1.5px;font:700 10.5px/1 var(--mono);letter-spacing:.13em;text-transform:uppercase;white-space:nowrap;color:#F4EFE6;background:linear-gradient(180deg,rgba(255,255,255,.24),rgba(255,255,255,.05) 26%,transparent 56%,rgba(0,0,0,.28)),var(--tc,#161412);text-shadow:0 -1px 0 rgba(255,255,255,.5),0 1px 1px rgba(0,0,0,.75);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.55),inset 1px 0 0 rgba(255,255,255,.1),0 1px 2px rgba(0,0,0,.8),0 2px 5px rgba(0,0,0,.4);transition:background-color .3s}
.tape.crim,.tape.off,.badge.build{--tc:#8E1622}
.tape.on,.badge.inspect{--tc:#17432E}
/* the chassis: a recessed back plate that the instruments stand on, with the cable runs showing between them */
.chassis{position:relative;flex:1 1 0;min-width:0;align-self:stretch;display:flex;align-items:center;gap:11px;margin:1px 0 0;padding:0 11px;border-radius:7px;
  background-color:#0e0906;
  background-image:linear-gradient(180deg,#1c120a,#3a2a1b 45%,#17100a),linear-gradient(180deg,#C98A58,#7a4526),linear-gradient(180deg,#6b3a1f,#B87446),repeating-linear-gradient(90deg,#1b1815 0 2px,#060505 2px 4.5px),var(--mesh);
  background-size:100% 5px,100% 1.5px,100% 1.5px,100% 7px,5px 5px,5px 5px;background-position:0 calc(31% - 2px),0 calc(50% - 2px),0 calc(50% + 2px),0 calc(69% - 3px),0 0,0 0;background-repeat:no-repeat,no-repeat,no-repeat,no-repeat,repeat,repeat;
  box-shadow:inset 0 3px 9px rgba(0,0,0,.95),inset 0 0 0 1px rgba(0,0,0,.7),inset 0 -1px 0 rgba(255,226,170,.08),0 1px 0 rgba(255,226,170,.09)}
.chassis::after{content:"";position:absolute;left:100%;top:0;bottom:0;width:calc(var(--kw) + 22px);background-image:linear-gradient(180deg,#1c120a,#3a2a1b 45%,#17100a),linear-gradient(180deg,#C98A58,#7a4526),linear-gradient(180deg,#6b3a1f,#B87446),repeating-linear-gradient(90deg,#1b1815 0 2px,#060505 2px 4.5px);background-size:100% 5px,100% 1.5px,100% 1.5px,100% 7px;background-position:0 calc(31% - 2px),0 calc(50% - 2px),0 calc(50% + 2px),0 calc(69% - 3px);background-repeat:no-repeat;filter:drop-shadow(0 2px 2px rgba(0,0,0,.7));pointer-events:none}
.chassis>*{position:relative;z-index:1}
/* the loom: where there is room between the LCD and the rack, the same three runs sag and cross */
.loom{flex:1 1 14px;min-width:14px;align-self:stretch;margin:0 -11px;background:#0e0906;background-image:var(--mesh);background-size:5px 5px;box-shadow:inset 0 3px 9px rgba(0,0,0,.95)}
.loom svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 2px 1.5px rgba(0,0,0,.8))}
.loom path{vector-effect:non-scaling-stroke;stroke-linecap:butt}
.w-con{stroke:#060505;stroke-width:7}.w-rib{stroke:#24201c;stroke-width:7;stroke-dasharray:2 2.5}
.w-cl{stroke:#2a1c10;stroke-width:5}.w-br{stroke:#6a5236;stroke-width:5;stroke-dasharray:1.5 2.5;stroke-opacity:.75}
.w-cu{stroke-width:1.6}.w-cu.a{stroke:#C98A58}.w-cu.b{stroke:#8a4f2a}
/* six painted tubes: the unlit chassis underneath, the lit painting cut into six cells on top, each fading on its own */
.tubes{position:relative;flex:none;height:calc(var(--ph) - 28px);aspect-ratio:1661/734;border-radius:5px;overflow:hidden;box-shadow:0 0 0 1px #000,0 0 0 2px rgba(138,107,62,.75),0 1px 0 2px rgba(255,226,170,.14),0 4px 7px 2px rgba(0,0,0,.7)}
:where([data-theme=lab]) .tubes{background:#000 url(/assets/tubes_off.webp) center/100% 100% no-repeat}
.tube{position:absolute;top:0;bottom:0;left:calc(var(--i)*100%/6);width:calc(100%/6 + .5px);opacity:0;transition:opacity .6s}
:where([data-theme=lab]) .tube{background:url(/assets/tubes_lit.webp) calc(var(--i)*20%) 0/600% 100% no-repeat}
body[data-lamp=idle] .tube,body[data-lamp=lit] .tube,body[data-lamp=run] .tube{animation:twave 6.4s ease-in-out infinite alternate;animation-delay:calc((var(--i) - 5)*.55s)}
@keyframes twave{0%,36%{opacity:.06}62%{opacity:1}88%,100%{opacity:.06}}
body.running .tube{animation:none;opacity:.07}
body.running .tube.on{opacity:.92}
body.running .tube.now{animation:tnow .85s ease-in-out infinite}
@keyframes tnow{0%,100%{opacity:1}50%{opacity:.4}}
/* the LCD module: the painted board, and two lines of dark characters on its glass. The backlight dims when the Coder is away */
.lcd{flex:none;height:calc(var(--ph) - 40px);aspect-ratio:660/173;filter:drop-shadow(0 3px 4px rgba(0,0,0,.85))}
.lcdimg{position:absolute;inset:0}
:where([data-theme=lab]) .lcdimg{background:url(/assets/lcd_screen.png) center/100% 100% no-repeat}
.lcdglass{position:absolute;left:6.29%;top:22.46%;right:5.82%;bottom:22.75%;container-type:size;display:flex;flex-direction:column;justify-content:center;padding:0 3%;overflow:hidden;border-radius:2px;box-shadow:inset 0 0 7px rgba(0,0,0,.55)}
.lcdl{display:block;position:relative;z-index:1;font:600 min(calc(100cqw/var(--n,24)/.64),41cqh)/1.14 var(--mono);color:#172009;white-space:pre;overflow:hidden;text-shadow:.07em .07em 0 rgba(23,32,9,.2)}
.lcdglass::before{content:"";position:absolute;inset:0;z-index:2;background:rgba(5,8,3,.66);opacity:0;transition:opacity .7s;pointer-events:none}
.lcdglass::after{content:"";position:absolute;inset:0;z-index:2;background-image:linear-gradient(rgba(124,134,58,.3) 1px,transparent 1px),linear-gradient(90deg,rgba(124,134,58,.3) 1px,transparent 1px);background-size:2px 2px;pointer-events:none}
body[data-lamp=off] .lcdglass::before,body[data-lamp=boot] .lcdglass::before{opacity:1}
/* the three-glass rack: the liquid columns sit behind the painted rack, lined up inside its three glasses */
.rack{flex:none;height:calc(var(--ph) - 14px);aspect-ratio:1405/716;margin:0 6px;filter:drop-shadow(0 3px 4px rgba(0,0,0,.7))}
.rack::before{content:"";position:absolute;inset:-2px -7px -1px;border-radius:6px;background-color:#150e08;background-image:var(--mesh),radial-gradient(ellipse 80% 90% at 50% 100%,rgba(232,166,68,.24),transparent 75%);background-size:5px 5px,5px 5px,100% 100%;box-shadow:inset 0 2px 7px rgba(0,0,0,.9),inset 0 0 0 1px rgba(0,0,0,.6),0 1px 0 rgba(255,226,170,.09)}
.vslot{position:absolute;top:8.8%;height:65.1%;left:15.73%;width:16.01%}
#gpuVes .vslot:nth-child(2){left:42.63%;width:15.8%}
#gpuVes .vslot:nth-child(n+3){display:none}
#vesCtx{left:69.25%;width:15.52%}
.ves{position:absolute;inset:0;overflow:hidden;border-radius:2px 2px 46% 46%/1px 1px 7% 7%}
.ring{display:none}
.racksprite{position:absolute;inset:0;pointer-events:none}
:where([data-theme=lab]) .racksprite{background:url(/assets/vial_rack.png) center/100% 100% no-repeat}
.liq{position:absolute;inset:0;transform:translateY(calc(100% - var(--lvl,0%)));transition:transform 1s cubic-bezier(.2,.7,.2,1);background:linear-gradient(90deg,rgba(120,64,10,.42),transparent 30%,transparent 72%,rgba(120,64,10,.34)),linear-gradient(180deg,#FFEDB8 0 1.5px,#F7BC58 1.5px,#D99330 55%,#B8741E);box-shadow:0 0 14px rgba(232,166,68,.8)}
.vslot.hot .liq{background:linear-gradient(90deg,rgba(90,24,6,.42),transparent 30%,transparent 72%,rgba(90,24,6,.34)),linear-gradient(180deg,#FFC9B2 0 1.5px,#EE7A52 1.5px,#C85630 55%,#9E3B1D);box-shadow:0 0 14px rgba(201,93,66,.85)}
.vslot.idle .liq{background:linear-gradient(180deg,rgba(244,180,80,.62),rgba(232,166,68,.24));box-shadow:0 0 8px rgba(232,166,68,.35)}
.liq{overflow:hidden}
.men{position:absolute;left:-3px;right:-3px;top:-4.5px;height:9px;border-radius:50%;background:rgba(14,10,7,.94);box-shadow:0 1.2px 0 #FFF2C6,0 2.5px 2px rgba(255,236,180,.45)}
.bub{position:absolute;left:0;right:0;top:0;height:var(--lvl,0%)}
.bub i{position:absolute;top:0;width:7px;height:100%;background:radial-gradient(circle,rgba(255,250,228,.95) 0 1.2px,rgba(255,232,170,.5) 2px,transparent 2.9px) 50% 100%/7px 7px no-repeat;opacity:0;animation:rise 5.6s linear infinite}
.bub i:nth-child(1){left:8%}.bub i:nth-child(2){left:40%;animation-duration:7.4s;animation-delay:-2.6s}.bub i:nth-child(3){left:68%;animation-duration:6.3s;animation-delay:-4.4s}
@keyframes rise{0%{transform:translateY(6%);opacity:0}10%{opacity:.9}82%{opacity:.75}100%{transform:translateY(-100%);opacity:0}}
.vslot.agit .bub i,body.running .bub i{animation-duration:1.7s}
.vslot.agit .bub i:nth-child(2),body.running .bub i:nth-child(2){animation-duration:2.1s}
.vslot.agit .bub i:nth-child(3),body.running .bub i:nth-child(3){animation-duration:1.4s}
.vslot.agit .men,body.running .men{animation:churn 1.1s ease-in-out infinite}
@keyframes churn{0%,100%{transform:translate(0,0) scaleY(1)}25%{transform:translate(-1.2px,.6px) scaleY(1.35)}60%{transform:translate(1px,-.3px) scaleY(.75)}80%{transform:translate(-.4px,.4px) scaleY(1.2)}}
.vslot.idle .bub,.vslot.idle .men,body[data-lamp=off] .bub{display:none}
body[data-lamp=off] .liq{opacity:.42;box-shadow:none}
#gpuVes .vslot:nth-child(1) .liq{background:linear-gradient(90deg,rgba(95,12,8,.46),transparent 30%,transparent 72%,rgba(95,12,8,.38)),linear-gradient(180deg,#FFC6BA 0 1.5px,#FF5A3D 1.5px,#D62B1E 55%,#8F150E);box-shadow:0 0 14px rgba(255,59,40,.85)}
#gpuVes .vslot:nth-child(1) .men{box-shadow:0 1.2px 0 #FFD4C9,0 2.5px 2px rgba(255,90,61,.5)}
#gpuVes .vslot:nth-child(1) .bub i{background:radial-gradient(circle,rgba(255,236,230,.95) 0 1.2px,rgba(255,130,105,.55) 2px,transparent 2.9px) 50% 100%/7px 7px no-repeat}
#gpuVes .vslot:nth-child(2) .liq{background:linear-gradient(90deg,rgba(10,68,26,.46),transparent 30%,transparent 72%,rgba(10,68,26,.38)),linear-gradient(180deg,#D2FFDC 0 1.5px,#4DFF77 1.5px,#1EB84A 55%,#0E6E29);box-shadow:0 0 14px rgba(61,255,104,.8)}
#gpuVes .vslot:nth-child(2) .men{box-shadow:0 1.2px 0 #D8FFE1,0 2.5px 2px rgba(61,255,104,.5)}
#gpuVes .vslot:nth-child(2) .bub i{background:radial-gradient(circle,rgba(235,255,240,.95) 0 1.2px,rgba(110,255,150,.55) 2px,transparent 2.9px) 50% 100%/7px 7px no-repeat}
#vesCtx .liq{background:linear-gradient(90deg,rgba(110,72,8,.42),transparent 30%,transparent 72%,rgba(110,72,8,.34)),linear-gradient(180deg,#FFF5C2 0 1.5px,#FFD24A 1.5px,#E09E1F 55%,#A66A0D);box-shadow:0 0 14px rgba(255,184,46,.85)}
#vesCtx.idle .liq{background:linear-gradient(180deg,rgba(255,210,74,.62),rgba(232,166,46,.24));box-shadow:0 0 8px rgba(255,184,46,.35)}
body[data-lamp=off] #rack .liq{opacity:.42;box-shadow:none}
.liq{transition:transform 1s cubic-bezier(.2,.7,.2,1),opacity .5s}
/* the readout: the painted housing, three rows of five windows. In each row: the row's name, how full it is (%), the
   reading, its ceiling and what is left, as seven-segment digits with their unlit segments faint behind. Amber, turning ember
   when a card or the context runs hot; dark when the Coder is away. It is taller than the plate and hangs over the thread bar */
.ro{flex:none;align-self:flex-start;height:var(--roh);aspect-ratio:1404.0/851.0;margin:3px 0 calc(var(--ph) - 18px - var(--roh));filter:drop-shadow(0 6px 7px rgba(0,0,0,.85))}
.roimg{position:absolute;inset:0}
:where([data-theme=lab]) .roimg{background:url(/assets/readout_panel.webp) center/100% 100% no-repeat}
.rorow{display:contents}
.rw{position:absolute;display:flex;align-items:center;justify-content:center;gap:.1em;overflow:hidden;font-size:calc(var(--roh)*.106);box-shadow:inset 0 .12em .3em rgba(0,0,0,.8)}
.rname{position:absolute;display:none;place-items:center;overflow:hidden;font:700 calc(var(--roh)*.034)/1 var(--mono);letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;color:#EDE8DD;text-shadow:0 -1px 0 rgba(255,255,255,.35),0 1px 1px rgba(0,0,0,.8)}
#gpuRows .rorow:nth-child(1) .w1{left:6.31%;top:11.73%;width:17.29%;height:11.09%}#gpuRows .rorow:nth-child(1) .w2{left:26.97%;top:11.85%;width:10.24%;height:10.97%}#gpuRows .rorow:nth-child(1) .w3{left:41.71%;top:11.73%;width:21.28%;height:11.09%}#gpuRows .rorow:nth-child(1) .w4{left:68.99%;top:11.61%;width:10.45%;height:11.33%}#gpuRows .rorow:nth-child(1) .w5{left:83.38%;top:11.73%;width:10.24%;height:11.21%}#gpuRows .rorow:nth-child(2) .w1{left:5.81%;top:43.81%;width:17.36%;height:11.21%}#gpuRows .rorow:nth-child(2) .w2{left:26.4%;top:43.93%;width:10.38%;height:11.09%}#gpuRows .rorow:nth-child(2) .w3{left:41.35%;top:43.93%;width:21.56%;height:11.09%}#gpuRows .rorow:nth-child(2) .w4{left:68.85%;top:43.93%;width:10.88%;height:11.21%}#gpuRows .rorow:nth-child(2) .w5{left:83.31%;top:43.81%;width:10.52%;height:11.33%}#ctxRow .w1{left:6.03%;top:75.89%;width:16.44%;height:12.15%}#ctxRow .w2{left:25.97%;top:75.89%;width:9.74%;height:12.15%}#ctxRow .w3{left:40.64%;top:76.01%;width:21.92%;height:12.03%}#ctxRow .w4{left:68.63%;top:75.89%;width:10.81%;height:12.15%}#ctxRow .w5{left:83.38%;top:75.89%;width:10.17%;height:12.15%}#gpuRows .rorow:nth-child(1) .rname{left:32.83%;top:26.44%;width:34.76%;height:4.58%}#gpuRows .rorow:nth-child(2) .rname{left:34.26%;top:58.75%;width:29.63%;height:4.35%}#ctxRow .rname{left:29.42%;top:91.77%;width:40.38%;height:4.58%}#gpuRows .rorow:nth-child(n+3){display:none}
.segs{flex:none;display:inline-flex;align-items:center;gap:.07em;height:.66em;color:#FFB548;filter:drop-shadow(0 0 2.5px rgba(255,150,40,.85))}
.d7{flex:none;height:100%;aspect-ratio:14/20;overflow:visible;transform:skewX(-5deg)}
.d7>*{fill:currentColor;opacity:.1;transition:opacity .12s}
.d7:is([data-c="0"],[data-c="2"],[data-c="3"],[data-c="5"],[data-c="6"],[data-c="7"],[data-c="8"],[data-c="9"],[data-c="E"]) .sa,.d7:is([data-c="0"],[data-c="1"],[data-c="2"],[data-c="3"],[data-c="4"],[data-c="7"],[data-c="8"],[data-c="9"],[data-c="d"]) .sb,.d7:is([data-c="0"],[data-c="1"],[data-c="3"],[data-c="4"],[data-c="5"],[data-c="6"],[data-c="7"],[data-c="8"],[data-c="9"],[data-c="d"]) .sc,.d7:is([data-c="0"],[data-c="2"],[data-c="3"],[data-c="5"],[data-c="6"],[data-c="8"],[data-c="9"],[data-c="d"],[data-c="L"],[data-c="E"]) .sd,.d7:is([data-c="0"],[data-c="2"],[data-c="6"],[data-c="8"],[data-c="d"],[data-c="L"],[data-c="E"],[data-c="I"]) .se,.d7:is([data-c="0"],[data-c="4"],[data-c="5"],[data-c="6"],[data-c="8"],[data-c="9"],[data-c="L"],[data-c="E"],[data-c="I"]) .sf,.d7:is([data-c="2"],[data-c="3"],[data-c="4"],[data-c="5"],[data-c="6"],[data-c="8"],[data-c="9"],[data-c="d"],[data-c="E"],[data-c="-"]) .sg,.d7.dp .sp{opacity:1}
.rw .u,.rw .lg{flex:none;font:700 .82em/1 var(--mono);font-style:normal;letter-spacing:.02em;color:#FFB548;opacity:.9;text-shadow:0 0 5px rgba(255,150,40,.8)}
:where(#gpuRows .rorow:nth-child(1)) .segs{color:#ff3b28;filter:drop-shadow(0 0 2.5px rgba(255,59,40,.85))}
:where(#gpuRows .rorow:nth-child(1)) .rw .u,:where(#gpuRows .rorow:nth-child(1)) .rw .lg{color:#ff3b28;text-shadow:0 0 5px rgba(255,59,40,.8)}
:where(#gpuRows .rorow:nth-child(2)) .segs{color:#3dff68;filter:drop-shadow(0 0 2.5px rgba(61,255,104,.85))}
:where(#gpuRows .rorow:nth-child(2)) .rw .u,:where(#gpuRows .rorow:nth-child(2)) .rw .lg{color:#3dff68;text-shadow:0 0 5px rgba(61,255,104,.8)}
:where(#ctxRow) .segs{color:#ffb82e;filter:drop-shadow(0 0 2.5px rgba(255,184,46,.85))}
:where(#ctxRow) .rw .u,:where(#ctxRow) .rw .lg{color:#ffb82e;text-shadow:0 0 5px rgba(255,184,46,.8)}
.rw .lg{font-size:.54em;letter-spacing:.03em;white-space:nowrap}
:where(#gpuRows .rorow:nth-child(1)).hot .segs{color:#ff533d;filter:drop-shadow(0 0 3.5px rgba(255,59,40,1))}
:where(#gpuRows .rorow:nth-child(1)).hot .u,:where(#gpuRows .rorow:nth-child(1)).hot .lg{color:#ff533d;text-shadow:0 0 6px rgba(255,59,40,.95)}
:where(#gpuRows .rorow:nth-child(2)).hot .segs{color:#5aff82;filter:drop-shadow(0 0 3.5px rgba(61,255,104,1))}
:where(#gpuRows .rorow:nth-child(2)).hot .u,:where(#gpuRows .rorow:nth-child(2)).hot .lg{color:#5aff82;text-shadow:0 0 6px rgba(61,255,104,.95)}
:where(#ctxRow).hot .segs{color:#ffc94d;filter:drop-shadow(0 0 3.5px rgba(255,184,46,1))}
:where(#ctxRow).hot .u,:where(#ctxRow).hot .lg{color:#ffc94d;text-shadow:0 0 6px rgba(255,184,46,.95)}
body[data-lamp=off] .ro .d7>*,body[data-lamp=boot] .ro .d7>*{opacity:.07}
body[data-lamp=off] .ro .u,body[data-lamp=boot] .ro .u,body[data-lamp=off] .ro .lg,body[data-lamp=boot] .ro .lg{opacity:.12;text-shadow:none}
body[data-lamp=off] .ro .segs,body[data-lamp=boot] .ro .segs{filter:none}
/* Stop brain: the painted knife switch, live and cut, one over the other on the same board. It hangs from the top-right
   corner over the edge of the bench, with its name on a crimson tape strip underneath */
.breaker{position:absolute;z-index:3;top:4px;right:12px;width:var(--kw);border:0;background:none;padding:0;color:var(--ink)}
.breaker:disabled{cursor:default}
.ks{display:block;position:relative;width:var(--kw);height:var(--kh);filter:drop-shadow(0 7px 9px rgba(0,0,0,.85));transition:transform .16s cubic-bezier(.3,1.8,.5,1)}
.kimg{position:absolute;inset:0;background:center/100% 100% no-repeat}   /* no crossfade (Dec 5, 2026): the blade is up or down, never half of each */
:where([data-theme=lab]) .kimg.on{background-image:url(/assets/knife_on.png)}
.kimg.off{opacity:0}
:where([data-theme=lab]) .kimg.off{background-image:url(/assets/knife_off.png)}
.breaker.thrown .kimg.on,body[data-lamp=off] .breaker:not(.armed) .kimg.on{opacity:0}
.breaker.thrown .kimg.off,body[data-lamp=off] .breaker:not(.armed) .kimg.off{opacity:1}
.breaker.thrown .ks{transform:translateY(3px)}
.kglow{position:absolute;inset:-6% -40%;border-radius:50%;background:radial-gradient(ellipse,rgba(240,84,48,.6),rgba(240,84,48,.2) 45%,transparent 70%);opacity:0}
.breaker.armed .ks{transform:translateY(5px) rotate(-1.2deg)}
.breaker.armed .kglow{animation:hum .7s ease-in-out infinite}
.breaker .bv{position:absolute;right:-8px;top:calc(var(--kh) + 7px);min-width:100%;text-align:center;font-size:clamp(8.5px,calc(var(--kw)*.105),13.5px);letter-spacing:.1em;transform:rotate(-1deg)}
/* in the Lab the tape stays inside the knife switch's own column (right-aligned under the wooden block, never out over
   the bulb): at most the block's width, wrapped onto two even lines ("STOP BRAIN / CLICK TWICE", "CLICK AGAIN / TO CUT"), the type sized to the block */
:where([data-theme=lab]) .breaker .bv{right:0;min-width:0;width:max-content;max-width:var(--kw);box-sizing:border-box;padding:.45em .55em .4em;font-size:clamp(6.5px,calc(var(--kw)*.095),13px);letter-spacing:.06em;white-space:normal;text-wrap:balance;line-height:1.2;text-align:center}
.breaker:hover .bv{--tc:#A81B29}
.breaker.armed .bv{--tc:#C22030;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.55),0 1px 2px rgba(0,0,0,.8),0 0 14px rgba(240,84,48,.7)}
body[data-lamp=off] .breaker:not(.armed) .bv{--tc:#3a1216;color:#d9cdbb}
body[data-lamp=off] .breaker:not(.armed) .bv::before{content:"";display:inline-block;width:.6em;height:.6em;margin-right:.6em;border-radius:50%;background:var(--amber);box-shadow:0 0 6px 1px rgba(232,166,68,.8);animation:hum 3.4s ease-in-out infinite}
@keyframes hum{0%,100%{opacity:.35}50%{opacity:1}}
/* Day 3B: two narrow stacks on the left give the wire loom its room: the Settings gear above the thread-list button,
   and the SANDBOX tape under the workspace name (the clean looks lay both out in a row, see workshop_themes.mjs) */
.lstack{flex:none;display:inline-flex;flex-direction:column;align-items:center;gap:6px}
.lstack .iconbtn{width:34px;height:32px}
.tblock{flex:none;display:inline-flex;flex-direction:column;align-items:flex-start;gap:7px;min-width:0}
.pro{display:none}
/* Brain Profiles (Dec 5, 2026): the LCD is also a button. Same size, same place; a small seven-segment-ink ▾ just inside the
   right edge of its glass, faint at rest and clearer on hover or focus. While a swap runs the glass breathes softly and the
   knife switch is held; reduced motion keeps it still and dimmed */
.lcd{cursor:pointer}
.lcd:focus-visible{outline:2px solid var(--amber);outline-offset:3px;border-radius:4px}
.lcdchev{position:absolute;z-index:3;top:50%;right:calc(5.82% + 2px);width:9px;height:10px;margin-top:-5px;font:700 9px/10px var(--mono);font-style:normal;text-align:center;color:#172009;opacity:.3;transition:opacity .2s;pointer-events:none}
.lcdchev::before{content:"\25BE"}
.lcd:hover .lcdchev,.lcd:focus-visible .lcdchev,.lcd[aria-expanded=true] .lcdchev{opacity:.8}
body:is([data-lamp=off],[data-lamp=boot]) .lcdchev{color:var(--muted)}
:root:not([data-theme=lab]) .lcdchev{right:2px;color:var(--c-muted);opacity:.55}
:root:not([data-theme=lab]) .lcd:is(:hover,:focus-visible,[aria-expanded=true]) .lcdchev{color:var(--c-text);opacity:1}
:root:not([data-theme=lab]) .lcd:focus-visible{outline-color:var(--c-accent)}
.lcd.swapping{cursor:progress}
.lcd.swapping .lcdchev{opacity:0}
/* held, never faded (Dec 5, 2026 fix): thrown, cut, disabled or busy swapping, the knife switch — the painted blade (knife_off
   when thrown), its housing and its tape — stays fully opaque; the cursor says it is busy, and the LCD's warming backlight says
   a swap is under way */
#stopBrain,#stopBrain:disabled,#stopBrain.thrown,#stopBrain.swapping,#stopBrain:is(:disabled,.thrown,.swapping) .ks,#stopBrain:is(:disabled,.thrown,.swapping) .bv{opacity:1}
#stopBrain:disabled{cursor:default}
#stopBrain.swapping{cursor:progress}
/* the staged swap: a profile picked in the LCD's list arms the knife switch for a swap — an amber tape ("Swap to Q4 — throw
   switch"), the blade eased a touch, a faint still glow. Throwing it shows the painted cut blade (.thrown, knife_off) a little
   lower while the Lead swaps, then the live blade again. Nothing flashes; reduced motion drops the movement */
.breaker.swap-armed .ks{transform:translateY(2px)}
body .breaker.swap-armed:not(.armed) .bv{--tc:#a86c14;color:#FFF6E6;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.55),0 1px 2px rgba(0,0,0,.8),0 0 0 1px rgba(255,200,120,.6),0 0 14px rgba(255,176,70,.85)}
.breaker.swap-armed .kglow{inset:-16% -80%;opacity:.35;background:radial-gradient(ellipse,rgba(255,196,96,.95),rgba(244,160,60,.6) 36%,rgba(232,140,50,.22) 58%,transparent 74%)}
.breaker.swapping.thrown .ks{transform:translateY(4px)}
:root:not([data-theme=lab]) body .breaker.breaker.swap-armed:not(.armed) .bv{font-size:12.5px;color:var(--c-accent);border-color:var(--c-accent)}
:root:not([data-theme=lab]) body[data-lamp=off] .breaker.swap-armed:not(.armed) .bv::after{content:none}
@media (prefers-reduced-motion:reduce){.breaker .ks,.breaker .kimg{transition:none}}
/* switch feedback (Dec 5, 2026): the LCD and the switch say what is going on, where the eye already is. One layer over the
   LCD's glass (.lcd::after): a steady amber edge while a swap is staged (.staged), a slow breathing warm backlight while a
   brain is on its way (.warming: a swap running, the brain loading or booting). The switch armed for a swap breathes a warm
   amber glow — in the Lab the glow behind the blade over a still amber drop-shadow, in the clean looks a soft ring round the
   button (their no-animation rule is lifted for these two pulses only). Only opacity moves; reduced motion keeps each
   highlight steady and still */
.lcd::after{content:"";position:absolute;z-index:2;left:6.29%;top:22.46%;right:5.82%;bottom:22.75%;border-radius:2px;opacity:0;pointer-events:none;transition:opacity .4s;box-shadow:inset 0 0 10px 2px rgba(255,214,140,.5),0 0 9px 1px rgba(255,196,104,.4)}
.lcd.staged::after{opacity:.9;box-shadow:inset 0 0 0 1px rgba(232,166,68,.75),inset 0 0 12px 2px rgba(232,166,68,.42),0 0 10px 1px rgba(232,166,68,.5)}
.lcd.warming::after{animation:lcdWarm 2s ease-in-out infinite}
@keyframes lcdWarm{0%,100%{opacity:.15}50%{opacity:.85}}
:root:not([data-theme=lab]) .lcd::after{inset:0;border-radius:7px;box-shadow:0 0 0 1px var(--c-accent),0 0 12px color-mix(in srgb,var(--c-accent) 45%,transparent)}
:root:not([data-theme=lab]) .lcd.warming::after{animation:lcdWarm 2s ease-in-out infinite!important}
.breaker.swap-armed .ks{filter:drop-shadow(0 7px 9px rgba(0,0,0,.85)) drop-shadow(0 0 10px rgba(255,180,80,.8))}
.breaker.swap-armed .kglow{animation:swapGlow 1.6s ease-in-out infinite}
@keyframes swapGlow{0%,100%{opacity:.35}50%{opacity:1}}
:root:not([data-theme=lab]) .breaker.swap-armed{position:relative}
:root:not([data-theme=lab]) .breaker.swap-armed::after{content:"";position:absolute;inset:-4px;border-radius:11px;box-shadow:0 0 0 2px var(--c-accent),0 0 18px 4px color-mix(in srgb,var(--c-accent) 65%,transparent);pointer-events:none;animation:swapGlow 1.6s ease-in-out infinite!important}
@media (prefers-reduced-motion:reduce){.lcd.warming::after{animation:none;opacity:.5}.breaker.swap-armed .kglow{animation:none;opacity:.85}:root:not([data-theme=lab]) .lcd.warming::after{animation:none!important;opacity:.7}:root:not([data-theme=lab]) .breaker.swap-armed::after{animation:none!important;opacity:.9}}
`;

export { CSS_PLATE };
