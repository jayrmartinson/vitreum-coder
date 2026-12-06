// workshop_selftest_profile.mjs — the fixed Demo profile the self-test always runs on (never the local settings file).
// Part of the Workshop Lead self-test (Nov 20, 2026). Every fence check is written against D:\Demo, so the self-test
// pins these settings; the check "settings: the local workshop_config.json gives the same fence as this profile" makes
// sure the Demo's real file still matches what is tested. This is test data, not a default for anyone.
const HOUSE_PROFILE = {
  appName: "Vitreum",
  setupComplete: true,
  workspaceName: "Workshop Lead",
  ownerName: "Riley",
  language: "en",
  theme: "lab",
  root: "D:\\Demo",
  leadPort: 28506,
  folders: {
    app: "Workshop", code: "Program", archive: "Archive",
    allowed: ["Program", "Workshop", "Design", "Archive"],
    rootMarkdown: true,
    notes: ["Design", "Workshop"],
    noWrite: ["Program\\llama-cpp", "Program\\models", "Program\\node_modules", "Program\\locks"],
    extraRoots: ["A:\\NICO"],
  },
  privacy: {
    companions: ["alice", "nico", "nova", "remy"],
    extraPrivateWords: ["leaf", "attic", "workings", "soul", "desk"],
    extraPrivateFolderWords: ["mind", "voice", "shelf"],
  },
  gpuLabels: { 0: "Top · MSI", 1: "Bottom · EVGA" },
  backend: { type: "llamacpp", baseUrl: "http://127.0.0.1:28505", apiKeyFile: "", model: "coder", llamaServer: "", serverArgs: [], presets: [] },
  harness: { type: "builtin", externalCmd: "", externalUrl: "" },
  recall: { enabled: true },
};

export { HOUSE_PROFILE };
