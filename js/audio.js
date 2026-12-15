// js/audio.js – decoding, demo loop, WAV encoding, waveform + playback (Wavesurfer v7).
export const WAVESURFER_URL = "https://cdn.jsdelivr.net/npm/wavesurfer.js@7.8.0/dist/wavesurfer.esm.js";

// Decoding needs no user gesture and no live AudioContext, so use an offline one.
export async function decodeFile(file) {
  const bytes = await file.arrayBuffer();
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
}

// Mono, 22,050 Hz Float32Array – the format Basic Pitch and our analysis use.
export async function toMono22050(buffer) {
  const sr = 22050;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * sr)), sr);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start();
  return (await ctx.startRendering()).getChannelData(0);
}

// 4-bar demo loop at 96 BPM in A minor (Am - Dm - E - Am), rendered offline.
export async function makeDemoLoop() {
  const sr = 44100, bpm = 96, beat = 60 / bpm, dur = 16 * beat;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const out = ctx.createGain();
  out.gain.value = 0.7;
  out.connect(ctx.destination);
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);

  const tone = (type, midi, t, len, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = hz(midi);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  };
  const noise = ctx.createBuffer(1, sr, sr);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hit = (t, len, vol, type, freq) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(out); s.start(t, 0, len + 0.05);
  };
  const kick = (t) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.35);
  };

  const chords = [[57, 60, 64], [50, 53, 57], [52, 56, 59], [57, 60, 64]];
  const pattern = [0, 1, 2, 1, 2, 1, 0, 1];
  chords.forEach((c, i) => {
    const t0 = i * 4 * beat;
    pattern.forEach((p, k) => tone("triangle", c[p] + 12, t0 + (k * beat) / 2, 0.45, 0.22));
    tone("sine", c[0] - 12, t0, beat * 1.6, 0.5);
    tone("sine", c[0] - 12, t0 + 2.5 * beat, beat * 1.2, 0.4);
    kick(t0); kick(t0 + 2.5 * beat);
    hit(t0 + beat, 0.15, 0.35, "bandpass", 1800);
    hit(t0 + 3 * beat, 0.15, 0.35, "bandpass", 1800);
    for (let k = 0; k < 8; k++) hit(t0 + (k * beat) / 2, 0.05, 0.12, "highpass", 7000);
  });
  return ctx.startRendering();
}

// 16-bit PCM WAV (also reused for exports in Step 5).
export function audioBufferToWav(buffer) {
  const ch = buffer.numberOfChannels, len = buffer.length, sr = buffer.sampleRate;
  const ab = new ArrayBuffer(44 + len * ch * 2), v = new DataView(ab);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + len * ch * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, data[c][i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Blob([ab], { type: "audio/wav" });
}

// ---------- waveform + preview playback (Tone.js takes over playback in Step 4) ----------
let ws = null, blobUrl = null;
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export function destroyWaveform() {
  if (ws) { ws.destroy(); ws = null; }
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
}

export async function loadWaveform(container, blob) {
  const { default: WaveSurfer } = await import(WAVESURFER_URL);
  destroyWaveform();
  blobUrl = URL.createObjectURL(blob);
  ws = WaveSurfer.create({
    container, url: blobUrl, height: 56, normalize: true, barWidth: 2, barGap: 1, barRadius: 1,
    waveColor: cssVar("--muted"), progressColor: cssVar("--accent"), cursorColor: cssVar("--accent2"),
  });
  await new Promise((res, rej) => { ws.once("ready", res); ws.once("error", rej); });
}

export function recolorWaveform() {
  ws?.setOptions({ waveColor: cssVar("--muted"), progressColor: cssVar("--accent"), cursorColor: cssVar("--accent2") });
}

export const player = {
  ready: () => !!ws,
  play: () => ws?.play(),
  pause: () => ws?.pause(),
  stop() { ws?.pause(); ws?.setTime(0); },
  time: () => (ws ? ws.getCurrentTime() : 0),
  setTime: (t) => ws?.setTime(t),
  setVolume: (v) => ws?.setVolume(v),
  on: (evt, cb) => ws?.on(evt, cb),
};
