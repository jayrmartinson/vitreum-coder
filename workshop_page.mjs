// workshop_page.mjs — 9. the page: one inline HTML file put together from its parts. The parts join with "\n" in this order;
// the self-test checks the whole page (no outside addresses, one inline script, every element the script looks up exists).
import { CSS_PLATE } from "./workshop_page_css_plate.mjs";
import { CSS_SHELF } from "./workshop_page_css_shelf.mjs";
import { CSS_BENCH } from "./workshop_page_css_bench.mjs";
import { CSS_COMPOSER } from "./workshop_page_css_composer.mjs";
import { CSS_THEMES, THEME_IDS } from "./workshop_themes.mjs";
import { CSS_DIALOGS } from "./workshop_page_css_dialogs.mjs";
import { PAGE_DIALOGS } from "./workshop_page_dialogs.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";
import { SCRIPT_PALETTE } from "./workshop_page_script_palette.mjs";
import { PAL, SCRIPT_PALETTE_KIT } from "./workshop_palette.mjs";
import { SCRIPT_ADVANCED } from "./workshop_page_script_advanced.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";
import { SCRIPT_WIZARD_MODELS } from "./workshop_page_script_wizard_models.mjs";
import { SCRIPT_WIZARD_GUIDE } from "./workshop_page_script_wizard_guide.mjs";
import { SCRIPT_WIZARD_STEPS } from "./workshop_page_script_wizard_steps.mjs";
import { SCRIPT_CORE } from "./workshop_page_script_core.mjs";
import { SCRIPT_SHELF } from "./workshop_page_script_shelf.mjs";
import { SCRIPT_MEMORY } from "./workshop_page_script_memory.mjs";
import { SCRIPT_DIFF } from "./workshop_page_script_diff.mjs";     // visual diff cards (Pass B), before the deck that uses them
import { SCRIPT_DECK } from "./workshop_page_script_deck.mjs";
import { SCRIPT_BRAIN } from "./workshop_page_script_brain.mjs";
import { PROJECTS_MARKUP, SCRIPT_PROJECTS } from "./workshop_page_script_projects.mjs";   // Multi-Project Workspaces (Dec 7, 2026)
import { CSS_PROJECTS } from "./workshop_page_css_projects.mjs";
import { SCRIPT_MODELS } from "./workshop_page_script_models.mjs";            // Settings → General → Coder Models (Dec 7, 2026)
import { CSS_MODELS } from "./workshop_page_css_models.mjs";
import { SCRIPT_MODAL } from "./workshop_page_script_modal.mjs";              // vConfirm / vPrompt / vAlert (Dec 8, 2026)
import { CSS_MODAL } from "./workshop_page_css_modal.mjs";
import { CSS_PREVIEW } from "./workshop_page_css_preview.mjs";              // Collapsible Live Preview Drawer (v1.2, Dec 11, 2026)
import { SCRIPT_PREVIEW } from "./workshop_page_script_preview.mjs";        // Collapsible Live Preview Drawer (v1.2, Dec 11, 2026)
import { CSS_GPU_POP } from "./workshop_page_css_gpu_pop.mjs";              // GPU & VRAM Process Inspector Popover (v1.2, Dec 11, 2026)
import { SCRIPT_GPU_POP } from "./workshop_page_script_gpu_pop.mjs";        // GPU & VRAM Process Inspector Popover (v1.2, Dec 11, 2026)

// ======================================================================================================================
// 9. THE PAGE
// ======================================================================================================================
const PAGE_HEAD = String.raw`<!doctype html><html lang="en" data-theme="__THEME__" data-skin="__SKIN__" data-vdiff="__VDIFF__"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>__WORKSPACE_NAME__ · __APP_NAME__</title>`;

// the page's markup (between the styles and the script)
const PAGE_MARKUP = String.raw`</style><style id="palCss">/*__PALETTE__*/</style><style id="skinCss">/*__SKIN_CSS__*/</style></head><body class="fresh" data-lamp="boot">
<div class="blackout" aria-hidden="true"></div>
<div class="tcard" id="tcard" role="group" aria-label="Thread"></div>
<div class="lib" id="lib" role="dialog" aria-modal="true" aria-labelledby="libTitle" hidden>
  <div class="libpanel">
    <header class="libhead"><h2 id="libTitle" data-i18n="lib.title">Workshop Library</h2><span class="libproj"><select id="libProjSelect" aria-label="Project" data-i18n-aria="lib.project"></select><button type="button" id="libNewProj" data-i18n="lib.newProj">+ New Project</button><button type="button" id="libRenProj" disabled data-i18n="shelf.rename">Rename</button><button type="button" id="libRemProj" disabled data-i18n="lib.remProj">Remove…</button><span class="libprojmsg" id="libProjMsg" role="status"></span></span><input id="libSearch" type="search" placeholder="Search every thread" aria-label="Search every thread" data-i18n-ph="lib.search" data-i18n-aria="lib.search"><div class="libtabs" id="libTabs" role="group" aria-label="Show"><button type="button" data-f="all" aria-pressed="true" data-i18n="lib.all">All</button><button type="button" data-f="pinned" aria-pressed="false" data-i18n="lib.pinned">Pinned</button><button type="button" data-f="marked" aria-pressed="false" data-i18n="lib.marked">Bookmarked</button></div><button type="button" class="libx" id="libClose" aria-label="Close the Library" data-i18n-aria="lib.close">×</button></header>
    <div class="liblist" id="libList"></div>
    <footer class="libfoot"><span data-i18n="lib.keptIn">Kept in</span><span class="libpath" id="libPath"></span><button type="button" id="libCopy" data-i18n="lib.copyPath">Copy path</button><span class="grow2"></span><span id="libShown"></span></footer>
  </div>
</div>
<div class="lib deck" id="deck" role="dialog" aria-modal="true" aria-labelledby="deckTitle" hidden>
  <div class="libpanel deckpanel">
    <header class="libhead"><h2 id="deckTitle" data-i18n="deck.title">Prompt cards</h2><span class="decksub" data-i18n="deck.sub">Click a card to put its words in the message box. They are saved on this PC.</span><span class="decksub decknote" id="deckMsg" role="status"></span><button type="button" class="libx" id="deckClose" aria-label="Close the card deck" data-i18n-aria="deck.close">×</button></header>
    <div class="deckgrid" id="deckList"></div>
    <div class="deckedit" id="deckEdit" hidden>
      <input id="deckT" maxlength="60" placeholder="Card title" aria-label="Card title" data-i18n-ph="deck.cardTitle" data-i18n-aria="deck.cardTitle">
      <textarea id="deckX" rows="3" maxlength="4000" placeholder="What the card says to the Coder" aria-label="Card text" data-i18n-ph="deck.cardTextPh" data-i18n-aria="deck.cardText"></textarea>
      <div class="deckbtns"><button type="button" id="deckSave" class="primary" data-i18n="deck.save">Save card</button><button type="button" id="deckCancel" data-i18n="deck.cancel">Cancel</button><span id="deckNote" role="status"></span></div>
    </div>
  </div>
</div>
<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="gSock" x1="0" x2="1"><stop offset="0" stop-color="#030202"></stop><stop offset=".36" stop-color="#1b1511"></stop><stop offset=".7" stop-color="#0d0a07"></stop><stop offset="1" stop-color="#020101"></stop></linearGradient>
  <linearGradient id="gBronze" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="34" y2="34"><stop offset="0" stop-color="#D2AE6E"></stop><stop offset=".3" stop-color="#8a6c3e"></stop><stop offset=".7" stop-color="#5a4426"></stop><stop offset="1" stop-color="#3d2e19"></stop></linearGradient>
  <radialGradient id="gWashA" cx=".88" cy=".02" r=".34" gradientTransform="translate(0 .02) scale(1 1.35) translate(0 -.02)"><stop offset="0" stop-color="#FFD68C" stop-opacity=".34"></stop><stop offset=".72" stop-color="#FFD68C" stop-opacity="0"></stop></radialGradient>
  <radialGradient id="gWashB" cx=".86" cy="-.08" r=".96" gradientTransform="translate(0 -.08) scale(1 1.3) translate(0 .08)"><stop offset="0" stop-color="#FFC470" stop-opacity=".32"></stop><stop offset=".34" stop-color="#EC9C42" stop-opacity=".19"></stop><stop offset=".6" stop-color="#CE7C30" stop-opacity=".09"></stop><stop offset=".84" stop-color="#CE7C30" stop-opacity="0"></stop></radialGradient>
  <linearGradient id="gWashC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFBA68" stop-opacity=".08"></stop><stop offset=".75" stop-color="#FFBA68" stop-opacity=".03"></stop></linearGradient>
  <radialGradient id="gVig" cx=".62" cy=".3" r="1.05" gradientTransform="translate(0 .3) scale(1 .905) translate(0 -.3)"><stop offset=".38" stop-color="#000" stop-opacity="0"></stop><stop offset=".72" stop-color="#000" stop-opacity=".34"></stop><stop offset="1" stop-color="#000" stop-opacity=".72"></stop></radialGradient>
  <linearGradient id="gEave" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".5"></stop><stop offset="1" stop-color="#000" stop-opacity="0"></stop></linearGradient>
  <filter id="fWalnut" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".15 .0036" numOctaves="4" seed="5" stitchTiles="stitch" result="n"></feTurbulence><feColorMatrix in="n" type="matrix" values="1.1 0 0 0 -.1  1.1 0 0 0 -.1  1.1 0 0 0 -.1  0 0 0 0 1" result="g"></feColorMatrix><feBlend in="g" in2="SourceGraphic" mode="soft-light"></feBlend></filter>
  <filter id="fPaper" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".9 .7" numOctaves="2" seed="3" stitchTiles="stitch"></feTurbulence><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 .92  0 0 0 0 .78  .3 0 0 0 -.115"></feColorMatrix></filter>
  <pattern id="pWalnut" width="292" height="860" patternUnits="userSpaceOnUse"><rect width="292" height="860" fill="#1b130c" filter="url(#fWalnut)"></rect></pattern>
  <pattern id="pPaper" width="260" height="260" patternUnits="userSpaceOnUse"><rect width="260" height="260" filter="url(#fPaper)"></rect></pattern>
  <symbol id="sCorner" viewBox="0 0 40 40"><g fill="url(#gBronze)"><path d="M0 0H18V8.5A9.5 9.5 0 0 0 8.5 18H0Z"></path><rect width="38" height="7.5" rx="1"></rect><rect width="7.5" height="38" rx="1"></rect><circle cx="23.5" cy="7.8" r="5.6"></circle><circle cx="34" cy="7.2" r="4.8"></circle><circle cx="7.8" cy="23.5" r="5.6"></circle><circle cx="7.2" cy="34" r="4.8"></circle></g><path d="M.7 37V.7H37" stroke="#FFF0C4" stroke-opacity=".55" stroke-width="1" fill="none"></path><path d="M18.2 8.7a9.5 9.5 0 0 0-9.5 9.5" stroke="#150e06" stroke-opacity=".7" stroke-width="1" fill="none"></path><g fill="#1d1408"><circle cx="5.5" cy="5.5" r="1.7"></circle><circle cx="23.5" cy="7" r="1.3"></circle><circle cx="34" cy="6.5" r="1.2"></circle><circle cx="7" cy="23.5" r="1.3"></circle><circle cx="6.5" cy="34" r="1.2"></circle></g><g fill="#FFF0C4" fill-opacity=".6"><circle cx="5.1" cy="5.1" r=".6"></circle><circle cx="23.2" cy="6.7" r=".45"></circle><circle cx="6.7" cy="23.2" r=".45"></circle></g></symbol>
  <pattern id="pTick" width="10" height="7" patternUnits="userSpaceOnUse"><path d="M.5 0V4M5.5 0V2.2" stroke="currentColor" stroke-width="1" fill="none"></path></pattern>
  <pattern id="pTickV" width="7" height="10" patternUnits="userSpaceOnUse"><path d="M0 .5H4M0 5.5H2.2" stroke="currentColor" stroke-width="1" fill="none"></path></pattern>
  <symbol id="sHex" viewBox="0 0 10 10"><path d="M5 .4 9 2.7V7.3L5 9.6 1 7.3V2.7Z" fill="#3b3a38" stroke="#050505" stroke-width=".7"></path><path d="M5 .9 8.5 2.9 5 5 1.5 2.9Z" fill="#8b8a86" fill-opacity=".8"></path><circle cx="5" cy="5" r="1.6" fill="#15140f"></circle></symbol>
</defs></svg>
<header class="plate">
  <i class="hum" aria-hidden="true"></i><span class="rivet a"></span><span class="rivet b"></span><span class="rivet c"></span><span class="rivet d"></span>
  <span class="lstack"><button id="setBtn" type="button" class="iconbtn" aria-label="Settings" title="Settings" aria-haspopup="dialog" data-i18n-aria="set.open" data-i18n-title="set.open"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg></button>
    <button id="sideBtn" type="button" class="iconbtn" aria-label="Hide the thread list" aria-expanded="true" title="Hide / show the thread list" data-i18n-title="header.sideToggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path></svg></button></span>
  <span class="tblock"><span class="brand" title="__WORKSPACE_NAME__">__WORKSPACE_NAME__</span>
    <span id="sbBadge" class="tape" title="Test sandbox" data-i18n-title="header.sandbox">SANDBOX …</span><span id="projBadge" class="tape projpill" role="button" tabindex="0" aria-haspopup="listbox" aria-expanded="false" aria-controls="projPop" title="Project" hidden><span class="projname" id="projName">Project</span><i class="projchev" aria-hidden="true">▾</i></span><span id="hBadge" class="tape ext" hidden></span></span>
  <div class="chassis" id="lamp">
    <span class="tubes" id="tubes" aria-hidden="true"><i class="tube" style="--i:0"></i><i class="tube" style="--i:1"></i><i class="tube" style="--i:2"></i><i class="tube" style="--i:3"></i><i class="tube" style="--i:4"></i><i class="tube" style="--i:5"></i></span>
    <div class="lcd" id="lcd" role="button" tabindex="0" aria-haspopup="listbox" aria-expanded="false" aria-controls="brainPop" aria-label="Coder"><i class="lcdimg"></i><div class="lcdglass"><span class="lcdl" id="lcd1" data-i18n="lcd.line">CODER</span><span class="lcdl" id="model">checking...</span></div><i class="lcdchev" aria-hidden="true"></i></div>
    <span class="loom" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><g fill="none" vector-effect="non-scaling-stroke">
      <path class="w-con" d="M0 69 C28 84 70 82 100 69"></path><path class="w-rib" d="M0 69 C28 84 70 82 100 69"></path>
      <path class="w-cu a" d="M0 50 C14 40 24 60 38 50 S62 40 76 50 90 58 100 50"></path><path class="w-cu b" d="M0 50 C14 60 24 40 38 50 S62 60 76 50 90 42 100 50"></path>
      <path class="w-cl" d="M0 31 C22 56 58 10 100 31"></path><path class="w-br" d="M0 31 C22 56 58 10 100 31"></path>
    </g></svg></span>
    <div class="rack" id="rack" role="img" aria-label="GPU memory and context"><span id="gpuVes" style="display:contents"><span class="vslot"><span class="ves"><i class="liq"><b class="men"></b><span class="bub"><i></i><i></i><i></i></span></i></span></span><span class="vslot"><span class="ves"><i class="liq"><b class="men"></b><span class="bub"><i></i><i></i><i></i></span></i></span></span></span><span class="vslot idle" id="vesCtx"><span class="ves"><i class="liq"><b class="men"></b><span class="bub"><i></i><i></i><i></i></span></i></span></span><i class="racksprite"></i></div>
    <div class="ro" id="readout" aria-hidden="true"><i class="roimg"></i>
      <div id="gpuRows" style="display:contents"><div class="rorow"><span class="rw w1"></span><span class="rw w2"></span><span class="rw w3"></span><span class="rw w4"></span><span class="rw w5"></span><span class="rname"></span></div><div class="rorow"><span class="rw w1"></span><span class="rw w2"></span><span class="rw w3"></span><span class="rw w4"></span><span class="rw w5"></span><span class="rname"></span></div></div>
      <div class="rorow" id="ctxRow"><span class="rw w1"></span><span class="rw w2"></span><span class="rw w3"></span><span class="rw w4"></span><span class="rw w5"></span><span class="rname"></span></div>
    </div>
    <div class="pro" id="pro" role="img" aria-label="GPU memory and context"><div id="proGpus" style="display:contents"></div><div class="prow" id="proCtx"></div></div>
  </div>
  <button id="stopBrain" type="button" class="breaker" title="Stops the Coder and the Workshop librarian. Two clicks: the first arms the switch, the second throws it." data-i18n-title="brain.stopTitle">
    <span class="ks" aria-hidden="true"><i class="kglow"></i><i class="kimg on"></i><i class="kimg off"></i></span>
    <span class="tape crim bv" id="brkText">Stop model click twice</span>
  </button>
</header>
<div class="brainpop" id="brainPop" role="listbox" tabindex="-1" aria-label="Model profiles" data-i18n-aria="brain.swapTitle" hidden></div>
<div class="body">
  <aside id="side" aria-label="Threads">
    <svg class="sidewood" aria-hidden="true"><rect width="100%" height="100%" fill="url(#pWalnut)"></rect></svg>
    <div class="sidein">
      <div class="shelf" id="shelf">
        <i class="shback"></i>
        <button type="button" class="mag" id="magBtn" aria-label="Search threads" aria-expanded="false" aria-controls="searchPop" title="Search threads" data-i18n-aria="shelf.search" data-i18n-title="shelf.search"><i class="magimg"></i><i class="fdot"></i></button>
        <div id="slots"></div>
        <i class="shlegs"></i>
        <div class="searchpop" id="searchPop"><input id="search" type="search" placeholder="Search threads" aria-label="Search threads" data-i18n-ph="shelf.search" data-i18n-aria="shelf.search"><button type="button" class="popx" id="searchX" aria-label="Clear the search and close" title="Clear and close" data-i18n-aria="shelf.clearAria" data-i18n-title="shelf.clear">×</button></div>
      </div>
    </div>
  </aside>
  <main>
    <div class="bench" aria-hidden="true">
      <svg class="wood"><rect width="100%" height="100%" fill="#070402" fill-opacity=".46"></rect>
        <g class="wash"><rect width="100%" height="100%" fill="url(#gWashA)"></rect><rect width="100%" height="100%" fill="url(#gWashB)"></rect><rect width="100%" height="100%" fill="url(#gWashC)"></rect></g><rect width="100%" height="100%" fill="url(#gVig)"></rect><rect width="100%" height="70" fill="url(#gEave)"></rect><rect class="psock" fill="url(#gSock)" rx="3"></rect><foreignObject class="pb dim"><i class="pbi"></i></foreignObject><foreignObject class="pb lit" id="bulbLit"><i class="pbi"></i></foreignObject></svg>
      <div class="pendant"><span class="halo"></span></div>
      <svg class="anchor" viewBox="0 0 100 100"><use href="#sCorner" width="40" height="40" transform="translate(0 100) scale(1.6 -1.6)"></use><g fill="none" stroke="#C9A566" stroke-linecap="round"><circle cx="66" cy="34" r="21" stroke-width="3.4"></circle><circle cx="66" cy="34" r="17.3" stroke-width=".7" stroke-opacity=".7"></circle><circle cx="66" cy="34" r="7" stroke-width="2.6"></circle><circle cx="66" cy="34" r="2.3" fill="#C9A566" stroke="none"></circle><path d="M66 27V13.8M72.06 30.5 83.49 23.9M72.06 37.5 83.49 44.1M66 41V54.2M59.94 37.5 48.51 44.1M59.94 30.5 48.51 23.9" stroke-width="2.8"></path><path d="M66 6.5V2.5M79.75 10.18l2-3.46M89.82 20.25l3.46-2M93.5 34h4M89.82 47.75l3.46 2M79.75 57.82l2 3.46M66 61.5v4M52.25 57.82l-2 3.46M42.18 47.75l-3.46 2M38.5 34h-4M42.18 20.25l-3.46-2M52.25 10.18l-2-3.46" stroke-width="1.4"></path><path d="M66 .3 63.6 5.2h4.8Z" fill="#C9A566" stroke="none"></path></g></svg>
    </div>
    <div class="threadbar">
      <button id="tTitle" type="button" class="ttl" title="Click to rename" data-i18n="bench.newTask" data-i18n-title="bench.renameTip" disabled>New task</button>
      <div class="hutch">
        <button id="newTask" type="button" class="dwr" title="Start a new task on a clear bench" data-i18n-title="bench.newTaskTip"><span class="dlabel" data-i18n="bench.newTaskBtn">+ New task</span></button>
        <button id="libBtn" type="button" class="dwr" title="Every saved thread" data-i18n-title="bench.libTip"><span class="dlabel"><span data-i18n="bench.lib">Library</span><span id="libCount"></span></span></button>
        <button id="cardsBtn" type="button" class="dwr cardsdwr" aria-haspopup="dialog" title="Prompt cards: reusable starters for the message box" data-i18n-title="rolo.tip"><span class="dlabel" data-i18n="rolo.short">Cards</span></button>
      </div>
      <span id="tMode" class="badge inspect">INSPECT · READ-ONLY</span>
    </div>
    <div id="scroller"><div id="col">
      <div id="hero">
        <h1 data-i18n="hero.title">The bench is clear.</h1>
        <p data-i18n="hero.text">Describe what you want checked or built. Each task becomes a thread you can reply to.</p>
      </div>
      <div id="turns"></div>
    </div></div>
    <div class="dockwrap">
      <div class="well"><div class="dock" id="dock">
        <svg class="cnr tl" aria-hidden="true"><use href="#sCorner" width="40" height="40"></use></svg><svg class="cnr tr" aria-hidden="true"><use href="#sCorner" width="40" height="40"></use></svg><svg class="cnr bl" aria-hidden="true"><use href="#sCorner" width="40" height="40"></use></svg><svg class="cnr br" aria-hidden="true"><use href="#sCorner" width="40" height="40"></use></svg>
        <div class="case">
          <span class="tele" aria-hidden="true"><i></i></span>
          <svg class="reticle" aria-hidden="true"><g fill="none" stroke="currentColor"><line x1="50%" y1="14%" x2="50%" y2="86%"></line><line x1="6%" y1="50%" x2="94%" y2="50%"></line><circle cx="50%" cy="50%" r="30"></circle><circle cx="50%" cy="50%" r="62" stroke-dasharray="2 5"></circle></g><rect x="6%" y="50%" width="88%" height="7" fill="url(#pTick)"></rect><rect x="50%" y="14%" width="7" height="72%" fill="url(#pTickV)"></rect></svg>
          <div class="dchips" id="chips"></div>
          <div class="pinpop" id="pinPop" hidden>
            <div class="pinrow"><input id="pinIn" aria-label="File to pin" placeholder="src/index.js  or  src/index.js:120-160   (Enter to add)"><button type="button" class="sbtn browse" id="pinB" hidden data-i18n="wiz.browse">Browse…</button></div>
            <div class="qps"><span data-i18n="bench.quick">Quick:</span> <span id="quick"></span></div>
          </div>
          <textarea id="task" rows="2" aria-label="Message to the Coder" placeholder="Describe what you want checked or built…" data-i18n-ph="task.ph"></textarea>
          <div class="rail">
            <svg class="hex a" aria-hidden="true"><use href="#sHex" width="9" height="9"></use></svg><svg class="hex b" aria-hidden="true"><use href="#sHex" width="9" height="9"></use></svg><svg class="hex c" aria-hidden="true"><use href="#sHex" width="9" height="9"></use></svg><svg class="hex d" aria-hidden="true"><use href="#sHex" width="9" height="9"></use></svg>
            <div class="seg" role="radiogroup" aria-label="Mode">
              <button type="button" role="radio" aria-checked="true" data-mode="inspect" title="Read-only. The Coder reads, searches and plans; nothing on disk changes." aria-label="Inspect &amp; Plan" data-i18n-title="bench.inspectTip" data-i18n-aria="bench.inspectAria"><i class="led" aria-hidden="true"></i><span><span data-i18n="bench.inspect">Inspect</span><span class="lx" data-i18n="bench.inspectExt"> &amp; Plan</span></span></button>
              <span class="throw" id="modeLever" aria-hidden="true" title="Flip between Inspect and Build" data-i18n-title="bench.flipTip"><i class="bat"></i></span>
              <button type="button" role="radio" aria-checked="false" data-mode="build" title="Edits are archived first, syntax-checked and rolled back if a check fails." aria-label="Build, Archive &amp; Test" data-i18n-title="bench.buildTip" data-i18n-aria="bench.buildAria"><span><span data-i18n="bench.build">Build</span><span class="lx" data-i18n="bench.buildExt">, Archive &amp; Test</span></span><i class="led" aria-hidden="true"></i></button>
            </div>
            <span class="warn" title="CAUTION · CONFIRM BEFORE THROTTLING"><b>CAUTION</b><span>CONFIRM BEFORE </span><span>THROTTLING</span></span>
            <label class="toggle" id="deskL" title="Opens the companions' Desk folders for this turn only. Their journals, dreams and other private rooms stay closed." data-i18n-title="desk.tip"><input type="checkbox" id="desk"><span class="flick" aria-hidden="true"><i></i></span><span data-i18n="bench.openDesk">Open Desk</span><i class="pilot" aria-hidden="true"></i></label>
            <button type="button" class="tool" id="pinBtn" aria-expanded="false" aria-controls="pinPop" aria-label="Pin a file" data-i18n-aria="bench.pinBtnAria"><i class="clip" aria-hidden="true"></i><span><span data-i18n="bench.pin">Pin</span><span class="lx" data-i18n="bench.pinExt"> a file</span></span></button>
            <span class="grow"></span>
            <span class="gogrp">
              <span class="tclock" id="clock" role="timer" title="Time on this turn" data-i18n-title="bench.clockTip"></span>
              <span class="guard"><button type="button" id="stop" disabled data-i18n="bench.stop">Stop</button></span>
              <button type="button" id="run" class="send" data-i18n="bench.send">Send</button>
            </span>
          </div>
        </div>
      </div></div>
      <div class="understrip"><div id="state" role="status"></div><div id="memPill" class="mempill" role="status" aria-live="polite" hidden><i class="mled" aria-hidden="true"></i><span id="memText"></span></div><button type="button" class="keypref" id="keyPref" title="Which key sends"></button></div>
    </div>
    <button type="button" class="rolo" id="roloBtn" aria-label="Prompt cards" aria-haspopup="dialog" title="Prompt cards: reusable starters for the message box" data-i18n-aria="rolo.label" data-i18n-title="rolo.tip"><i class="roloimg"></i></button>
  </main>
</div>`;

const PAGE_TAIL = "</script></body></html>";
// the order matters: every style before the markup (</style> opens the markup), every script part inside the one <script>
const PAGE = [PAGE_HEAD, CSS_PLATE, CSS_SHELF, CSS_BENCH, CSS_COMPOSER, CSS_DIALOGS, CSS_THEMES, CSS_PROJECTS, CSS_MODELS, CSS_MODAL, CSS_PREVIEW, CSS_GPU_POP, PAGE_MARKUP, PAGE_DIALOGS, PROJECTS_MARKUP, SCRIPT_CORE, SCRIPT_SHELF, SCRIPT_MEMORY, SCRIPT_MODAL, SCRIPT_DIFF, SCRIPT_DECK, SCRIPT_BRAIN, SCRIPT_PROJECTS, SCRIPT_PALETTE_KIT, SCRIPT_SETTINGS, SCRIPT_PALETTE, SCRIPT_ADVANCED, SCRIPT_MODELS, SCRIPT_WIZARD, SCRIPT_WIZARD_MODELS, SCRIPT_WIZARD_STEPS, SCRIPT_WIZARD_GUIDE, SCRIPT_PREVIEW, SCRIPT_GPU_POP, PAGE_TAIL].join("\n");

// The page as it is sent: the page token, the local fonts, the words in the settings' language (workshop_i18n.mjs, as
// escaped JSON), then the names from the settings (HTML-escaped).
// Every value goes in through a function, so a "$&" in a name is just text, and the names go in last, so a name that
// looks like a placeholder ("__LEAD_TOKEN__") is never filled in.
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const I18N_SLOT = '/*__I18N__*/{ "lang": "en", "dict": {}, "vars": {} }';                    // in the page script; English-only if left as is
// The Custom look's colours go in as one rule made by workshop_palette.mjs from six checked #rrggbb colours; a palette that
// fails the check puts nothing in (the Custom look then falls back to the clean layer's plain defaults).
function paletteCss(p) { try { return PAL.css(p); } catch { return ""; } }
// A skin pack (workshop_skins.mjs) goes in as its folder id (checked again here) and its checked css, which can never close
// the <style> or hold a placeholder; it goes in before the token, so no pack can take the token's place.
const SKIN_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
function renderPage({ token, fonts = "", workspaceName = "", appName = "", theme = "lab", i18n = null, palette = null, skin = "", skinCss = "", visualDiffs = true }) {
  const look = THEME_IDS.includes(theme) ? theme : "lab";                         // only one of the five names ever goes in
  const vd = visualDiffs === false ? "0" : "1";                                   // visual diff cards (Pass B): known at first paint
  const sk = typeof skin === "string" && SKIN_ID.test(skin) ? skin : "", css = sk && typeof skinCss === "string" && !/<\/style/i.test(skinCss) && !/__[A-Z][A-Z0-9_]*__/.test(skinCss) ? skinCss : "";
  return PAGE.replace("__THEME__", () => look).replace("__SKIN__", () => sk).replace("__VDIFF__", () => vd).replace("/*__PALETTE__*/", () => (palette ? paletteCss(palette) : "")).replace("/*__SKIN_CSS__*/", () => css).replace("__LEAD_TOKEN__", () => token).replace("/*__FONTS__*/", () => fonts).replace(I18N_SLOT, () => i18n || I18N_SLOT)
    .replace("__APP_NAME__", () => escHtml(appName)).replaceAll("__WORKSPACE_NAME__", () => escHtml(workspaceName));
}

export { I18N_SLOT, PAGE, escHtml, paletteCss, renderPage };
