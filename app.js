// app.js – UI wiring + loop loading pipeline (Step 2). Replaces the Step 1 version.
import { state, set, on, emit, LANES, toggleMute, toggleSolo, isAudible, safeGet, safeSet } from "./js/state.js";
import { decodeFile, makeDemoLoop, audioBufferToWav, loadWaveform, destroyWaveform, recolorWaveform, player } from "./js/audio.js";
import { analyzeLoop } from "./js/analysis.js";
import { initRoll, setRollData, drawRoll } from "./js/pianoroll.js";
import { initOverrides, renderAnalysis, setStatus } from "./js/overrides.js";
import { initCoproducer } from "./js/coproducer.js";

const $ = (id) => document.getElementById(id);
const MAX_MB = 50;
let loadToken = 0;

// ---------- theme ----------
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $("themeBtn").textContent = t === "dark" ? "Light mode" : "Dark mode";
  set("theme", t);
  safeSet("wls:theme", t);
}
$("themeBtn").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
on("change:theme", () => { recolorWaveform(); drawRoll(); });
applyTheme(safeGet("wls:theme", "dark") === "light" ? "light" : "dark");

// ---------- hero <-> studio ----------
function showStudio() {
  set("view", "studio");
  $("hero").hidden = true; $("studio").hidden = false; $("loopInfo").hidden = false;
  $("loopName").textContent = state.loop.name;
}
function showHero() {
  loadToken++;
  stop();
  destroyWaveform();
  set("view", "hero"); set("loop", null);
  set("analysis", { bpm: null, key: null, chords: [], progression: "" });
  $("fileInput").value = "";
  ["rBpm", "rKey", "rChords"].forEach((id) => ($(id).textContent = "–"));
  setStatus("");
  $("hero").hidden = false; $("studio").hidden = true; $("loopInfo").hidden = true;
}
$("newLoopBtn").addEventListener("click", showHero);

function showError(msg) { const el = $("dzError"); el.textContent = msg; el.hidden = !msg; }

function acceptFile(file) {
  showError("");
  if (!file) return;
  const okType = /\.(wav|mp3)$/i.test(file.name) || /audio\/(wav|x-wav|mpeg|mp3)/.test(file.type);
  if (!okType) return showError("That file isn't WAV or MP3. Export your loop as WAV or MP3 and try again.");
  if (file.size > MAX_MB * 1024 * 1024) return showError(`That file is over ${MAX_MB} MB. Trim the loop and try again.`);
  startLoad({ name: file.name, size: file.size, file, demo: false });
}
$("fileInput").addEventListener("change", (e) => acceptFile(e.target.files[0]));
$("demoBtn").addEventListener("click", () => { showError(""); startLoad({ name: "Demo loop", size: 0, file: null, demo: true }); });

const dz = $("dropzone");
["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
dz.addEventListener("drop", (e) => acceptFile(e.dataTransfer.files[0]));
dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("fileInput").click(); } });

// ---------- loading pipeline: decode -> waveform -> analyze -> piano roll ----------
const originalBody = () => document.querySelector('.lane[data-lane="original"] .lane-body');

async function startLoad(loop) {
  const token = ++loadToken;
  set("loop", loop);
  showStudio();
  setStatus("Decoding audio…");
  setRollData({ layers: [], bpm: null, key: null, message: "Analyzing your loop…" });
  originalBody().textContent = "Loading…";

  let buffer;
  try {
    buffer = loop.demo ? await makeDemoLoop() : await decodeFile(loop.file);
  } catch (e) {
    console.error(e);
    if (token !== loadToken) return;
    showHero();
    return showError("Couldn't read that audio file. Re-export it as a standard WAV or MP3 and try again.");
  }
  if (token !== loadToken) return;
  loop.buffer = buffer; loop.duration = buffer.duration;
  emit("loop:loaded", loop);

  try {
    await loadWaveform($("waveform"), loop.demo ? audioBufferToWav(buffer) : loop.file);
    player.on("finish", () => { if (state.playing) { player.setTime(0); player.play(); } });
    player.on("timeupdate", updatePlayhead);
    applyLaneAudio();
  } catch (e) {
    console.error(e);
    $("waveform").textContent = "Waveform couldn't load. Check your connection and reload.";
  }
  if (token !== loadToken) return;

  try {
    const a = await analyzeLoop(buffer, setStatus);
    if (token !== loadToken) return;
    set("analysis", a);
    renderAnalysis();
    setRollData({
      layers: [{ notes: a.notes, color: "--accent", checkKey: true }],
      duration: a.duration, bpm: a.bpm, key: a.key,
      message: a.notes.length ? "" : a.notesOk ? "No notes detected" : "Note transcription unavailable (tempo, key and chords still work)",
    });
    originalBody().textContent = `${a.bars} bar${a.bars > 1 ? "s" : ""} · ${a.bpm} BPM · ${a.key.name}`;
    setStatus(a.notesOk ? "" : "Note model didn't load – using audio analysis only");
    emit("analysis:ready", a);
  } catch (e) {
    console.error(e);
    setStatus("Analysis failed – set tempo and key by hand");
    setRollData({ message: "" });
  }
}
on("analysis:changed", (a) => setRollData({ bpm: a.bpm, key: a.key }));

// ---------- lanes ----------
const laneHint = { original: "Your loop appears here after analysis.", tops: "Generate tops in Step 3.", bass: "Generate bass in Step 3.", stems: "Separate stems in Step 4." };

function buildLanes() {
  $("lanes").innerHTML = LANES.map((l) => `
    <div class="lane" data-lane="${l.id}">
      <div class="lane-head">
        <span class="lane-title">${l.label}</span>
        <div class="lane-btns">
          <button class="btn small" data-act="mute" aria-pressed="false" title="Mute (M)">M</button>
          <button class="btn small" data-act="solo" aria-pressed="false" title="Solo (S)">S</button>
        </div>
        <div class="lane-sliders">
          <span>Vol</span><input type="range" min="0" max="1" step="0.01" value="${state.lanes[l.id].vol}" data-act="vol" aria-label="${l.label} volume">
          <span>Pan</span><input type="range" min="-1" max="1" step="0.01" value="${state.lanes[l.id].pan}" data-act="pan" aria-label="${l.label} pan">
        </div>
      </div>
      <div class="lane-body">${laneHint[l.id]}</div>
    </div>`).join("");
}
$("lanes").addEventListener("click", (e) => {
  const laneEl = e.target.closest(".lane");
  if (!laneEl) return;
  const id = laneEl.dataset.lane;
  set("selectedLane", id);
  if (e.target.dataset.act === "mute") toggleMute(id);
  if (e.target.dataset.act === "solo") toggleSolo(id);
});
$("lanes").addEventListener("input", (e) => {
  const act = e.target.dataset.act;
  if (act !== "vol" && act !== "pan") return;
  set(`lanes.${e.target.closest(".lane").dataset.lane}.${act}`, parseFloat(e.target.value));
});

function renderLanes() {
  document.querySelectorAll(".lane").forEach((el) => {
    const id = el.dataset.lane, l = state.lanes[id];
    el.classList.toggle("selected", state.selectedLane === id);
    el.classList.toggle("muted", !isAudible(id));
    const m = el.querySelector('[data-act="mute"]'), s = el.querySelector('[data-act="solo"]');
    m.classList.toggle("on-mute", l.mute); m.setAttribute("aria-pressed", l.mute);
    s.classList.toggle("on-solo", l.solo); s.setAttribute("aria-pressed", l.solo);
  });
}
// Original lane volume/mute/solo drive the preview player now; pan arrives with the Tone.js mixer (Step 4).
function applyLaneAudio() { player.setVolume(isAudible("original") ? state.lanes.original.vol : 0); }
on("change", () => { renderLanes(); applyLaneAudio(); });

// ---------- transport (Wavesurfer preview now; Tone.js in Step 4) ----------
let raf = 0;
const headW = () => parseFloat(getComputedStyle($("stack")).getPropertyValue("--head-w")) || 176;

function updatePlayhead() {
  const dur = state.loop?.duration || 1, stack = $("stack");
  const p = Math.min(1, player.time() / dur);
  $("playhead").style.left = `${headW() + p * (stack.clientWidth - headW())}px`;
}
function tick() { updatePlayhead(); raf = requestAnimationFrame(tick); }

function play() {
  if (state.playing || !player.ready()) return;
  set("playing", true);
  $("playBtn").textContent = "Pause";
  player.play();
  raf = requestAnimationFrame(tick);
  emit("transport:play");
}
function pause() {
  cancelAnimationFrame(raf);
  player.pause();
  set("playing", false);
  $("playBtn").textContent = "Play";
}
function stop() {
  pause();
  player.stop();
  $("playhead").style.left = `${headW()}px`;
  emit("transport:stop");
}
$("playBtn").addEventListener("click", () => (state.playing ? pause() : play()));
$("stopBtn").addEventListener("click", stop);

// ---------- keyboard shortcuts ----------
document.addEventListener("keydown", (e) => {
  if (state.view !== "studio") return;
  if (e.target.closest("input, textarea, select")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === " ") { if (e.target.closest("button")) return; e.preventDefault(); state.playing ? pause() : play(); }
  else if (k === "m") toggleMute(state.selectedLane);
  else if (k === "s") toggleSolo(state.selectedLane);
  else if (e.key === "Escape") stop();
});

buildLanes();
renderLanes();
initOverrides();
initRoll($("rollCanvas"));
initCoproducer();
