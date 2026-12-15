// js/state.js – single source of truth for Wave Lab Studios.
// Later steps import { state, on, emit, set } from "./state.js".

export const LANES = [
  { id: "original", label: "Original loop" },
  { id: "tops",     label: "AI tops" },
  { id: "bass",     label: "AI bass" },
  { id: "stems",    label: "Stems" },
];

const laneDefaults = () =>
  Object.fromEntries(LANES.map(l => [l.id, { mute: false, solo: false, vol: 0.8, pan: 0 }]));

export const state = {
  view: "hero",            // "hero" | "studio"
  theme: "dark",
  playing: false,
  selectedLane: "original",
  loop: null,              // { name, size, file | null, demo }  (filled by Step 2)
  analysis: { bpm: null, key: null, chords: [], confidence: null }, // Step 2
  lanes: laneDefaults(),
};

// --- tiny event bus -------------------------------------------------------
const listeners = {};
export function on(evt, fn) { (listeners[evt] ||= []).push(fn); }
export function emit(evt, detail) { (listeners[evt] || []).forEach(fn => fn(detail)); }

// --- helpers --------------------------------------------------------------
export function set(path, value) {
  const keys = path.split(".");
  let o = state;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys.at(-1)] = value;
  emit("change", { path, value });
  emit("change:" + path, value);
}

export function toggleMute(id) { set(`lanes.${id}.mute`, !state.lanes[id].mute); }
export function toggleSolo(id) { set(`lanes.${id}.solo`, !state.lanes[id].solo); }

// A lane is audible if not muted, and (no solos active OR it is soloed).
export function isAudible(id) {
  const anySolo = LANES.some(l => state.lanes[l.id].solo);
  const l = state.lanes[id];
  return !l.mute && (!anySolo || l.solo);
}

// localStorage can throw (private mode, blocked storage) – never let it crash the app.
export function safeGet(key, fallback = null) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
export function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
