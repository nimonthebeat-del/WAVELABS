// js/vibes.js – default parameters and the vibe pads. A pad just sets the sliders; you can fine-tune after.

export const DEFAULT_PARAMS = {
  density: 0.5,        // how many slots get a note (0-1)
  syncopation: 0.5,    // favour off-beats over downbeats (0-1)
  swing: 0,            // delays off-beat 16ths (0-1); only on the 1/16 grid
  humanize: 0.2,       // tiny timing and velocity variation (0-1, max about 12 ms)
  strictness: 1,       // 1 = scale and chord tones only; lower allows chromatic approach notes
  contour: 0,          // -1 falling, 0 flat, +1 rising melodic drift
  glide: 0.3,          // bass slide amount between different notes (0-1)
  topOctave: 4,        // lowest octave of the tops
  topRange: 17,        // tops range in semitones
  grid: "16",          // "16" = 1/16th, "triplet" = triplet 8ths
  topInstrument: "pluck", // pluck | keys | bell | lead | pad | kalimba   (sound arrives in Step 4)
  bassType: "clean sub",  // clean sub | 808 glide | distorted 808 | synth bass (Step 4)
};

export const VIBES = [
  { id: "afro-dancehall", label: "Afro-Dancehall", params: { density: 0.6, syncopation: 0.7, swing: 0.25, humanize: 0.3, contour: 0.1, glide: 0.2, topOctave: 4, topRange: 17, topInstrument: "pluck", bassType: "clean sub" } },
  { id: "dark-trap", label: "Dark Trap", params: { density: 0.35, syncopation: 0.5, swing: 0, humanize: 0.15, contour: -0.3, glide: 0.7, topOctave: 5, topRange: 14, topInstrument: "bell", bassType: "808 glide" } },
  { id: "drill", label: "Drill", params: { density: 0.45, syncopation: 0.8, swing: 0, humanize: 0.1, contour: -0.2, glide: 0.85, topOctave: 5, topRange: 14, topInstrument: "bell", bassType: "distorted 808" } },
  { id: "lo-fi", label: "Lo-Fi", params: { density: 0.4, syncopation: 0.35, swing: 0.55, humanize: 0.6, contour: 0, glide: 0, topOctave: 4, topRange: 14, topInstrument: "keys", bassType: "clean sub" } },
  { id: "rnb", label: "R&B", params: { density: 0.45, syncopation: 0.4, swing: 0.35, humanize: 0.45, contour: 0.2, glide: 0.1, topOctave: 4, topRange: 19, topInstrument: "keys", bassType: "synth bass" } },
  { id: "amapiano", label: "Amapiano", params: { density: 0.5, syncopation: 0.75, swing: 0.4, humanize: 0.35, contour: 0.15, glide: 0.1, topOctave: 4, topRange: 17, topInstrument: "kalimba", bassType: "synth bass" } },
  { id: "afrobeats", label: "Afrobeats", params: { density: 0.65, syncopation: 0.6, swing: 0.3, humanize: 0.3, contour: 0.2, glide: 0.1, topOctave: 4, topRange: 17, topInstrument: "pluck", bassType: "clean sub" } },
  { id: "gengetone", label: "Gengetone", params: { density: 0.55, syncopation: 0.65, swing: 0.15, humanize: 0.2, contour: -0.1, glide: 0.5, topOctave: 5, topRange: 14, topInstrument: "lead", bassType: "808 glide" } },
];
