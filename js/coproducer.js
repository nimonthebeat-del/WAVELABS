// js/coproducer.js – vibe pads, sliders, 4 variations per track, and undo. Replaces the placeholder side panel.
import { state, set, on } from "./state.js";
import { VIBES, DEFAULT_PARAMS } from "./vibes.js";
import { generateVariations } from "./generate.js";
import { setRollData } from "./pianoroll.js";

const TRACKS = [["tops", "Tops"], ["bass", "Bass"]];
const SLIDERS = [
  ["density", "Note density", 0, 1, 0.05], ["syncopation", "Syncopation", 0, 1, 0.05],
  ["swing", "Swing", 0, 1, 0.05], ["humanize", "Humanize", 0, 1, 0.05],
  ["strictness", "Scale strictness", 0, 1, 0.05], ["contour", "Contour (falling to rising)", -1, 1, 0.1],
  ["glide", "Bass glide", 0, 1, 0.05], ["topRange", "Tops range (semitones)", 12, 30, 1],
];
const SELECTS = [
  ["grid", "Rhythm grid", [["16", "1/16"], ["triplet", "Triplet"]]],
  ["topOctave", "Top octave", [3, 4, 5, 6].map((o) => [String(o), `C${o}`])],
  ["topInstrument", "Top sound", ["pluck", "keys", "bell", "lead", "pad", "kalimba"].map((s) => [s, s])],
  ["bassType", "Bass sound", ["clean sub", "808 glide", "distorted 808", "synth bass"].map((s) => [s, s])],
];
const $ = (id) => document.getElementById(id);
const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2));
const ready = () => !!(state.analysis && state.analysis.bpm && state.analysis.chords && state.analysis.chords.length);
const view = () => ({ key: state.analysis.key, chords: state.analysis.chords, duration: state.analysis.duration });

export function initCoproducer() {
  state.params ??= { ...DEFAULT_PARAMS };
  state.vibe ??= null;
  state.gen ??= { tops: null, bass: null, history: [] };

  document.querySelector(".side").innerHTML = `
    <h2>Co-producer</h2>
    <p id="cpStatus" class="side-note"></p>
    <div class="pads">${VIBES.map((v) => `<button class="btn pad" type="button" data-vibe="${v.id}" aria-pressed="false">${v.label}</button>`).join("")}</div>
    <div class="cp-selects">${SELECTS.map(([k, label, opts]) =>
      `<label>${label}<select data-param="${k}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>`).join("")}</div>
    <div class="cp-sliders">${SLIDERS.map(([k, label, min, max, step]) =>
      `<label class="cp-slider"><span>${label}</span><output data-out="${k}"></output><input type="range" data-param="${k}" min="${min}" max="${max}" step="${step}"></label>`).join("")}</div>
    <div class="cp-actions">
      <button class="btn accent" type="button" data-gen="tops">Add tops</button>
      <button class="btn accent" type="button" data-gen="bass">Add bass</button>
      <button class="btn" type="button" data-gen="both">Both</button>
      <button class="btn ghost" type="button" id="undoGen">Undo</button>
    </div>
    ${TRACKS.map(([id, label]) => `<div class="cp-var" id="var-${id}" hidden><span>${label}</span><div class="chips"></div></div>`).join("")}
    <p class="side-note">Notes show on the piano roll. Sound preview arrives in Step 4.</p>`;

  const side = document.querySelector(".side");
  side.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-vibe]")) return applyVibe(t.closest("[data-vibe]").dataset.vibe);
    if (t.closest("[data-var]")) { const c = t.closest("[data-var]"); return selectVariation(c.dataset.track, +c.dataset.var); }
    if (t.closest("[data-gen]")) { const g = t.closest("[data-gen]").dataset.gen; return generate(g === "both" ? ["tops", "bass"] : [g]); }
    if (t.id === "undoGen") undo();
  });
  side.addEventListener("input", (e) => {
    const k = e.target.dataset.param;
    if (!k) return;
    state.params[k] = e.target.type === "range" || k === "topOctave" ? parseFloat(e.target.value) : e.target.value;
    syncControls();
  });

  on("loop:loaded", () => { state.gen = { tops: null, bass: null, history: [] }; updateUI(); });
  on("analysis:ready", () => { renderLayers(); updateUI(); });
  on("analysis:changed", regenerateAll); // new tempo/key: same seeds, rebuilt to fit
  syncControls();
  updateUI();
}

function syncControls() {
  document.querySelectorAll("[data-param]").forEach((el) => { el.value = state.params[el.dataset.param]; });
  document.querySelectorAll("[data-out]").forEach((el) => { el.textContent = fmt(state.params[el.dataset.out]); });
}

function applyVibe(id) {
  const vibe = VIBES.find((v) => v.id === id);
  if (!vibe) return;
  // Keep your grid and strictness choices; the pad sets everything else.
  state.params = { ...DEFAULT_PARAMS, ...vibe.params, grid: state.params.grid, strictness: state.params.strictness };
  state.vibe = id;
  syncControls();
  generate(["tops", "bass"]);
}

function generate(tracks) {
  if (!ready()) return updateUI("Wait for the loop analysis to finish first.");
  state.gen.history.push(tracks.map((t) => ({ track: t, prev: state.gen[t] })));
  if (state.gen.history.length > 30) state.gen.history.shift();
  for (const t of tracks) {
    const baseSeed = (Math.random() * 2 ** 32) >>> 0;
    const params = { ...state.params };
    state.gen[t] = { baseSeed, selected: 0, params, variations: generateVariations(t, view(), params, baseSeed) };
  }
  afterChange();
}

function regenerateAll() {
  if (!ready()) return;
  for (const [t] of TRACKS) {
    const g = state.gen[t];
    if (g) state.gen[t] = { ...g, variations: generateVariations(t, view(), g.params, g.baseSeed) };
  }
  afterChange();
}

function selectVariation(track, i) {
  if (!state.gen[track]) return;
  state.gen[track].selected = i;
  afterChange();
}

function undo() {
  const entry = state.gen.history.pop();
  if (!entry) return;
  entry.forEach(({ track, prev }) => { state.gen[track] = prev; });
  afterChange();
}

function afterChange() {
  set("gen", state.gen); // lets other modules (mixer, export, project save) react
  renderLayers();
  updateUI();
}

function renderLayers() {
  const a = state.analysis;
  if (!a || !a.bpm) return;
  const layers = [{ notes: a.notes, color: "--accent", checkKey: true }];
  for (const [t, color] of [["tops", "--accent2"], ["bass", "--bass"]]) {
    const g = state.gen[t];
    if (g) layers.push({ notes: g.variations[g.selected].notes, color, checkKey: false });
  }
  setRollData({ layers });
}

function updateUI(msg) {
  const ok = ready();
  $("cpStatus").textContent = msg || (ok ? "Pick a vibe, or tune the controls and press Add tops or Add bass." : "Load a loop and wait for the analysis to finish.");
  document.querySelectorAll("[data-vibe]").forEach((b) => b.setAttribute("aria-pressed", String(state.vibe === b.dataset.vibe)));
  document.querySelectorAll("[data-gen], [data-vibe]").forEach((b) => { b.disabled = !ok; });
  $("undoGen").disabled = !state.gen.history.length;
  for (const [t] of TRACKS) {
    const g = state.gen[t], row = $(`var-${t}`);
    row.hidden = !g;
    if (g) {
      row.querySelector(".chips").innerHTML = g.variations.map((v, i) =>
        `<button class="btn small chip" type="button" data-track="${t}" data-var="${i}" aria-pressed="${i === g.selected}">V${i + 1}</button>`).join("");
    }
    const body = document.querySelector(`.lane[data-lane="${t}"] .lane-body`);
    if (body) body.textContent = g
      ? `${g.variations[g.selected].notes.length} notes · variation ${g.selected + 1} of ${g.variations.length}`
      : `No ${t} yet. Pick a vibe or press Add ${t}.`;
  }
}
