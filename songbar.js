// The strip where a reference song is dropped, shown and picked apart. Measuring it is song.js's job.
"use strict";
let songCut = null, songMade = "", songUnits = null, songKey = "", songBusy = null, songNote = "", songSound = null;
const songBox = $("#song");
const songRow = (label, x, tip) => `<div class="sm" data-tip="${tip}"><span>${label}</span><div class="code"><i style="--x:${Math.round(x * 100)}%"></i></div><b>${Math.round(x * 100)}</b></div>`;
const songTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const songStyle = () => D.profiles[S.blend > .5 ? S.profB : S.profA].name;

function renderSong() {
  if (!songBox || !S || !D) return;
  const s = S.song;
  if (s && s.data !== songKey) { songKey = s.data; songUnits = Song.unpack(s); }
  if (!s) { songKey = ""; songUnits = null; }
  const live = M ? M.bpm : 0, off = s && live && Math.abs(live / s.bpm - 1) > .01;
  const ed = !window.Phone && S.editing;      // the phone has a place of its own for this
  const made = JSON.stringify([ed, !s && songStyle(), s && [s.data.length, s.name, s.a, s.b, s.bpm, s.energy, s.key], songBusy, songNote, off && Math.round(live), !!songSound]);
  if (made === songMade) return;
  songMade = made;
  const file = '<input type="file" id="songFile" accept="audio/*,.mp3,.wav,.aif,.aiff,.m4a,.flac,.autopilot,.json" hidden>';
  songBox.classList.toggle("editing", !!ed);
  if (ed) songBox.innerHTML = `<div class="ask"><span>Editing</span><b>${esc(ed.name)}</b><span>${ed.changed ? "Changed. The saved copy stays as it was until you save." : "Same as the saved copy."}</span><button class="go" data-edit="replace" aria-disabled="${!ed.changed}" data-tip="Replace the saved copy with what you hear now">Save over it</button><button class="quiet" data-edit="edit" aria-disabled="${!ed.changed}" data-tip="Drop the changes and load the saved copy again. Undo brings them back.">Go back to last save</button><button class="quiet" data-edit="done" data-tip="Stop editing. What you hear stays, and the saved copy isn't touched.">Done</button></div>`;
  else if (songBusy) songBox.innerHTML = `<div class="ask"><b>Listening to ${esc(songBusy.name)}</b><div class="dial"><div class="code" style="width:420px"><i style="--x:${songBusy.done}%"></i></div><b>${songBusy.done}</b></div></div>`;
  else if (!s) songBox.innerHTML = `<div class="ask"><b>Drop a song here to randomize from it</b><button class="go" id="songPick">Choose a file</button><span>${esc(songNote || "Its pace, key, energy and texture become the base.")}</span><i class="or">or</i><button class="quiet" data-act="stylebase" data-tip="Builds a new track in the chosen style, or the blend of two. Locks stay, and Undo takes it back.">Start from ${esc(songStyle())}</button></div>${file}`;
  else {
    const mode = s.modes.indexOf(Math.max(...s.modes)), all = s.a === 0 && s.b >= songUnits.units.length, sec = q => songTime(q / songUnits.units.length * s.secs);
    songBox.innerHTML = `<div class="who"><b data-tip="${esc(s.name)}">${esc(s.name)}</b><span>${esc(songNote) || (all ? "Whole song" : `${sec(s.a)} to ${sec(s.b)}`)}</span>
      <div><button class="quiet" id="songPick">Replace</button><button class="quiet" id="songOff" data-tip="Go back to the styles. The sounds you have now stay.">Remove</button></div></div>
      <canvas id="songMap" tabindex="0" role="img" aria-label="The song over time. Drag to randomize from one part of it, double-click for the whole song."></canvas>
      <div class="facts"><div><div class="num">${+s.bpm.toFixed(1)}<small>BPM</small></div>${songSound ? '<span class="half"><button class="quiet" data-times=".5" data-tip="Half this tempo">\u00f72</button><button class="quiet" data-times="2" data-tip="Double this tempo">\u00d72</button></span>' : ""}</div>
      <div><div class="num">${KEYS[s.key]} <small>${esc(D.modes[mode].name)}</small></div>${off ? `<button class="quiet" data-tempo="${s.bpm}" data-tip="${Bridge.live ? "Live is" : "Playing"} at ${Math.round(live)} BPM. This changes it to the song's tempo.">Set ${Math.round(s.bpm)} BPM</button>` : s.sure < .1 ? '<small class="hint">Key unclear</small>' : ""}</div></div>
      <div class="meters">${songRow("Energy", s.energy, "How loud, busy and driving it is")}${songRow("Density", s.busy, "How many hits land in each bar")}${songRow("Bright", s.bright, "Dark to bright: filters and tone follow this")}${songRow("Grit", s.hiss, "Clean to noisy: noise, drive and folding follow this")}${songRow("Space", s.sustain, "How full the gaps are: reverb, delay and tails follow this")}${songRow("Width", s.width, "Mono to wide")}</div>
      <button class="go" data-act="songbase" data-tip="Make another fresh start from this song. Undo takes it back.">Rebuild</button>${file}`;
  }
  drawSong();
}

function drawSong() {
  const c = $("#songMap"); if (!c || !songUnits) return;
  const [g, w, h] = pen(c), u = songUnits.units, n = u.length, bw = w / n, [a, b] = songCut || [S.song.a, S.song.b];
  // One column per stretch of bars: height is loudness, the three blocks are low, middle and high hits.
  u.forEach((x, i) => {
    const on = i >= a && i < b, tall = Math.max(2, x.v[0] ** 1.4 * (h - 16));
    for (let q = 0; q < 3; q++) {
      let s = 0; for (let j = 0; j < 16; j++) s += x.steps[q * 16 + j] / 16;
      const y0 = h - 14 - tall * (q + 1) / 3;
      g.fillStyle = on ? ink(.3 + .7 * clamp(s * 1.7, 0, 1)) : ink(.13);
      g.fillRect(i * bw, y0, Math.max(1, bw - 1), Math.max(.7, tall / 3 - .8));
    }
  });
  g.fillStyle = INK; g.fillRect(a * bw, h - 11, (b - a) * bw - 1, 2);
  g.fillStyle = ink(.66); g.textAlign = "left"; g.fillText("0:00", 0, h);
  g.textAlign = "right"; g.fillText(songTime(S.song.secs), w, h);
}

// ---- measuring and handing over ------------------------------------------------------
function useSong(name, d, a, b) {
  const st = Song.style(d, a, b), clean = name.replace(/["\\\u0000-\u001f]/g, " ").slice(0, 120);
  const data = d.packed || (d.packed = Song.pack(d));
  send("song " + JSON.stringify({ name: clean, bpm: Math.round(d.bpm * 100) / 100, steady: Math.round(d.steady * 1000) / 1000, swing: Math.round(d.swing * 10) / 10, secs: Math.round(d.secs), per: d.per, data, ...st }));
  // The preview has no Live to follow, so it takes the song's tempo.
  if (!Bridge.live) send(`tempo ${clamp(d.bpm, 30, 240).toFixed(1)}`);
}
const songWhy = e => ({ short: "That file is too short to measure. Use at least 4 seconds.", silent: "That file is silent." })[e.message] || "That file couldn't be read. Try MP3, WAV, AIFF, M4A or FLAC.";
async function takeSong(name, work) {
  if (songBusy) return;
  songNote = ""; songBusy = { name, done: 0 }; renderSong();
  try {
    const d = await work(x => { const done = Math.round(x * 100); if (done !== songBusy.done) { songBusy.done = done; renderSong(); } });
    songBusy = null; useSong(name, d);
  } catch (e) { songBusy = null; songNote = songWhy(e); console.warn(e); }
  renderSong();
}
// A setup saved by the plugin or the phone app opens the same way as a song: drop it or choose it.
const isSetup = f => /\.(autopilot|json|txt)$/i.test(f.name) && f.size < 8e6;
async function takeSetup(f) {
  try {
    const text = await f.text(), j = JSON.parse(text);
    if (!j.state?.params) throw 0;
    songNote = ""; songSound = null; send("open " + text);
    if (!Bridge.live && j.bpm) send(`tempo ${clamp(j.bpm, 30, 240).toFixed(1)}`);
  } catch { songNote = "That isn't an auto-pilot setup, or it's damaged. Nothing changed."; }
  renderSong();
}
const songFile = f => f && isSetup(f) ? takeSetup(f) : f && f && takeSong(f.name.replace(/\.[a-z0-9]{2,5}$/i, ""), async tell => { const [d, sound] = await Song.open(f, tell); songSound = sound; return d; });

if (songBox) {
  addEventListener("dragover", e => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; songBox.classList.add("over"); });
  addEventListener("dragleave", e => { if (!e.relatedTarget) songBox.classList.remove("over"); });
  addEventListener("drop", e => { e.preventDefault(); songBox.classList.remove("over"); const f = e.dataTransfer?.files?.[0]; if (f) songFile(f); });
  songBox.addEventListener("change", e => { if (e.target.id === "songFile") { songFile(e.target.files[0]); e.target.value = ""; } });
  songBox.addEventListener("click", e => {
    if (S?.learnOn) return;
    const t = e.target.closest("button"); if (!t) return;
    if (t.id === "songPick") $("#songFile").click();
    if (t.id === "songOff") { songSound = null; songNote = ""; send("song off"); }
    if (t.dataset.tempo) setTempo(+t.dataset.tempo);
    if (t.dataset.times && songSound) { const bpm = S.song.bpm * +t.dataset.times; if (bpm >= 30 && bpm <= 260) takeSong(S.song.name, tell => Song.analyze(...songSound, tell, bpm)); }
  });
  songBox.addEventListener("pointerdown", e => {
    if (e.target.id !== "songMap" || e.button || S.learnOn) return;
    e.preventDefault(); e.target.focus({ preventScroll: true });
    const n = songUnits.units.length, at = ev => { const r = $("#songMap").getBoundingClientRect(); return clamp((ev.clientX - r.left) / r.width * n, 0, n); }, x0 = at(e), px = e.clientX;
    let far = false;
    // The picked part is measured when the mouse lets go, so one drag is one step for Back.
    const move = ev => { if (Math.abs(ev.clientX - px) > 4) far = true; if (far) { const x = at(ev); let a = Math.floor(Math.min(x0, x)), b = Math.ceil(Math.max(x0, x)); if (b - a < 1) b = a + 1; songCut = [Math.min(a, n - 1), Math.min(b, n)]; drawSong(); } };
    const done = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", done); removeEventListener("pointercancel", quit); if (songCut) { const [a, b] = songCut; songCut = null; useSong(S.song.name, songUnits, a, b); } };
    const quit = () => { songCut = null; done(); drawSong(); };
    addEventListener("pointermove", move); addEventListener("pointerup", done); addEventListener("pointercancel", quit);
  });
  songBox.addEventListener("dblclick", e => { if (e.target.id === "songMap" && !(S.song.a === 0 && S.song.b >= songUnits.units.length)) useSong(S.song.name, songUnits); });
}
songBox?.addEventListener("click", e => {
  const b = e.target.closest("[data-edit]"); if (!b || !S.editing || S.learnOn) return;
  e.stopPropagation(); if (b.getAttribute("aria-disabled") === "true") return;
  send(b.dataset.edit === "done" ? "edit -" : `setups ${b.dataset.edit} ${S.editing.id}`);
});
