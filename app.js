// app.js – UI shell wiring. Audio, analysis and generators plug in via
// the "loop:loaded" event and the state store in later steps.
import { state, set, on, emit, LANES, toggleMute, toggleSolo, isAudible, safeGet, safeSet } from "./js/state.js";

const $ = (id) => document.getElementById(id);
const MAX_MB = 50;

// ---------- theme ----------
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $("themeBtn").textContent = t === "dark" ? "Light mode" : "Dark mode";
  set("theme", t);
  safeSet("wls:theme", t);
}
$("themeBtn").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
applyTheme(safeGet("wls:theme", "dark") === "light" ? "light" : "dark");

// ---------- hero -> studio ----------
function showStudio() {
  set("view", "studio");
  $("hero").hidden = true;
  $("studio").hidden = false;
  $("loopInfo").hidden = false;
  $("loopName").textContent = state.loop.name;
}
function showHero() {
  stop();
  set("view", "hero");
  set("loop", null);
  $("fileInput").value = "";
  $("hero").hidden = false;
  $("studio").hidden = true;
  $("loopInfo").hidden = true;
}
$("newLoopBtn").addEventListener("click", showHero);

function showError(msg) {
  const el = $("dzError");
  el.textContent = msg;
  el.hidden = !msg;
}

function acceptFile(file) {
  showError("");
  if (!file) return;
  const okType = /\.(wav|mp3)$/i.test(file.name) || /audio\/(wav|x-wav|mpeg|mp3)/.test(file.type);
  if (!okType) return showError("That file isn't WAV or MP3. Export your loop as WAV or MP3 and try again.");
  if (file.size > MAX_MB * 1024 * 1024) return showError(`That file is over ${MAX_MB} MB. Trim the loop and try again.`);
  set("loop", { name: file.name, size: file.size, file, demo: false });
  showStudio();
  emit("loop:loaded", state.loop); // Step 2 listens here
}

$("fileInput").addEventListener("change", (e) => acceptFile(e.target.files[0]));
$("demoBtn").addEventListener("click", () => {
  showError("");
  set("loop", { name: "Demo loop", size: 0, file: null, demo: true });
  showStudio();
  emit("loop:loaded", state.loop); // Step 2 generates the demo audio
});

const dz = $("dropzone");
["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
dz.addEventListener("drop", (e) => acceptFile(e.dataTransfer.files[0]));
dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("fileInput").click(); } });

// ---------- lanes ----------
function buildLanes() {
  $("lanes").innerHTML = LANES.map(l => `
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
      <div class="lane-body">${laneHint(l.id)}</div>
    </div>`).join("");
}
function laneHint(id) {
  return {
    original: "Your loop appears here after analysis.",
    tops: "Generate tops in Step 3.",
    bass: "Generate bass in Step 3.",
    stems: "Separate stems in Step 4.",
  }[id];
}

$("lanes").addEventListener("click", (e) => {
  const laneEl = e.target.closest(".lane");
  if (!laneEl) return;
  const id = laneEl.dataset.lane;
  set("selectedLane", id);
  const act = e.target.dataset.act;
  if (act === "mute") toggleMute(id);
  if (act === "solo") toggleSolo(id);
});
$("lanes").addEventListener("input", (e) => {
  const act = e.target.dataset.act;
  if (act !== "vol" && act !== "pan") return;
  const id = e.target.closest(".lane").dataset.lane;
  set(`lanes.${id}.${act}`, parseFloat(e.target.value));
});

function renderLanes() {
  document.querySelectorAll(".lane").forEach(el => {
    const id = el.dataset.lane, l = state.lanes[id];
    el.classList.toggle("selected", state.selectedLane === id);
    el.classList.toggle("muted", !isAudible(id));
    const m = el.querySelector('[data-act="mute"]'), s = el.querySelector('[data-act="solo"]');
    m.classList.toggle("on-mute", l.mute); m.setAttribute("aria-pressed", l.mute);
    s.classList.toggle("on-solo", l.solo); s.setAttribute("aria-pressed", l.solo);
  });
}
on("change", renderLanes);

// ---------- transport (state only; audio engine arrives in Step 4) ----------
// Tone.start() will be called inside the first click/keypress handler in Step 4
// so mobile and desktop browsers allow audio.
let raf = 0, t0 = 0;
const LOOP_SECONDS = 8; // placeholder until the real loop length is known (Step 2)

function tick(now) {
  const p = (((now - t0) / 1000) % LOOP_SECONDS) / LOOP_SECONDS;
  const stack = $("stack"), head = parseFloat(getComputedStyle(stack).getPropertyValue("--head-w")) || 176;
  $("playhead").style.left = `${head + p * (stack.clientWidth - head)}px`;
  raf = requestAnimationFrame(tick);
}
function play() {
  if (state.playing) return;
  set("playing", true);
  $("playBtn").textContent = "Pause";
  t0 = performance.now();
  raf = requestAnimationFrame(tick);
  emit("transport:play");
}
function stop() {
  cancelAnimationFrame(raf);
  set("playing", false);
  $("playBtn").textContent = "Play";
  const head = parseFloat(getComputedStyle($("stack")).getPropertyValue("--head-w")) || 176;
  $("playhead").style.left = `${head}px`;
  emit("transport:stop");
}
$("playBtn").addEventListener("click", () => (state.playing ? stop() : play()));
$("stopBtn").addEventListener("click", stop);

// ---------- keyboard shortcuts ----------
document.addEventListener("keydown", (e) => {
  if (state.view !== "studio") return;
  if (e.target.closest("input, textarea, select")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === " ") { if (e.target.closest("button")) return; e.preventDefault(); state.playing ? stop() : play(); }
  else if (k === "m") toggleMute(state.selectedLane);
  else if (k === "s") toggleSolo(state.selectedLane);
  else if (e.key === "Escape") stop();
});

buildLanes();
renderLanes();
