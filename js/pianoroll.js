// js/pianoroll.js – canvas piano roll. Layers let Steps 3-4 add Tops/Bass notes on top.
import { scalePcs, NOTE_NAMES } from "./analysis.js";

let canvas = null, ctx = null;
let data = { layers: [], duration: 1, bpm: null, key: null, message: "" };
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export function initRoll(cv) {
  canvas = cv;
  ctx = cv.getContext("2d");
  new ResizeObserver(drawRoll).observe(cv.parentElement);
}

// layers: [{ notes:[{midi,start,dur,amp}], color:"--accent", checkKey:true }]
export function setRollData(patch) {
  data = { ...data, ...patch };
  drawRoll();
}

export function drawRoll() {
  if (!canvas) return;
  const wrap = canvas.parentElement, dpr = window.devicePixelRatio || 1;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const all = data.layers.flatMap((l) => l.notes);
  let lo = 48, hi = 84;
  if (all.length) {
    lo = Math.min(...all.map((n) => n.midi)) - 2;
    hi = Math.max(...all.map((n) => n.midi)) + 2;
    if (hi - lo < 24) { const m = (hi + lo) / 2; lo = Math.floor(m - 12); hi = Math.ceil(m + 12); }
  }
  const rh = h / (hi - lo + 1);
  ctx.fillStyle = css("--bg"); ctx.fillRect(0, 0, w, h);

  for (let m = lo; m <= hi; m++) {
    const y = h - (m - lo + 1) * rh;
    if ([1, 3, 6, 8, 10].includes(m % 12)) { ctx.fillStyle = css("--panel"); ctx.fillRect(0, y, w, rh); }
    if (m % 12 === 0) {
      ctx.fillStyle = css("--muted"); ctx.font = "10px ui-monospace, monospace";
      ctx.fillText(`C${Math.floor(m / 12) - 1}`, 4, y + rh - 2);
    }
  }
  const dur = data.duration || 1;
  if (data.bpm) {
    const beat = 60 / data.bpm;
    for (let i = 0, t = 0; t < dur; i++, t = i * beat) {
      const x = (t / dur) * w;
      ctx.strokeStyle = css("--line"); ctx.globalAlpha = i % 4 === 0 ? 1 : 0.4;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const pcs = data.key ? scalePcs(data.key) : null;
  for (const layer of data.layers) {
    for (const n of layer.notes) {
      const out = layer.checkKey && pcs && !pcs.includes(n.midi % 12);
      ctx.globalAlpha = 0.45 + 0.55 * Math.min(1, n.amp ?? 0.8);
      ctx.fillStyle = css(out ? "--warn" : layer.color || "--accent");
      ctx.fillRect((n.start / dur) * w, h - (n.midi - lo + 1) * rh + 1, Math.max(2, (n.dur / dur) * w - 1), Math.max(2, rh - 2));
    }
  }
  ctx.globalAlpha = 1;

  if (data.message) {
    ctx.fillStyle = css("--muted"); ctx.font = "14px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(data.message, w / 2, h / 2); ctx.textAlign = "left";
  }
}
