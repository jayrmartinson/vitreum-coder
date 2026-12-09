// workshop_gguf_params.mjs — how many parameters a .gguf model has, in billions (Dec 7, 2026). Part of the Workshop Lead.
// Used by POST /api/wizard/model-file (workshop_wizard_api.mjs) and recommendCustom (workshop_catalog.mjs), so a picked
// model's default context follows what the model is (2B, 8B, 35B-A3B), not how its weights were stored (Q4, Q8, F16).
// In order: the header's general.parameter_count, its general.size_label ("2B", "3.8B", "35B-A3B", "8x7B", "500M"), a size
// in the file name ("Qwen3.5-2B-Q8_0.gguf", "gemma-4-e4b", "Mixtral-8x7B"), and last the file size at about 0.7 GB per
// billion (a rough Q4-Q5 guess). A mixture-of-experts label counts every expert: 35B-A3B is 35, 8x7B is 56.
// No imports: plain parsing, nothing read from disk here.

const GB_PER_B = 0.7;
const plausible = (b) => (Number.isFinite(b) && b >= 0.01 && b <= 5000 ? Math.round(b * 1000) / 1000 : 0);
const unit = (u) => ({ k: 1e-6, m: 1e-3, b: 1, t: 1000 })[String(u).toLowerCase()] || 0;

// "2B" "3.8B" "35B-A3B" "8x7B" "500M" "1.5T" -> billions (the first size in the label; N x M counted whole)
function paramsFromLabel(label) {
  const m = String(label || "").match(/(?:(\d{1,3})\s*x\s*)?(\d+(?:\.\d+)?)\s*([KMBT])(?![a-z])/i);
  return m ? plausible((m[1] ? Number(m[1]) : 1) * Number(m[2]) * unit(m[3])) : 0;
}
// a size token in a file name, between separators: "-2B-", "_7b.", "-e4b-", "-8x7B-", "-500M-" (never Q4_K_M, never Qwen3.5)
function paramsFromName(file) {
  const base = String(file || "").split(/[\\/]/).pop().replace(/\.gguf$/i, "").replace(/-\d{5}-of-\d{5}$/i, "");
  const m = base.match(/(?:^|[-_.\s])(?:(\d{1,3})x)?[eE]?(\d+(?:\.\d+)?)([bBmM])(?=$|[-_.\s])/);
  return m ? plausible((m[1] ? Number(m[1]) : 1) * Number(m[2]) * unit(m[3])) : 0;
}
const paramsFromSize = (sizeGB) => plausible((Number(sizeGB) || 0) / GB_PER_B);

// -> { paramsB, paramsSource: "header count" | "size label" | "file name" | "file size" } (paramsB 0 when nothing at all)
function modelParams({ paramCount = 0, sizeLabel = "", fileName = "", sizeGB = 0 } = {}) {
  const fromCount = plausible(Number(paramCount) / 1e9);
  if (fromCount) return { paramsB: fromCount, paramsSource: "header count" };
  const fromLabel = paramsFromLabel(sizeLabel);
  if (fromLabel) return { paramsB: fromLabel, paramsSource: "size label" };
  const fromName = paramsFromName(fileName);
  if (fromName) return { paramsB: fromName, paramsSource: "file name" };
  const fromSize = paramsFromSize(sizeGB);
  return fromSize ? { paramsB: fromSize, paramsSource: "file size" } : { paramsB: 0, paramsSource: "" };
}

export { GB_PER_B, modelParams, paramsFromLabel, paramsFromName, paramsFromSize };
