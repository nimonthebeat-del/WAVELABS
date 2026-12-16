// js/generate.js – scale-locked tops and chord-locked bass. Pure functions, no DOM.
// Input `a` is the analysis: { key, chords:[{root,quality}], duration }.
// Every note lands on the 1/16 (or triplet) grid; the only offsets are swing and a tiny humanize jitter.
import { mod12, clamp, scalePcs, chordPcs, chordRoot, rng, pitchesIn, nearest, weightedPick } from "./theory.js";

const slotsPerBar = (grid) => (grid === "triplet" ? 12 : 16);
const isStrong = (i, grid) => (grid === "triplet" ? i % 3 === 0 : i % 4 === 0);
const isMedium = (i, grid) => grid === "16" && i % 2 === 0 && i % 4 !== 0;

function slotProb(i, p, scale = 1) {
  const s = p.syncopation;
  const w = isStrong(i, p.grid) ? 1.2 - 0.6 * s : isMedium(i, p.grid) ? 0.7 + 0.2 * s : 0.4 + 0.5 * s;
  return clamp(p.density * w * scale, 0, 0.95);
}

function rhythm(p, rand, n, scale, minNotes) {
  const hits = Array.from({ length: n }, (_, i) => rand() < slotProb(i, p, scale));
  while (hits.filter(Boolean).length < minNotes) {
    let best = -1, bp = -1;
    for (let i = 0; i < n; i++) if (!hits[i]) { const v = slotProb(i, p, scale) + rand() * 0.2; if (v > bp) { bp = v; best = i; } }
    if (best < 0) break;
    hits[best] = true;
  }
  return hits;
}

// Turns slot events into timed notes, applies swing/humanize, and sets overlap-free durations.
function place(events, a, p, rand, opts) {
  const bars = a.chords.length, n = slotsPerBar(p.grid), barLen = a.duration / bars;
  const step = barLen / n, beat = barLen / 4;
  const maxJitter = Math.min(0.012, step * 0.1);
  const notes = events
    .map((e) => {
      const q = (e.bar * n + e.slot) * step;
      const delay = p.grid === "16" && e.slot % 2 === 1 ? p.swing * step * 0.5 : 0;
      const jitter = (rand() * 2 - 1) * p.humanize * maxJitter;
      return { midi: e.midi, q, bar: e.bar, start: Math.max(0, q + delay + jitter),
        amp: clamp(e.amp + (rand() * 2 - 1) * p.humanize * 0.12, 0.2, 1), ...e.extra };
    })
    .sort((x, y) => x.start - y.start);
  notes.forEach((nt, i) => {
    const room = (i + 1 < notes.length ? notes[i + 1].start : a.duration) - nt.start;
    nt.dur = Math.min(room * opts.legato, opts.maxBeats * beat);
  });
  return notes.filter((nt) => nt.dur > 0.005);
}

export function genTops(a, p, seed) {
  const rand = rng(seed), bars = a.chords.length, n = slotsPerBar(p.grid);
  const scale = scalePcs(a.key);
  const lo = 12 * (p.topOctave + 1), hi = lo + p.topRange, mid = (lo + hi) / 2;
  const cache = {}, events = [];
  let prev = Math.round(mid);

  for (let bar = 0; bar < bars; bar++) {
    const ct = chordPcs(a.chords[bar], a.key);
    const all = pitchesIn(lo, hi, [...new Set([...scale, ...ct])]); // scale + this bar's chord tones
    const chordC = pitchesIn(lo, hi, ct);
    let hits;
    if (bar >= 2 && cache[bar % 2]) hits = cache[bar % 2].map((h) => (rand() < 0.12 ? !h : h));
    if (!hits || hits.filter(Boolean).length < 2) hits = rhythm(p, rand, n, 1, 2);
    cache[bar % 2] = hits;

    hits.forEach((h, i) => {
      if (!h) return;
      const strong = isStrong(i, p.grid);
      const steps = [-3, -2, -1, 0, 1, 2, 3];
      const pressure = clamp((prev - mid) / ((hi - lo) / 2 || 1), -1, 1);
      const weights = steps.map((s) => {
        const base = { 0: 1.5, 1: 4, 2: 3, 3: 1.2 }[Math.abs(s)], dir = Math.sign(s);
        return base * (1 + p.contour * dir * 0.8) * (1 - 0.6 * pressure * dir);
      });
      const idx = clamp(nearest(all, prev) + weightedPick(rand, steps, weights), 0, all.length - 1);
      let m = all[idx];
      if (strong) m = chordC[nearest(chordC, m)]; // downbeats always land on chord tones
      prev = m;
      events.push({ bar, slot: i, midi: m, strong, amp: strong ? 0.9 : isMedium(i, p.grid) ? 0.75 : 0.6, extra: {} });
    });
  }

  // Optional chromatic approach notes (only when strictness < 1): a half-step into the next downbeat.
  if (p.strictness < 1) {
    for (let i = 0; i + 1 < events.length; i++) {
      if (!events[i].strong && events[i + 1].strong && rand() < (1 - p.strictness) * 0.35) {
        events[i].midi = events[i + 1].midi + (rand() < 0.5 ? -1 : 1);
        events[i].extra = { chromatic: true };
      }
    }
  }
  return place(events, a, p, rand, { legato: 0.9, maxBeats: 1.5 });
}

export function genBass(a, p, seed) {
  const rand = rng((seed ^ 0x9e3779b9) >>> 0), bars = a.chords.length, n = slotsPerBar(p.grid);
  const cache = {}, events = [];

  for (let bar = 0; bar < bars; bar++) {
    const chord = a.chords[bar];
    const root = 28 + mod12(chordRoot(chord, a.key) - 28); // E1..D#2 keeps the bass in the sub range
    const minor = chord && chord.root != null ? chord.quality === "min" : a.key.mode === "minor";
    const choices = [0, 12, 7, minor ? 3 : 4];

    let pattern = bar >= 2 ? cache[bar % 2] : null; // groove repeats every two bars
    if (!pattern) {
      pattern = [{ slot: 0, choice: 0 }];
      let last = 0;
      for (let i = 1; i < n; i++) {
        if (i - last >= 2 && rand() < slotProb(i, p, 0.55)) {
          pattern.push({ slot: i, choice: weightedPick(rand, [0, 1, 2, 3], [0.55, 0.2, 0.2, p.density > 0.7 ? 0.05 : 0]) });
          last = i;
        }
      }
      cache[bar % 2] = pattern;
    }
    pattern.forEach(({ slot, choice }) =>
      events.push({ bar, slot, midi: root + choices[choice], amp: slot === 0 ? 0.95 : 0.8, extra: {} }));
  }

  const notes = place(events, a, { ...p, humanize: p.humanize * 0.4 }, rand, { legato: 0.97, maxBeats: 4 });
  notes.forEach((nt, i) => {
    nt.glide = i > 0 && p.glide > 0 && nt.midi !== notes[i - 1].midi ? Math.min(p.glide * 0.15, nt.dur * 0.6) : 0;
  });
  return notes;
}

// Four reproducible variations. Variation 1 uses your exact settings; the others nudge density.
export function generateVariations(track, a, params, baseSeed, count = 4) {
  const fn = track === "tops" ? genTops : genBass;
  return Array.from({ length: count }, (_, i) => {
    const seed = (baseSeed + i * 7919) >>> 0;
    const p = i === 0 ? params : { ...params, density: clamp(params.density + (i % 2 ? 0.08 : -0.08) * Math.ceil(i / 2), 0.1, 1) };
    return { id: i, seed, notes: fn(a, p, seed) };
  });
}
