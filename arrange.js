// The Arrange page: a timeline of which parts play when, and a mixer with every volume and duck side by side.
"use strict";
const timeBox = $("#timeline"), mixBox = $("#mixer"), RULER = 20;
let timeSays = "", timePaint = null, mixMade = false;
const timeLeft = () => timeBox.clientWidth < 600 ? 58 : 96;
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60) % 60).padStart(2, "0")}`;
const steps = (id, label, tip) => `<div class="steps" id="${id}" data-tip="${tip}"><button data-turn="-1" aria-label="Less: ${label}">\u2212</button><span></span><button data-turn="1" aria-label="More: ${label}">+</button></div>`;

function buildArrange() {
  if (timeBox) timeBox.innerHTML = `<div class="bar"><h2>Timeline</h2><span class="unit" id="timeLong"></span>
    ${steps("timeBars", "bars per block", "How many bars one block lasts")}${steps("timeLen", "blocks", "How long the whole timeline is")}
    <button class="quiet" id="timeLoop" data-tip="Start over at the end, or play once and stop"></button><button class="quiet" id="timeAll" data-tip="Switch every block on again. Undo takes it back.">Fill</button>
    <button class="quiet" id="timeOn" data-tip="When off, all parts play all the time"></button><button class="go" data-act="time random" data-tip="Make a new form: parts enter, build, break and leave. Undo takes it back.">Randomize</button></div>
    <div class="pic"><canvas id="timeMap" tabindex="0" role="img" aria-label="Timeline. Drag across a part's row to switch it on or off."></canvas></div>`;
  if (mixBox) mixBox.innerHTML = `<div class="bar"><h2>Mixer</h2>${Bridge.live ? `<button class="quiet" id="toTracks" data-tip="Makes an audio track in Live for each instrument and one for the shared effects, ready to record">Record to tracks</button>` : ""}</div><div class="strips">${PARTS.map((n, k) => `<div class="strip" data-strip="${k}">
      <div class="head"><button class="name" data-part="${k}">${n}</button>${ic("play", `hear ${k}`, 0, "Hear " + n + " by itself")}${ic("M", `mute ${k}`, 0, "Mute " + n)}${ic("S", `solopart ${k}`, 0, "Solo " + n)}</div>
      <div class="faders">${fader(P("level", k), "Vol", `<u></u>`)}${k === KICK ? '<div class="fader none"><span class="l">Duck</span><p>Each kick pushes the rest</p></div>' : fader(P("duck", k), "Duck", "<em></em>")}${fader(P("dub", k), "Dub")}</div><div class="tiles" style="--n:2">${tile(P("pan", k), "Pan")}${tile(P("lowcut", k), "Low cut")}${tile(P("width", k), "Width")}${k === KICK ? "" : tile(P("recover", k), "Recover")}</div></div>`).join("")}
    <div class="strip all"><div class="head"><b class="name">All parts</b></div><div class="faders">${fader(G("master"), "Vol", "<u></u>")}${fader(G("duck"), "Duck")}${fader(G("dubmix"), "Dub")}</div><div class="tiles" style="--n:2">${tile(G("rdecay"), "Reverb")}${tile(G("rdamp"), "Dark")}${tile(G("reverbamt"), "Sends")}${tile(G("delayamt"), "Delays")}</div></div></div>`;
  mixMade = true;
}
const fader = (i, name, more = "") => tile(i, name).replace('class="tile"', 'class="tile fader"').replace("<i></i>", "<i></i>" + more);

function renderArrange() {
  if (!S || !D) return;
  if (!mixMade) { buildArrange(); if (mixBox) render(); }
  if (timeBox) {
    const t = S.time, bpm = M ? M.bpm : 120;
    $("#timeBars span").textContent = `${t.bars} ${t.bars === 1 ? "bar" : "bars"}`; $("#timeLen span").textContent = `${t.len} ${t.len === 1 ? "block" : "blocks"}`;
    $("#timeLong").textContent = `${t.len * t.bars} bars, ${clock(t.len * t.bars * 240 / bpm)} at ${Math.round(bpm)} BPM`; timeSays = $("#timeLong").textContent;
    $("#timeOn").textContent = t.on ? "On" : "Off"; $("#timeOn").setAttribute("aria-pressed", !!t.on); $("#timeLoop").textContent = t.loop ? "Loops" : "Plays once";
    timeBox.classList.toggle("idle", !t.on);
  }
  if (mixBox) document.querySelectorAll(".strip[data-strip]").forEach((e, k) => {
    const mute = choiceOf(P("mute", k)) === 1, solo = !!(S.soloed >> k & 1);
    e.classList.toggle("off", mute || (S.soloed && !solo)); e.classList.toggle("on", k === part);
    e.querySelector('[data-act^="mute"]').setAttribute("aria-pressed", mute); e.querySelector('[data-act^="solopart"]').setAttribute("aria-pressed", solo);
  });
}

// ---- timeline ---------------------------------------------------------------------
function drawTime() {
  const c = $("#timeMap"); if (!c || !c.clientWidth) return;
  const why = whyQuiet(), said = why && M.run ? why : timeSays; if ($("#timeLong").textContent !== said) $("#timeLong").textContent = said;
  const [g, w, h] = pen(c), t = S.time, L = timeLeft(), cw = (w - L) / t.len, rh = (h - RULER) / PARTS.length, short = L < 90;
  const bar = M && M.run ? M.beat / 4 : -1, at = bar < 0 ? -1 : t.loop ? wrap(bar / t.bars, t.len) : bar / t.bars;
  g.textBaseline = "middle";
  const every = [1, 2, 4, 8, 16].find(n => n * cw > 34) || 32;
  g.textAlign = "left";
  for (let i = 0; i < t.len; i += every) { g.fillStyle = ink(.3); g.fillRect(L + i * cw, 0, 1, h); g.fillStyle = ink(.66); g.fillText(i * t.bars + 1, L + i * cw + 4, RULER / 2 - 1); }
  PARTS.forEach((n, k) => {
    const y = RULER + k * rh, bh = rh - 4, cells = t.cells[k], mute = choiceOf(P("mute", k)) === 1 || (S.soloed && !(S.soloed >> k & 1));
    if (k === part) { g.fillStyle = ACCENT; g.fillRect(0, y, L - 6, bh); }
    g.fillStyle = ink(mute ? .45 : 1); g.font = '600 12px "Geist Mono", monospace'; g.fillText(short ? ["Kick", "Perc", "Bass", "Chords", "Lead", "Atmos"][k] : n, 7, y + bh / 2 + 1);
    for (let i = 0; i < t.len; i++) { g.fillStyle = ink(i % 4 < 2 && i % 8 < 4 ? .09 : .06); g.fillRect(L + i * cw, y, cw - 1, bh); }
    // Each run of blocks is one shape, filled with the pattern the part plays.
    for (let i = 0; i < t.len;) {
      if (cells[i] !== "1") { i++; continue; }
      let e = i; while (e < t.len && cells[e] === "1") e++;
      const x = L + i * cw, rw = (e - i) * cw - 1, lit = mute ? .2 : .62, hot = at >= i && at < e && !mute;
      g.fillStyle = ink(hot ? .95 : lit); g.fillRect(x, y, rw, bh);
      const lanes = S.pat[k], n = Math.max(8, Math.round(rw / 6)), dw = rw / n;
      g.fillStyle = BG; g.globalAlpha = .5;
      for (let q = 0; q < n; q++) { let v = 0; lanes.forEach(P => { const s = P.s[q % P.len]; if (s[0]) v = Math.max(v, s[1] / 127); }); if (v && q * dw + dw < rw) g.fillRect(x + q * dw + 1, y + bh - 3 - v * (bh - 8), Math.max(1, dw - 2.5), v * (bh - 8)); }
      g.globalAlpha = 1;
      i = e;
    }
  });
  if (at >= 0 && at <= t.len) { g.fillStyle = INK; const x = L + at * cw; g.fillRect(x - 1, 0, 2, h); g.beginPath(); g.moveTo(x - 5, 0); g.lineTo(x + 5, 0); g.lineTo(x, 7); g.fill(); }
  g.textBaseline = "alphabetic";
}

if (timeBox) {
  const spot = e => { const c = $("#timeMap"), r = c.getBoundingClientRect(), t = S.time, L = timeLeft(), x = (e.clientX - r.left) / scale, y = (e.clientY - r.top) / scale; return { label: x < L - 4, ruler: y < RULER, i: clamp(Math.floor((x - L) / (c.clientWidth - L) * t.len), 0, t.len - 1), k: clamp(Math.floor((y - RULER) / (c.clientHeight - RULER) * PARTS.length), 0, PARTS.length - 1) }; };
  const paint = (k, a, b, on) => {
    if (a > b) [a, b] = [b, a];
    const s = [...S.time.cells[k]]; for (let i = a; i <= b; i++) s[i] = on; S.time.cells[k] = s.join(""); S.time.on = 1;
    send(`time set ${k} ${a} ${b} ${on}`); renderArrange();
  };
  const seek = i => { if (!M || !M.run || M.play) send(`jump ${i * S.time.bars}`); };      // Live's own playhead stays Live's
  timeBox.addEventListener("pointerdown", e => {
    if (e.target.id !== "timeMap" || e.button || !S || S.learnOn) return;
    e.preventDefault(); e.target.focus({ preventScroll: true });
    const p = spot(e);
    if (p.ruler) { if (!p.label) seek(p.i); return; }
    if (p.label) { part = p.k; sel = { lane: 0, step: 0 }; send(`focus ${part}`); if (S.solo >= 0) send(`solo ${part}`); render(); renderArrange(); return; }
    timePaint = { k: p.k, i: p.i, on: S.time.cells[p.k][p.i] === "1" ? 0 : 1 };
    paint(p.k, p.i, p.i, timePaint.on);
  });
  // One drag paints one way, on whichever row it is over.
  addEventListener("pointermove", e => { if (!timePaint) return; const p = spot(e); if (p.k !== timePaint.k) { timePaint.k = p.k; timePaint.i = p.i; } else if (p.i === timePaint.i) return; paint(p.k, timePaint.i, p.i, timePaint.on); timePaint.i = p.i; });
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => { timePaint = null; });
  timeBox.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || !S || S.learnOn) return;
    const t = S.time, turn = +b.dataset.turn, in_ = id => b.closest(id);
    if (turn && in_("#timeBars")) { const all = [1, 2, 4, 8, 16]; send(`time bars ${all[clamp(all.findIndex(x => x >= t.bars) + turn, 0, 4)]}`); }
    else if (turn) send(`time len ${clamp(t.len % 4 ? (turn > 0 ? Math.ceil(t.len / 4) : Math.floor(t.len / 4)) * 4 : t.len + turn * 4, 4, 64)}`);
    else if (b.id === "timeOn") send(`time on ${t.on ? 0 : 1}`);
    else if (b.id === "timeLoop") send(`time loop ${t.loop ? 0 : 1}`);
    else if (b.id === "timeAll") send("time fill");
  });
}

// ---- mixer ------------------------------------------------------------------------
function drawMeters() {
  if (!mixBox || !mixBox.clientWidth || !M) return;
  const high = (x, i) => clamp((20 * Math.log10(Math.max(x, 1e-5)) - def(i).lo) / (def(i).hi - def(i).lo), 0, 1) * 100 + "%";
  document.querySelectorAll(".strip[data-strip] .fader u").forEach((u, k) => u.style.setProperty("--m", high(M.level[k], P("level", k))));
  mixBox.querySelector(".all .fader u").style.setProperty("--m", high(M.peak, G("master")));
}
const page = $("#page");
if (page) {
  page.innerHTML = '<button data-page="edit" aria-pressed="true" data-tip="Harmony, patterns, sound and effects">Edit</button><button data-page="arrange" aria-pressed="false" data-tip="The timeline and the mixer">Arrange</button><button data-page="setups" aria-pressed="false" data-tip="Save, name and open whole setups">Setups</button><button data-page="export" aria-pressed="false" data-tip="Turn this into loops in Live\'s Session View">Export</button>';
  page.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; $("#app").dataset.page = b.dataset.page; page.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); render(); renderArrange(); });
}
(function loop() { requestAnimationFrame(loop); if (S && D && M && !document.hidden && mixMade) { if (timeBox) drawTime(); drawMeters(); } })();
