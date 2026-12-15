// js/overrides.js – readouts plus manual BPM/key override with half/double-time fix.
import { state, set, emit } from "./state.js";
import { NOTE_NAMES, keyName, rebuildChords, progressionText } from "./analysis.js";

const $ = (id) => document.getElementById(id);

export function initOverrides() {
  const keyOpts = ["minor", "major"].flatMap((mode) =>
    NOTE_NAMES.map((n, t) => `<option value="${t}-${mode}">${n} ${mode}</option>`)).join("");
  document.querySelector(".transport").insertAdjacentHTML("afterend", `
    <div class="override">
      <label>Tempo <input id="ovBpm" type="number" min="40" max="240" step="0.1"></label>
      <button id="ovHalf" class="btn small" type="button" title="Half time">÷2</button>
      <button id="ovDouble" class="btn small" type="button" title="Double time">×2</button>
      <label>Key <select id="ovKey">${keyOpts}</select></label>
      <span id="ovNote" class="ov-note"></span>
      <span id="ovStatus" class="ov-status" role="status"></span>
    </div>`);

  $("ovBpm").addEventListener("change", (e) => applyBpm(parseFloat(e.target.value)));
  $("ovHalf").addEventListener("click", () => applyBpm(state.analysis.bpm / 2));
  $("ovDouble").addEventListener("click", () => applyBpm(state.analysis.bpm * 2));
  $("ovKey").addEventListener("change", (e) => {
    const [t, mode] = e.target.value.split("-");
    const key = { tonic: +t, mode, name: keyName(+t, mode), confidence: 1, alt: "" };
    commit({ ...state.analysis, key, keyManual: true });
  });
}

function applyBpm(v) {
  if (!state.analysis.bpm || !isFinite(v)) return renderAnalysis();
  const bpm = Math.round(Math.max(40, Math.min(240, v)) * 10) / 10;
  const chords = rebuildChords(bpm);
  commit({ ...state.analysis, bpm, bpmManual: true, chords, progression: progressionText(chords) });
}

function commit(a) {
  set("analysis", a);
  renderAnalysis();
  emit("analysis:changed", a);
}

export function setStatus(msg) { const el = $("ovStatus"); if (el) el.textContent = msg || ""; }

export function renderAnalysis() {
  const a = state.analysis;
  if (!a.bpm) return;
  $("rBpm").textContent = String(a.bpm);
  $("rKey").textContent = a.key.name;
  $("rChords").textContent = a.progression || "–";
  $("ovBpm").value = a.bpm;
  $("ovKey").value = `${a.key.tonic}-${a.key.mode}`;
  const t = a.bpmManual ? "tempo set by you" : `tempo ${Math.round(a.bpmConfidence * 100)}% sure`;
  const k = a.keyManual ? "key set by you" : `key ${Math.round(a.key.confidence * 100)}% sure` + (a.key.alt ? `, could also be ${a.key.alt}` : "");
  $("ovNote").textContent = `${t} · ${k}`;
}
