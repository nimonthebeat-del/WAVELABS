// js/theory.js – pure music-theory helpers (no DOM, so they can be unit-tested in Node).

export const mod12 = (n) => ((n % 12) + 12) % 12;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function scalePcs(key) {
  const base = key.mode === "minor" ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return base.map((i) => mod12(i + key.tonic));
}

// Chord tones for a detected chord; falls back to the key's tonic triad if a bar had no clear chord.
export function chordPcs(chord, key) {
  const root = chord && chord.root != null ? chord.root : key.tonic;
  const minor = chord && chord.root != null ? chord.quality === "min" : key.mode === "minor";
  return (minor ? [0, 3, 7] : [0, 4, 7]).map((i) => mod12(i + root));
}

export function chordRoot(chord, key) {
  return chord && chord.root != null ? chord.root : key.tonic;
}

// Small seeded random generator so a variation can be reproduced from its seed.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pitchesIn(lo, hi, pcs) {
  const out = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(mod12(m))) out.push(m);
  return out;
}

export function nearest(list, target) {
  let best = 0;
  for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - target) < Math.abs(list[best] - target)) best = i;
  return best;
}

export function weightedPick(rand, items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}
