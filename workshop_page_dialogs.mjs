// workshop_page_dialogs.mjs — the page's two windows (Day 2): Settings (General and Advanced) and the setup wizard.
// Part of the Workshop Lead page (workshop_page.mjs puts this markup after the bench; the page stays one inline file).
// Every word is a key in Workshop\locales\en.json (data-i18n…), with the English here as the fallback.
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const PAGE_DIALOGS = String.raw`<div class="lib setwin" id="settings" role="dialog" aria-modal="true" aria-labelledby="setTitle" hidden>
  <div class="libpanel setpanel">
    <header class="libhead"><h2 id="setTitle" data-i18n="set.title">Settings</h2>
      <div class="libtabs" role="tablist" aria-label="Settings"><button type="button" role="tab" id="tabGen" aria-pressed="true" data-i18n="set.general">General</button><button type="button" role="tab" id="tabAdv" aria-pressed="false" data-i18n="set.advanced">Advanced</button></div>
      <span class="grow2"></span><button type="button" class="libx" id="setClose" aria-label="Close" data-i18n-aria="set.close">×</button></header>
    <div class="setbody">
      <section id="paneGen" class="pane">
        <div class="frow"><label for="sWs" data-i18n="set.ws">Workspace name</label><input id="sWs" maxlength="60" autocomplete="off"></div>
        <div class="frow"><span class="flabel" data-i18n="set.theme">Look</span><div class="themecards" id="sThemes"></div></div>
        <div class="frow palfrow" id="sPalRow" hidden><span class="flabel" data-i18n="pal.title">Custom colours</span><div class="palbox" id="sPal"></div></div>
        <div class="frow" id="sSkinRow"><label for="sSkin" data-i18n="skin.label">Skin pack</label><select id="sSkin"></select><button type="button" class="sbtn" id="sSkinRefresh" title="Look in the skins folder again" data-i18n-title="skin.refreshTip" data-i18n="skin.refresh">Refresh</button><span class="fnote" id="sSkinInfo"></span><span class="fnote" data-i18n="skin.note">Drop a skin pack folder into the skins\ folder beside the app, then press Refresh. Packs are CSS and pictures only: no scripts, no outside addresses.</span></div>
        <div class="frow" id="sVisualDiffsRow"><label for="sVisualDiffs" data-i18n="set.visualDiffs">Visual diff cards</label><input id="sVisualDiffs" type="checkbox"><span class="fnote" data-i18n="set.visualDiffsNote">Show each edit as a card with line numbers, +/− counts and a Raw button on every card. Off: the plain diff text.</span></div>
        <div class="frow" id="sBundleRow"><span class="flabel" data-i18n="bundle.title">Shareable setup bundle</span><button type="button" class="sbtn" id="sBundleExport" data-i18n="bundle.export">Export setup…</button><button type="button" class="sbtn" id="sBundleImport" data-i18n="bundle.import">Import setup…</button><input type="file" id="sBundleFile" accept=".json,application/json" hidden><span class="fnote" data-i18n="bundle.note">A bundle holds your look, skin pack name, sampling, Brain Profiles and portable preset tuning. It never holds API keys, passwords, folder paths or privacy rules.</span><span class="fnote" id="sBundleMsg" role="status"></span></div>
        <div class="frow"><label for="sLang" data-i18n="set.lang">Language</label><select id="sLang"></select><span class="fnote" data-i18n="set.langNote">A new language shows after the page reloads.</span></div>
        <h3 data-i18n="set.brain">Brain</h3>
        <div class="frow"><label for="sBackend" data-i18n="set.backend">Backend</label><select id="sBackend"><option value="llamacpp" data-i18n="be.llamacpp">llama.cpp (started here)</option><option value="ollama" data-i18n="be.ollama">Ollama</option><option value="lmstudio" data-i18n="be.lmstudio">LM Studio</option><option value="openai-compat" data-i18n="be.openai">Custom API (OpenAI-style)</option></select></div>
        <div class="frow"><label for="sUrl" data-i18n="set.url">Address</label><input id="sUrl" spellcheck="false" autocomplete="off"></div>
        <div class="frow" id="sPresetRow"><label for="sPreset" data-i18n="set.preset">Preset</label><select id="sPreset"></select><span class="fnote" data-i18n="set.presetNote">Start brain uses this preset. Change it while the brain runs, then stop and start the brain.</span></div><div id="sModelsBox" hidden></div>
        <div class="frow" id="sModelRow"><label for="sModel" data-i18n="set.model">Model</label><input id="sModel" list="sModels" spellcheck="false" autocomplete="off"><datalist id="sModels"></datalist><button type="button" class="sbtn" id="sProbe" data-i18n="set.probe">Find models</button></div>
        <div class="frow" id="sCtxRow"><label for="sCtx" data-i18n="set.ctx">Context window (tokens)</label><input id="sCtx" type="number" min="0" step="1024"><span class="fnote" data-i18n="set.ctxNote">0 = the brain's own. Ollama gets it on every request (num_ctx).</span></div>
        <div class="frow" id="sKeyRow"><label for="sKey" data-i18n="set.key">API key file</label><input id="sKey" spellcheck="false" autocomplete="off"><button type="button" class="sbtn browse" id="sKeyB" data-browse="file" data-for="sKey" data-i18n="wiz.browse" hidden>Browse…</button><span class="fnote" id="sKeyNote"></span></div>
        <div class="probeout" id="sProbeOut" role="status"></div>
        <div class="optcard" id="sOptCard">
          <div class="optcopy">
            <strong data-i18n="opt.title">Optimize local AI speed</strong>
            <p class="fnote" data-i18n="opt.desc">Run the optional 0xSero inference-optimisation skill to benchmark your GPU and tune batch sizes, KV cache, and speculative decoding for your exact hardware (often 1.5x–2x faster). Runs a quick GPU benchmark and offers to auto-apply the winning settings.</p>
            <p class="fnote optcred"><span data-i18n="opt.credit">Skill by 0xSero / Sybil Solutions (MIT). Share your benchmark wins at</span> <code>github.com/sybil-solutions/inference-optimisation-skill</code>.</p>
          </div>
          <button type="button" class="sbtn primary" id="sOptimize" data-i18n="opt.btn">Start optimization thread</button>
        </div>
        <div id="sOptHistory" class="s-note" style="margin-top:8px"></div>
        <h3 data-i18n="set.harnessHead">Coding harness</h3>
        <div class="frow"><label for="sHarness" data-i18n="set.harness">Coding harness</label><select id="sHarness"><option value="builtin" data-i18n="hn.builtin">Vitreum Built-In</option><option value="opencode" data-i18n="hn.opencode">OpenCode</option><option value="pi" data-i18n="hn.pi">Pi</option><option value="codex" data-i18n="hn.codex">Codex CLI</option></select></div>
        <p class="fnote warnnote" id="sHarnessNote" hidden></p>
        <div class="frow" id="sHarnessInstallRow" hidden><span class="flabel"></span><button type="button" class="sbtn" id="sHarnessInstall" data-i18n="hn.install">Install</button></div>
        <div class="frow"><span class="flabel" data-i18n="set.setup">Setup</span><button type="button" class="sbtn" id="sWizard" data-i18n="set.wizard">Run Setup Wizard</button><button type="button" class="sbtn" id="sGuide" data-i18n="set.guide">Quick guide</button></div>
      </section>
      <section id="paneAdv" class="pane" hidden>
        <h3 data-i18n="adv.presets">llama.cpp presets</h3>
        <div class="frow"><label for="aPreset" data-i18n="adv.editing">Preset</label><select id="aPreset"></select><button type="button" class="sbtn" id="aNew" data-i18n="adv.new">New preset</button><button type="button" class="sbtn danger" id="aDel" data-i18n="adv.delete">Delete preset</button></div>
        <div class="fgrid">
          <label for="aKey" data-i18n="adv.key">Key</label><input id="aKey" maxlength="8" spellcheck="false">
          <label for="aLabel" data-i18n="adv.label">Name</label><input id="aLabel" maxlength="120">
        </div>
        <div class="frow"><label for="aModel" data-i18n="adv.model">Model file (.gguf)</label><span class="fpick"><input id="aModel" spellcheck="false"><button type="button" class="sbtn browse" id="aModelB" data-browse="gguf" data-for="aModel" data-i18n="wiz.browse" hidden>Browse…</button></span></div>
        <div class="frow"><label for="aServer" data-i18n="adv.server">llama-server program</label><span class="fpick"><input id="aServer" spellcheck="false"><button type="button" class="sbtn browse" id="aServerB" data-browse="file" data-for="aServer" data-i18n="wiz.browse" hidden>Browse…</button></span></div>
        <div class="frow"><span class="flabel" data-i18n="adv.engine">llama.cpp engine</span><button type="button" class="sbtn" id="aEngineCheck" data-i18n="adv.engineCheck">Check for llama.cpp update</button><button type="button" class="sbtn primary" id="aEngineUpdate" data-i18n="adv.engineUpdate" hidden disabled>Update llama.cpp</button></div>
        <div class="probeout" id="aEngineOut" role="status"></div>
        <div class="frow"><label for="aScanDir" data-i18n="adv.scanDir">Look in folder</label><input id="aScanDir" spellcheck="false"><button type="button" class="sbtn browse" id="aScanDirB" data-browse="folder" data-for="aScanDir" data-i18n="wiz.browse" hidden>Browse…</button><button type="button" class="sbtn" id="aScan" data-i18n="adv.scan">Scan for .gguf</button></div>
        <div class="probeout" id="aScanOut" role="status"></div>
        <h4 data-i18n="adv.loras">LoRA adapters</h4>
        <div class="loras" id="aLoras"></div>
        <div class="frow"><input id="aLoraPath" spellcheck="false" placeholder="A:\Models\loras\adapter.gguf" aria-label="LoRA file" data-i18n-aria="adv.loraFile" aria-describedby="aLoraOut"><button type="button" class="sbtn browse" id="aLoraB" hidden data-i18n="wiz.browse">Browse…</button><button type="button" class="sbtn" id="aLoraAdd" data-i18n="adv.loraAdd">Add LoRA</button></div>
        <div class="probeout" id="aLoraOut" role="status"></div>
        <h4 data-i18n="adv.gpu">GPU &amp; memory</h4>
        <div class="fgrid">
          <label for="aGpus" data-i18n="adv.gpus">Cards</label><select id="aGpus"></select>
          <label for="aSplit" data-i18n="adv.split">Tensor split</label><input id="aSplit" placeholder="18,22" spellcheck="false">
          <label for="aCtx" data-i18n="adv.ctx">Context (-c)</label><input id="aCtx" type="number" min="0" step="1024">
          <label for="aThink" data-i18n="adv.think">Thinking</label><select id="aThink"><option value="" data-i18n="adv.thinkDefault">model default</option><option value="on" data-i18n="adv.thinkOn">on</option><option value="off" data-i18n="adv.thinkOff">off</option></select>
          <label for="aKv" data-i18n="adv.kv">KV cache</label><select id="aKv"></select>
          <label for="aMoe" data-i18n="adv.moe">CPU MoE layers</label><input id="aMoe" type="number" min="0" max="512">
          <label for="aNgl" data-i18n="adv.ngl">GPU layers (-ngl)</label><input id="aNgl" type="number" min="0" max="999">
          <label for="aFa" data-i18n="adv.fa">Flash attention</label><input id="aFa" type="checkbox">
          <label for="aAuto" data-i18n="adv.auto">Automatic pick</label><input id="aAuto" type="checkbox">
          <label for="aMinFree" data-i18n="adv.minFree">Free MB needed per card</label><input id="aMinFree" placeholder="18000,20000" spellcheck="false">
        </div>
        <div class="frow"><h4 style="margin:0" data-i18n="adv.sampling">Sampling &amp; thinking</h4><span class="grow2"></span><button type="button" class="sbtn" id="aSampReset" data-i18n="adv.sampReset">Reset</button></div>
        <div class="fgrid">
          <label for="aTemp" data-i18n="adv.temp">Temperature</label><input id="aTemp" type="number" min="0" max="5" step="0.05">
          <label for="aTopP" data-i18n="adv.topP">Top-p</label><input id="aTopP" type="number" min="0" max="1" step="0.01">
          <label for="aTopK" data-i18n="adv.topK">Top-k</label><input id="aTopK" type="number" min="0" max="1000" step="1">
          <label for="aMinP" data-i18n="adv.minP">Min-p</label><input id="aMinP" type="number" min="0" max="1" step="0.01">
          <label for="aPresPen" data-i18n="adv.presence">Presence penalty</label><input id="aPresPen" type="number" min="-2" max="2" step="0.05">
          <label for="aExtra" data-i18n="adv.extra">Extra arguments (one a line)</label><textarea id="aExtra" rows="3" spellcheck="false"></textarea>
        </div>
        <h3 data-i18n="prof.title">Brain Profiles</h3>
        <p class="fnote" data-i18n="prof.note">Save the brain set up in General (its backend, preset or model, and the preset's sampling) as a named profile, then switch between profiles with one click on the LCD at the top. Profiles never hold API keys or key files.</p>
        <div class="proflist" id="pList"></div>
        <div class="fgrid">
          <label for="pName" data-i18n="prof.name">Profile name</label><input id="pName" maxlength="60" autocomplete="off" spellcheck="false">
          <label for="pGroup" data-i18n="prof.group">Group (optional)</label><input id="pGroup" maxlength="40" autocomplete="off" spellcheck="false">
        </div>
        <div class="frow"><span class="flabel"></span><button type="button" class="sbtn" id="pSave" data-i18n="prof.saveCurrent">Save current as profile</button><button type="button" class="sbtn" id="pCancel" data-i18n="prof.cancel" hidden>Cancel</button><span id="pMsg" role="status"></span></div>
        <h3 data-i18n="adv.harness">Coding harness (OpenCode / Pi)</h3>
        <div class="fgrid">
          <label for="aHnUrl" data-i18n="adv.hnUrl">OpenCode address</label><input id="aHnUrl" spellcheck="false" placeholder="empty = OpenCode on this PC (port 4096)" data-i18n-ph="adv.hnUrlPh">
          <label for="aHnCmd" id="aHnCmdL" data-i18n="adv.hnCmd">Pi command</label><input id="aHnCmd" spellcheck="false" placeholder="empty = pi" data-i18n-ph="adv.hnCmdPh">
        </div>
        <p class="fnote" id="aHnCodexNote" data-i18n="hn.codexNote" hidden>Codex CLI uses its own sandbox and tools (Inspect = read-only, Build = workspace-write). For each task Vitreum points it at your brain through a private shim on 127.0.0.1; your ~/.codex/config.toml is never changed.</p>
        <div class="frow"><span class="flabel"></span><button type="button" class="sbtn" id="aHnTest" data-i18n="adv.hnTest">Test harness</button><button type="button" class="sbtn" id="aHnInstall" data-i18n="hn.install" hidden>Install</button></div>
        <div class="probeout" id="aHnOut" role="status"></div>
        <h3 data-i18n="adv.rules">Instructions / rules (AGENTS.md)</h3>
        <p class="fnote" data-i18n="adv.rulesNote">The Built-In Coder reads these at the start of every task. Saving keeps a copy of the old file as AGENTS.bak.md.</p>
        <textarea id="aRules" class="rules" rows="12" spellcheck="false" aria-label="Instructions / rules" data-i18n-aria="adv.rules"></textarea>
        <div class="frow"><button type="button" class="sbtn" id="aRulesSave" data-i18n="adv.rulesSave">Save rules</button><span id="aRulesMsg" role="status"></span></div>
        <h3 data-i18n="adv.safety">Safety &amp; protection</h3><div id="aProjSafety" hidden></div>
        <p class="fnote" data-i18n="adv.safetyNote">These are always protected by the Workshop's own code and can't be changed here or in the settings file:</p>
        <ul class="plist" id="aCode"></ul>
        <div class="frow"><h4 style="margin:0" data-i18n="adv.safetyCustom">Workspace rules (editable; restart to apply)</h4><span class="grow2"></span><button type="button" class="sbtn" id="aSafetyReset" data-i18n="adv.safetyReset">Reset to defaults</button></div>
        <h4 data-i18n="adv.writeExt">Writable file extensions</h4>
        <div class="chips" id="aWriteExt"></div>
        <div class="frow"><input id="aWriteExtIn" spellcheck="false" placeholder=".py" aria-label="Extension (e.g. .py)" data-i18n-aria="adv.writeExtIn"><button type="button" class="sbtn" id="aWriteExtAdd" data-i18n="adv.add">Add</button></div>
        <div class="frow"><label for="aBasePriv" data-i18n="adv.basePriv">Protect default private words (journal, diary, dreams, vault, secret, sealed)</label><input id="aBasePriv" type="checkbox"></div>
        <h4 data-i18n="adv.protect">Protected paths (never written by the Coder)</h4>
        <div class="chips" id="aProtect"></div>
        <div class="frow"><input id="aProtectIn" spellcheck="false" placeholder="Program\data" aria-label="Path inside the workspace" data-i18n-aria="adv.protectIn"><button type="button" class="sbtn" id="aProtectAdd" data-i18n="adv.add">Add</button></div>
        <h4 data-i18n="adv.privWords">Private words (folders and files)</h4>
        <div class="chips" id="aPrivWords"></div>
        <div class="frow"><input id="aPrivWordsIn" spellcheck="false" placeholder="private" aria-label="Lowercase word" data-i18n-aria="adv.wordIn"><button type="button" class="sbtn" id="aPrivWordsAdd" data-i18n="adv.add">Add</button></div>
        <h4 data-i18n="adv.priv">Private folder words (never opened by the Coder)</h4>
        <div class="chips" id="aPriv"></div>
        <div class="frow"><input id="aPrivIn" spellcheck="false" placeholder="notes" aria-label="Folder word" data-i18n-aria="adv.privIn"><button type="button" class="sbtn" id="aPrivAdd" data-i18n="adv.add">Add</button></div>
        <h4 data-i18n="adv.companions">Companions' folders</h4>
        <div class="chips" id="aComp"></div>
        <div class="frow"><input id="aCompIn" spellcheck="false" placeholder="companion" aria-label="Folder name (lowercase)" data-i18n-aria="adv.compIn"><button type="button" class="sbtn" id="aCompAdd" data-i18n="adv.add">Add</button></div>
      </section>
    </div>
    <footer class="libfoot setfoot"><span id="sMsg" role="status"></span><span class="grow2"></span><button type="button" id="sCancel" data-i18n="set.cancel">Cancel</button><button type="button" id="sSave" class="primary" data-i18n="set.save">Save</button></footer>
  </div>
</div>
<div class="lib setwin" id="wizard" role="dialog" aria-modal="true" aria-labelledby="wTitle" hidden>
  <div class="libpanel setpanel wizpanel">
    <header class="libhead"><h2 id="wTitle" data-i18n="wiz.title">Set up your workspace</h2><ol class="wsteps" id="wSteps"><li data-i18n="wiz.s1">Workspace &amp; project</li><li data-i18n="wiz.s2">AI engine</li><li data-i18n="wiz.s3">Your model</li><li data-i18n="wiz.s4">Review &amp; finish</li></ol>
      <span class="grow2"></span><button type="button" class="libx" id="wClose" aria-label="Close" data-i18n-aria="set.close">×</button></header>
    <div class="setbody wizbody">
      <div class="hwband" id="wHw" role="status" hidden></div>
      <section class="pane" id="w1">
        <p class="fnote" data-i18n="wiz.hello">Four short steps. Nothing here needs PowerShell; everything can be changed later in Settings.</p>
        <div class="frow"><label for="wLang" data-i18n="set.lang">Language</label><select id="wLang"></select></div>
        <div class="frow"><label for="wWs" data-i18n="set.ws">Workspace name</label><input id="wWs" maxlength="60" autocomplete="off"></div>
        <div class="frow"><label for="wRoot" data-i18n="wiz.root">Project folder</label><input id="wRoot" spellcheck="false"><button type="button" class="sbtn browse" id="wRootB" data-browse="folder" data-for="wRoot" data-i18n="wiz.browse" hidden>Browse…</button><span class="fnote" data-i18n="wiz.rootNote">The built-in Coder can read and edit files inside this folder.</span></div>
        <div class="frow"><label for="wArchive" data-i18n="wiz.archive">Backup folder name</label><input id="wArchive" spellcheck="false"><span class="fnote" data-i18n="wiz.archiveNote">Subfolder inside your project folder where Vitreum saves automatic backups before editing a file.</span></div>

        <div class="frow"><span class="flabel" data-i18n="set.theme">Look</span><div class="themecards" id="wThemes"></div></div>
        <div class="frow palfrow" id="wPalRow" hidden><span class="flabel" data-i18n="pal.title">Custom colours</span><div class="palbox" id="wPal"></div></div>
      </section>
      <section class="pane" id="w2" hidden>
        <h3 class="wtitle" id="wEngineHead" data-i18n="wiz.engineHead">Choose your AI engine</h3>
        <p class="fnote wsub" data-i18n="wiz.engineSub">Pick how Vitreum runs models on your PC. New to local AI? Choose llama.cpp below and click Download &amp; Install.</p>
        <div class="becards be4" id="wBackends" role="radiogroup" aria-labelledby="wEngineHead"></div>
        <div class="guide" id="wGuide" role="status" aria-live="polite"></div>
        <div id="wApi">
          <div class="frow"><span class="flabel" data-i18n="wiz.starters">Quick fill</span><div class="starters" id="wStarters"></div></div>
          <div class="frow" id="wKeyRow"><label for="wKey" data-i18n="set.key">API key file</label><input id="wKey" spellcheck="false" placeholder="C:\Keys\api-key.txt"><button type="button" class="sbtn browse" id="wKeyB" data-browse="file" data-for="wKey" data-i18n="wiz.browse" hidden>Browse…</button></div>
        </div>
        <details class="own conn" id="wConn"><summary data-i18n="wiz.conn">Advanced connection settings</summary>
          <div class="frow" id="wUrlRow"><label for="wUrl" data-i18n="set.url">Address</label><input id="wUrl" spellcheck="false" autocomplete="off"></div>
          <div id="wLlamaSrv">
            <div class="frow"><label for="wServer" data-i18n="adv.server">llama-server program</label><input id="wServer" spellcheck="false" placeholder="C:\llama.cpp\llama-server.exe"><button type="button" class="sbtn browse" id="wServerB" data-browse="file" data-for="wServer" data-i18n="wiz.browse" hidden>Browse…</button><button type="button" class="sbtn" id="wFind" data-i18n="wiz.find">Find it</button></div>
            <div class="srvnote" id="wSrvNote" role="status"></div>
          </div>
          <div class="frow"><span class="flabel"></span><button type="button" class="sbtn" id="wTest" data-i18n="wiz.test">Test connection</button></div>
          <div class="probeout" id="wProbeOut" role="status"></div>
        </details>
        <details class="own" id="wHarnessBox"><summary data-i18n="wiz.harnessMore">Advanced: the coding harness (most people keep Built-In)</summary>
          <div class="frow"><label for="wHarness" data-i18n="set.harness">Coding harness</label><select id="wHarness"><option value="builtin" data-i18n="hn.builtin">Vitreum Built-In</option><option value="opencode" data-i18n="hn.opencode">OpenCode</option><option value="pi" data-i18n="hn.pi">Pi</option><option value="codex" data-i18n="hn.codex">Codex CLI</option></select></div>
          <p class="fnote" data-i18n="hn.note">OpenCode and Pi are separate programs with their own permissions; Vitreum's archive-before-edit protection applies only to Built-In.</p>
          <p class="fnote" data-i18n="hn.codexNote">Codex CLI uses its own sandbox and tools (Inspect = read-only, Build = workspace-write). For each task Vitreum points it at your brain through a private shim on 127.0.0.1; your ~/.codex/config.toml is never changed.</p>
        </details>
      </section>
      <section class="pane" id="w3" hidden>
        <h3 class="wtitle" id="wModelHead" data-i18n="wiz.modelHead">Choose your AI model</h3>
        <p class="fnote wsub" data-i18n="wiz.modelSub">A model is the AI that reads your code and writes changes. Larger models are sharper but need more memory — the list below shows what fits on your PC.</p>
        <div id="wLlama">
          <div class="frow"><label for="wDest" data-i18n="wiz.dest">Model download folder</label><input id="wDest" spellcheck="false" placeholder="C:\Models"><button type="button" class="sbtn browse" id="wDestB" data-browse="folder" data-for="wDest" data-i18n="wiz.browse" hidden>Browse…</button><span class="fnote" data-i18n="wiz.destNote">Where downloaded AI model files (.gguf) are saved. Choose an SSD if you have one — models load much faster than from a hard drive.</span></div>
          <div class="frow" id="wHaveRow"><span class="flabel" data-i18n="wiz.have">Already have a model on this PC?</span><button type="button" class="sbtn browse" id="wGgufB" data-browse="gguf" data-for="wGguf" data-i18n="wiz.browseGguf" hidden>Browse for a .gguf model…</button><span class="picked" id="wPicked" role="status"></span></div>
        </div>
        <div id="wOther">
          <div class="frow"><label for="wModel" data-i18n="set.model">Model</label><input id="wModel" list="wModels" spellcheck="false" autocomplete="off"><datalist id="wModels"></datalist></div>
          <div class="has" id="wHas"></div>
        </div>
        <div class="dlbar" id="wDl" hidden><div class="dlmeter"><i id="wDlFill"></i></div><span class="dltext" id="wDlText" role="status"></span><button type="button" class="sbtn" id="wDlCancel" data-i18n="wiz.cancelDl">Cancel</button></div>
        <div class="auto" id="wAuto" role="status" aria-live="polite"></div>
        <div class="catwrap" id="wCatWrap">
          <h3 data-i18n="cat.title">Models for this PC</h3>
          <div class="cat" id="wCat"></div>
        </div>
        <div class="frow" id="wCtxRow"><label for="wCtx" data-i18n="set.ctx">Context window (tokens)</label><input id="wCtx" type="number" min="0" step="1024" aria-describedby="wCtxNote"><span class="fnote" id="wCtxNote" role="status"></span></div>
        <details class="own" id="wOwn"><summary data-i18n="wiz.own">Advanced: model file path &amp; optional LoRA</summary>
          <div class="frow"><label for="wGguf" data-i18n="adv.model">Model file (.gguf)</label><input id="wGguf" spellcheck="false"><button type="button" class="sbtn browse" id="wGgufPathB" data-browse="gguf" data-for="wGguf" data-i18n="wiz.browse" hidden>Browse…</button></div>
          <div class="frow"><label for="wLora" data-i18n="wiz.lora">LoRA (optional)</label><input id="wLora" spellcheck="false"><button type="button" class="sbtn browse" id="wLoraB" data-browse="lora" data-for="wLora" data-i18n="wiz.browse" hidden>Browse…</button></div>
        </details>
      </section>
      <section class="pane" id="w4" hidden>
        <h3 class="wtitle" id="wProjHead" data-i18n="wiz.projHead">Review &amp; finish</h3>
        <p class="fnote wsub" data-i18n="wiz.projSub">Review your setup, choose whether to start the AI engine now, and click Finish.</p>
        <div class="frow" id="wRecallRow"><label for="wRecall" data-i18n="wiz.recall">Indexed notes recall</label><input id="wRecall" type="checkbox"><span class="fnote" data-i18n="wiz.recallNote">Search local indexed notes before each task when an index is installed.</span></div>
        <div class="frow"><label for="wStartNow" data-i18n="wiz.startNow">Start AI engine now</label><input id="wStartNow" type="checkbox"><span class="fnote" id="wStartNote"></span></div>
        <h3 data-i18n="wiz.summary">Summary</h3>
        <dl class="summary" id="wSummary"></dl>
      </section>
    </div>
    <footer class="libfoot setfoot"><span id="wMsg" role="status"></span><span class="grow2"></span><span class="whint" id="wHint" role="status"></span><button type="button" id="wBack" data-i18n="wiz.back">Back</button><button type="button" id="wNext" class="primary" data-i18n="wiz.next">Next</button><button type="button" id="wSave" class="primary" data-i18n="wiz.finish" hidden>Finish</button></footer>
  </div>
</div>
<div class="lib setwin" id="guide" role="dialog" aria-modal="true" aria-labelledby="gTitle" hidden>
  <div class="libpanel setpanel gpanel">
    <header class="libhead"><h2 id="gTitle" data-i18n="g.title">Quick guide</h2><span class="gstep" id="gStep"></span><button type="button" class="libx" id="gClose" aria-label="Close" data-i18n-aria="set.close">×</button></header>
    <div class="gbody">
      <section class="gslide" data-g="0">
        <h3 data-i18n="g.s1.h">Two modes, built-in safety</h3>
        <p data-i18n="g.s1.p">Start in Inspect &amp; Plan (read-only) to ask questions, audit code, and draft plans without touching any files. Switch to Build, Archive &amp; Test when you are ready for edits — Vitreum automatically backs up every file before changing it.</p>
      </section>
      <section class="gslide" data-g="1" hidden>
        <h3 data-i18n="g.s2.h">Recommended workflow: Cloud AI + Local Coder</h3>
        <p data-i18n="g.s2.p">Pair a cloud AI (or your own notes) with your local Coder. Let the cloud AI write clear task prompts and review finished reports, while your local Coder does the heavy lifting — reading files, editing code, and running tests privately on your PC.</p>
        <p class="gexample" data-i18n="g.s2.ex">Tip: Keeping heavy file reads and test loops local saves cloud tokens and keeps your full project on your machine.</p>
      </section>
      <section class="gslide" data-g="2" hidden>
        <h3 data-i18n="g.s3.h">Bench tools to know</h3>
        <p data-i18n="g.s3.p">Use Pin files to keep key files in context, Cards (or the card wheel) for reusable prompt starters, and Library to search or reopen past threads.</p>
      </section>
      <section class="gslide" data-g="3" hidden>
        <h3 data-i18n="g.s4.h">Try a read-only first task</h3>
        <p data-i18n="g.s4.p">Leave the mode on Inspect &amp; Plan and ask something simple like "Summarize how this project is organized." Once you like how the Coder reads and reports, switch to Build when you are ready for changes.</p>
      </section>
    </div>
    <footer class="libfoot setfoot"><button type="button" id="gSkip" data-i18n="g.skip">Skip</button><span class="grow2"></span><button type="button" id="gBack" data-i18n="wiz.back">Back</button><button type="button" id="gNext" class="primary" data-i18n="wiz.next">Next</button><button type="button" id="gDone" class="primary" data-i18n="g.done" hidden>Got it</button></footer>
  </div>
</div>`;

export { PAGE_DIALOGS };
