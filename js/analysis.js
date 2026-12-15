// js/analysis.js – BPM, key, chords and polyphonic note extraction, all in the browser.
import { toMono22050 } from "./audio.js";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const SR = 22050;
const BP_VERSION = "1.0.1";
const BP_MODULES = [
  `https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@${BP_VERSION}/+esm`,
  `https://esm.sh/@spotify/basic-pitch@${BP_VERSION}`,
];
const BP_MODEL = `https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@${BP_VERSION}/model/model.json`;

const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

let cache = { frames: [], notes: [], duration: 0 }; // lets overrides re-run chords cheaply

export const keyName = (tonic, mode) => `${NOTE_NAMES[tonic]} ${mode}`;
export const scalePcs = (key) =>
  (key.mode === "minor" ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => (i + key.tonic) % 12);

// ---------- FFT + chroma ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k, b = a + h;
        const vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

function chromaFrames(mono) {
  const N = 4096, hop = 2048, max = Math.min(mono.length, 60 * SR);
  const lo = Math.ceil((100 * N) / SR), hi = Math.floor((2000 * N) / SR);
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const pcOf = []; // bin -> pitch class
  for (let k = lo; k <= hi; k++) pcOf[k] = ((Math.round(69 + 12 * Math.log2((k * SR) / N / 440)) % 12) + 12) % 12;
  const frames = [];
  for (let s = 0; s + N <= max; s += hop) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = mono[s + i] * win[i];
    fft(re, im);
    const c = new Array(12).fill(0);
    for (let k = lo; k <= hi; k++) c[pcOf[k]] += Math.log1p(100 * Math.hypot(re[k], im[k]));
    const sum = c.reduce((a, b) => a + b, 0) || 1;
    frames.push({ t: (s + N / 2) / SR, chroma: c.map((v) => v / sum) });
  }
  return frames;
}

// ---------- tempo ----------
function detectTempo(mono, duration) {
  const hop = 256, win = 512, fps = SR / hop;
  const n = Math.min(Math.floor((mono.length - win) / hop), Math.floor(60 * fps));
  const env = new Float32Array(Math.max(n, 0));
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < win; j++) { const x = mono[i * hop + j]; s += x * x; }
    env[i] = Math.log1p(50 * Math.sqrt(s / win));
  }
  const onset = new Float32Array(env.length);
  let energy = 0;
  for (let i = 1; i < env.length; i++) { onset[i] = Math.max(0, env[i] - env[i - 1]); energy += onset[i] * onset[i]; }
  const ac = (L) => { let s = 0; for (let i = 0; i + L < onset.length; i++) s += onset[i] * onset[i + L]; return s / (energy || 1); };
  let best = { bpm: 100, score: -1, raw: 0 };
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    const raw = ac(Math.round(lag));
    const score = (raw + 0.5 * ac(Math.round(2 * lag))) * Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.7) ** 2);
    if (score > best.score) best = { bpm, score, raw };
  }
  const strength = clamp(best.raw * 1.5, 0, 1);
  // Loops are usually whole bars: snap to the bar-aligned tempo closest to the estimate.
  let snap = null;
  for (let bars = 1; bars <= 32; bars++) {
    const b = (bars * 4 * 60) / duration;
    if (b < 60 || b > 200) continue;
    const d = Math.abs(Math.log2(b / best.bpm));
    if (!snap || d < snap.d) snap = { bpm: b, bars, d };
  }
  if (snap && snap.d < 0.08) {
    return { bpm: Math.round(snap.bpm * 10) / 10, bars: snap.bars, confidence: clamp(0.75 + 0.25 * strength, 0, 1) };
  }
  return { bpm: Math.round(best.bpm * 10) / 10, bars: Math.max(1, Math.round((duration * best.bpm) / 240)), confidence: clamp(0.2 + 0.5 * strength, 0, 0.6) };
}

// ---------- chroma helpers, key, chords ----------
function windowChroma(t0, t1) {
  const c = new Array(12).fill(0);
  if (cache.notes.length >= 8) {
    for (const n of cache.notes) {
      const ov = Math.min(t1, n.start + n.dur) - Math.max(t0, n.start);
      if (ov > 0) c[n.midi % 12] += ov * (n.amp || 0.7) * (n.midi < 52 ? 1.5 : 1);
    }
  } else {
    let count = 0;
    for (const f of cache.frames) if (f.t >= t0 && f.t < t1) { f.chroma.forEach((v, i) => (c[i] += v)); count++; }
    if (count) for (let i = 0; i < 12; i++) c[i] /= count;
  }
  const sum = c.reduce((a, b) => a + b, 0);
  return { chroma: sum ? c.map((v) => v / sum) : c, energy: sum };
}

function corr(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db || 1);
}

export function detectKey(chroma) {
  const scores = [];
  for (let t = 0; t < 12; t++) for (const [mode, prof] of [["major", MAJ], ["minor", MIN]]) {
    scores.push({ tonic: t, mode, r: corr(chroma, chroma.map((_, i) => prof[(i - t + 12) % 12])) });
  }
  scores.sort((a, b) => b.r - a.r);
  const [best, second] = scores;
  return {
    tonic: best.tonic, mode: best.mode, name: keyName(best.tonic, best.mode),
    confidence: clamp(best.r * 0.6 + (best.r - second.r) * 4, 0, 1),
    alt: keyName(second.tonic, second.mode), // relative major/minor is the usual confusion
  };
}

const QUALITIES = [{ q: "maj", iv: [0, 4, 7], sfx: "" }, { q: "min", iv: [0, 3, 7], sfx: "m" }];

export function rebuildChords(bpm) {
  const { duration } = cache;
  const bars = Math.max(1, Math.round((duration * bpm) / 240)), barLen = duration / bars;
  const out = [];
  for (let b = 0; b < bars; b++) {
    const { chroma, energy } = windowChroma(b * barLen, (b + 1) * barLen);
    let best = null;
    if (energy > 0) for (let r = 0; r < 12; r++) for (const { q, iv, sfx } of QUALITIES) {
      const tones = iv.map((i) => (i + r) % 12);
      const inT = tones.reduce((s, p) => s + chroma[p], 0);
      const score = inT - 0.6 * (1 - inT) + 0.3 * chroma[r];
      if (!best || score > best.score) best = { score, root: r, quality: q, name: NOTE_NAMES[r] + sfx };
    }
    out.push({ bar: b, start: b * barLen, end: (b + 1) * barLen, ...(best || { root: null, quality: null, name: "–" }) });
  }
  return out;
}

export const progressionText = (chords) => chords.map((c) => c.name).join(" – ");

// ---------- Basic Pitch note transcription (falls back gracefully) ----------
async function extractNotes(mono, onProgress) {
  for (const url of BP_MODULES) {
    try {
      const bp = await import(url);
      const frames = [], onsets = [], contours = [];
      const model = new bp.BasicPitch(BP_MODEL);
      await model.evaluateModel(mono, (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c); }, onProgress);
      const raw = bp.noteFramesToTime(bp.addPitchBendsToNoteEvents(contours, bp.outputToNotesPoly(frames, onsets, 0.25, 0.25, 5)));
      return { ok: true, notes: raw.map((n) => ({ midi: n.pitchMidi, start: n.startTimeSeconds, dur: n.durationSeconds, amp: n.amplitude })) };
    } catch (e) { console.warn("Basic Pitch failed from", url, e); }
  }
  return { ok: false, notes: [] };
}

// ---------- orchestrator ----------
export async function analyzeLoop(buffer, onStatus = () => {}) {
  const duration = buffer.duration;
  onStatus("Listening for tempo and key…");
  const mono = await toMono22050(buffer);
  const frames = chromaFrames(mono);
  const tempo = detectTempo(mono, duration);

  onStatus("Transcribing notes…");
  const nr = await extractNotes(mono, (p) => onStatus(`Transcribing notes… ${Math.round(p * 100)}%`));
  cache = { frames, notes: nr.notes, duration };

  const key = detectKey(windowChroma(0, duration).chroma);
  const chords = rebuildChords(tempo.bpm);
  return {
    bpm: tempo.bpm, bpmConfidence: tempo.confidence, bars: tempo.bars,
    key, chords, progression: progressionText(chords),
    notes: nr.notes, notesOk: nr.ok, duration,
    bpmManual: false, keyManual: false,
  };
}
