"use strict";
const $ = s => document.querySelector(s), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const PARTS = ["Kick", "Percussion", "Bass", "Chords", "Lead", "Atmosphere"];
const KEYS = ["C", "C\u266f", "D", "E\u266d", "E", "F", "F\u266f", "G", "A\u266d", "A", "B\u266d", "B"];
const KICK = 0, PERC = 1, BASS = 2, CHORDS = 3, LEAD = 4, ATMOS = 5;
const PATTERN = 0, SOUND = 1, EFFECTS = 2, MOVE = 3;
const BLOCK = { sound: 0, filter: 1, drive: 2, delay: 3, reverb: 4, move: 5, mix: 6 };
const NEVER = 2, INK = "#D3DAD9", BG = "#37353E", ACCENT = "#715A5A", ink = a => `rgb(211 218 217 / ${a})`;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ICON = {
  lock: '<svg viewBox="0 0 12 12"><rect x="2" y="5.2" width="8" height="5.6" rx="1"/><path d="M4 5V3.4a2 2 0 0 1 4 0V5"/></svg>',
  undo: '<svg viewBox="0 0 20 18"><path d="M8 3 3.5 7.5 8 12M4 7.5h8a4.5 4.5 0 0 1 0 9H9"/></svg>', redo: '<svg viewBox="0 0 20 18"><path d="M12 3l4.5 4.5L12 12M16 7.5H8a4.5 4.5 0 0 0 0 9h3"/></svg>',
  dice: '<svg viewBox="0 0 12 12"><rect x="1" y="1" width="10" height="10" rx="2"/><path d="M4 4h.01M8 8h.01M8 4h.01M4 8h.01" stroke-width="2" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 12 12"><path d="M2.5 1 11 6l-8.5 5z"/></svg>', stop: '<svg viewBox="0 0 12 12"><path d="M2 2h8v8H2z"/></svg>',
};

let D = null, S = null, M = null;            // definitions, state, meters
let part = KICK, sel = { lane: 0, step: 0 }, chordSel = 0, chordTab = 0, adding = 0, idx = {}, built = -1;
const shuffleUntil = {};
const send = t => Bridge.send(t);
const P = (id, k = part) => idx[PARTS[k] + "." + id];
const G = id => idx["Global." + id];
const def = i => D.params[i];
const nChoices = d => d.choices ? d.choices.split("|").length : 0;
const choiceOf = i => { const n = nChoices(def(i)); return clamp(Math.floor(S.v[i] * n), 0, n - 1); };
const choiceName = i => def(i).choices.split("|")[choiceOf(i)];
const real = (i, n = S.v[i]) => { const d = def(i); return d.flags & 8 ? d.lo * (d.hi / d.lo) ** n : d.lo + (d.hi - d.lo) * n; };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function show(i) {
  const d = def(i), x = real(i);
  if (d.choices) return choiceName(i);
  // A part shows what the kick really takes from it, with the shared amount counted in.
  if (d.name === "Duck" && i < G("duck")) return x < 0 ? `+${(-x * .08).toFixed(1)}<span class="unit">dB</span>` : Math.round(Math.min(1, x * real(G("duck")) / 1e4) * 100) + '<span class="unit">%</span>';
  if (d.unit === "Hz") return x >= 1000 ? (x / 1000).toFixed(x < 10000 ? 2 : 1) + '<span class="unit">kHz</span>' : Math.round(x) + '<span class="unit">Hz</span>';
  if (d.unit === "ms") return x >= 1000 ? (x / 1000).toFixed(2) + '<span class="unit">s</span>' : (x < 10 ? x.toFixed(1) : Math.round(x)) + '<span class="unit">ms</span>';
  if (d.unit === "s") return x.toFixed(x < 1 ? 2 : 1) + '<span class="unit">s</span>';
  if (d.unit === "dB") return (x > 0 ? "+" : "") + x.toFixed(1) + '<span class="unit">dB</span>';
  if (d.name === "Pan") { const r = Math.round(x); return r ? Math.abs(r) + (r < 0 ? " L" : " R") : "Center"; }
  return (d.lo < 0 && x > .5 ? "+" : "") + Math.round(x) + (d.unit ? `<span class="unit">${d.unit}</span>` : "");
}

// ---- small pieces ---------------------------------------------------------------
const ic = (icon, act, on, label) => `<button class="ic" data-act="${act}" aria-pressed="${!!on}" aria-label="${label}" data-tip="${label}">${ICON[icon] || icon}</button>`;
const dial = (id, label) => `<div class="dial" data-dial="${id}" tabindex="0" role="slider" aria-label="${label} variability" aria-valuemin="0" aria-valuemax="100" data-tip="Variability: how far Randomize moves from what you hear now"><div class="code"><i></i></div><b></b></div>`;
function tile(i, name) {
  const d = def(i), n = nChoices(d);
  const noLock = d.flags & NEVER;
  return `<div class="tile${n ? " choice" : ""}" data-p="${i}" tabindex="0" role="${n ? "button" : "slider"}" aria-label="${name || d.name}"${n ? ' aria-haspopup="listbox"' : ` aria-valuemin="0" aria-valuemax="100"`}>
    <span class="l">${name || d.name}</span><span class="v"></span>
    <span class="t">${n ? "<s></s>".repeat(n) : "<i></i>"}</span>
    ${noLock ? "" : `<button class="k" data-act="lock p ${i}" tabindex="-1" aria-label="Lock ${name || d.name}">${ICON.lock}</button>`}</div>`;
}
const header = (title, id, act, lock) => `<div class="bar"><h2>${title}</h2><button class="heldtag" data-held="${id}" hidden data-tip="Edited by hand, so Randomize skips these. Click to release them."></button>${dial(id, title)}${ic("lock", lock, 0, "Lock " + title.toLowerCase())}<button class="go" data-act="${act}" data-flash="${id}">Randomize</button></div>`;

function buildStatic() {
  $("#view").insertAdjacentHTML("afterend", '<button class="quiet" id="learn" data-tip="MIDI learn: press this, click any control, then move a knob or press a button on your controller">Learn</button>');
  $("#randall").dataset.t = "do:randall";
  $("#randall").insertAdjacentHTML("beforebegin", '<div class="dial limit" data-dial="limit" tabindex="0" role="slider" aria-label="Randomize limit" aria-valuemin="0" aria-valuemax="100" data-tip="The most any Randomize may change, measured from home. Low is subtle, 100 is complete control."><span>Limit</span><div class="code"><i></i></div><b></b></div>');
  $("#view").innerHTML = '<button data-solo="0" data-tip="Play and randomize all six parts">Six</button><button data-solo="1" data-tip="Use this copy for the selected part only">One</button>';
  $("#transport").innerHTML = `<button class="play" data-play data-t="do:play" aria-label="Play">${ICON.play}</button><div class="num" id="pos">1.1</div><div class="num" id="bpm" tabindex="0" role="slider" aria-label="Tempo"></div>`;
  $("#transport").insertAdjacentHTML("beforebegin", `<div class="undo"><button class="quiet" id="back" data-t="do:back" aria-label="Undo" data-tip="Undo the last change. Cmd-Z does it too.">${ICON.undo}</button><button class="quiet" id="fwd" data-t="do:forward" aria-label="Redo" data-tip="Redo. Shift-Cmd-Z does it too.">${ICON.redo}</button></div>`);
  $("#parts").innerHTML = PARTS.map((n, k) => `<div data-part="${k}"><div class="head"><button class="name" data-part="${k}">${n}</button>
    ${ic("M", `mute ${k}`, 0, "Mute " + n)}${ic("S", `solopart ${k}`, 0, "Solo " + n)}${ic("lock", `lock part ${k}`, 0, "Lock all of " + n)}${ic("dice", `randpart ${k}`, 0, "Randomize " + n)}</div><canvas></canvas></div>`).join("");
  $("#harmony").innerHTML = header("Harmony", "harm", "randharm", "lock harm 2") +
    `<div class="key"><div class="big"><button data-menu="key"></button> <button data-menu="mode"></button></div><div id="keys">${KEYS.map((k, i) => `<button data-key="${i}">${k}</button>`).join("")}</div></div>
     <div id="moves"></div>
     <div id="prog"></div>
     <div class="tiles" style="--n:5" id="chordEdit"></div>
     <div class="bar"><button class="quiet" data-act="addchord">Add</button><button class="quiet" data-act="cutchord">Remove</button><button class="quiet" id="snap" data-tip="Notes you play on a keyboard move to the nearest note in the key"></button><span style="flex:1"></span>
     ${ic("lock", "lock harm 0", 0, "Lock key")}<span class="unit">key</span>${ic("lock", "lock harm 1", 0, "Lock mode")}<span class="unit">mode</span><button class="quiet" id="link" data-tip="Linked copies of auto-pilot on other tracks share this key, progression and swing"></button></div>`;
  $("#space").innerHTML = header("Space and master", "space", "randspace", "lock space 0") +
    `<div class="tiles">${[["rdecay", "Reverb"], ["rdamp", "Dark"], ["delayamt", "Delays"], ["reverbamt", "Sends"], ["duck", "Duck"], ["density", "Density"], ["glide", "Glide"], ["analog", "Analog"], ["master", "Master"]].map(([g, n]) => tile(G(g), n)).join("")}</div>`;
  $(`[data-p="${G("analog")}"]`).dataset.tip = "How much every part drifts, rounds off and warms up, like circuits and tape. 0 is exact and clean.";
  const row = (name, list) => `<div class="group"><h3>${name}</h3><div class="tiles" style="--n:${list.length}">${list.map(([i, n]) => tile(i, n)).join("")}</div></div>`;
  $("#dub").innerHTML = `<div class="who"><div class="bar"><h2 data-tip="One dark, wide echo and reverb far behind the music, rising on every kick. Measured from Bamboo Pillars.">Distant dub</h2>${ic("lock", "lock dub 0", 0, "Lock distant dub")}</div>
      <div class="bar"><button class="quiet" id="dubSends" data-act="dubsends"></button><button class="go" data-act="randdub" data-tip="Changes the effect's sound, as far as the master's dial allows. Sends and dry/wet stay.">Randomize</button></div></div>
    ${row("All of it", [[G("dubmix"), "Dry/wet"]])}${row("How much of each part goes in", PARTS.map((n, k) => [P("dub", k), n === "Percussion" ? "Perc" : n === "Atmosphere" ? "Atmos" : n]))}${row("Sound", [["dubtone", "Dark"], ["dubtime", "Echo"], ["dubfeed", "Repeat"], ["dublen", "Length"], ["dubswell", "Swell"], ["dubwidth", "Width"]].map(([g, n]) => [G(g), n]))}`;
  $("#history").innerHTML = `<div class="bar"><h2>History</h2><button class="quiet" id="releaseAll" data-act="releaseall" data-tip="Lets Randomize change everything you edited by hand again, in every part and on every page. Nothing changes until you randomize. Closed padlocks stay closed."></button><button class="quiet" id="holdMode" data-tip="When on, anything you change by hand is held through Randomize"></button><button class="go" data-act="keep">Keep</button></div><div class="row"></div>`;
  $("#output").innerHTML = `<div class="bar"><h2>Output</h2><span class="num" id="peak"></span></div><div class="pic"><canvas id="scope"></canvas></div>`;
}

function buildPart() {
  built = part; $("#sound").classList.remove("tape");
  const T = id => tile(P(id)), low = part === KICK || part === BASS;
  $("#pattern").innerHTML = header(PARTS[part] + " pattern", "l0", `rand ${part} 0`, `lock layer 0 ${part}`) +
    `<div class="tiles feel" style="--n:4">${tile(P("human"))}${tile(G("swing"))}${tile(G("feel"))}${tile(G("freeloops"))}</div><div class="body"><div class="grid"><canvas id="grid" tabindex="0" aria-label="Pattern grid. Click to add a step, drag to change it, double-click to remove it."></canvas></div><div class="tiles" id="stepEdit"></div></div>`;
  $("#pattern h2").insertAdjacentHTML("afterend", '<div class="steps" id="len"><button data-len="-1" aria-label="Shorter">\u2212</button><span></span><button data-len="1" aria-label="Longer">+</button></div>');
  $("#pattern h2").style.marginRight = "0"; $("#len").style.marginRight = "auto";
  const s = part === PERC ? ["type", "type2", "type3", "type4", "tune", "tone", "shape", "env", "attack", "decay", "noise"] : ["type", "tune", "tone", "shape", "env", "attack", "decay", "noise"];
  $("#sound").innerHTML = header("Sound", "l1", `rand ${part} 1`, `lock layer 1 ${part}`) +
    `<div class="hears">${(part === PERC ? [0, 1, 2, 3] : [0]).map(l => `<button class="quiet" data-hear="${part} ${l}" data-tip="Play this sound once, as it is set now, even when stopped or muted"></button>`).join("")}<button class="quiet" data-repeat aria-pressed="false" data-tip="Keep playing the last one while you change it">Repeat</button></div><div class="pic"><canvas id="wave"></canvas></div><div class="tiles" style="--n:4">${s.map(T).join("")}${part === PERC ? tile(P("level")) : ""}</div>` +
    (part === PERC ? "" : `<div class="tiles" style="--n:4">${["level", "pan", "width", "out"].map(T).join("")}</div>`);
  if (part === ATMOS) $("#sound .pic").insertAdjacentHTML("afterend", `<div class="tiles rec" style="--n:4">${["rec", "recdir", "recloop", "recfade"].map(T).join("")}</div>`);
  const block = (name, title, ids, n) => `<div class="block" data-block="${name}"><h3>${title}${ic("lock", `lock block ${BLOCK[name]} ${part}`, 0, "Lock " + title.toLowerCase())}</h3><div class="pic"><canvas data-fx="${name}"></canvas></div><div class="tiles" style="--n:${n}">${ids.map(T).join("")}</div></div>`;
  $("#effects").innerHTML = header("Effects", "l2", `rand ${part} 2`, `lock layer 2 ${part}`) + `<div class="blocks">
    ${block("filter", "Filter", ["ftype", "cutoff", "reso"], 1)}${block("drive", "Drive", ["drive", "fold"], 1)}
    ${block("delay", "Delay", ["dtime", "dfree", "dfeed", "dsend", "dpitch", "dcrush", "dfreeze"], 3)}${block("reverb", "Reverb", ["rsend"], 1)}</div>`;
  $('[data-block="reverb"] .tiles').insertAdjacentHTML("beforeend", tile(G("rdecay"), "Length"));
  $("#movement").innerHTML = header("Movement", "l3", `rand ${part} 3`, `lock layer 3 ${part}`) +
    `<div class="pic"><canvas id="lfo"></canvas></div><div class="tiles" style="--n:2">${["lrate", "lshape", "lcut", low ? "lcut" : "lsend"].slice(0, low ? 3 : 4).map(T).join("")}${low ? "" : T("lpitch")}</div>`;
}

// ---- drawing --------------------------------------------------------------------
function pen(c) {
  const w = c.clientWidth, h = c.clientHeight, q = Math.min(3, (devicePixelRatio || 1) * Math.max(1, scale));
  if (c.width !== Math.round(w * q) || c.height !== Math.round(h * q)) { c.width = Math.round(w * q); c.height = Math.round(h * q); }
  const g = c.getContext("2d");
  g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, h);
  g.font = '500 10.5px "Geist Mono", monospace';
  return [g, w, h];
}
let hatch = null;
function hatching(g) {
  if (!hatch) {
    const c = document.createElement("canvas"); c.width = c.height = 5;
    const x = c.getContext("2d"); x.strokeStyle = ink(.75); x.lineWidth = 1.1;
    x.beginPath(); for (const o of [-5, 0, 5]) { x.moveTo(o, 5); x.lineTo(o + 5, 0); } x.stroke(); hatch = c;
  }
  return g.createPattern(hatch, "repeat");
}
const wrap = (x, n) => ((x % n) + n) % n;
const step16 = () => M && M.run ? Math.floor(M.beat * 4) : -1;
const lanePos = L => { const s = step16(); return s < 0 ? -1 : (choiceOf(G("freeloops")) ? s : s % 128) % L.len; };
const shuffled = id => performance.now() < (shuffleUntil[id] || 0);

function drawPart(c, k) {
  const [g, w, h] = pen(c), on = k === part, lanes = S.pat[k], cw = w / 32, now = step16();
  lanes.forEach((L, l) => {
    const lh = h / lanes.length;
    for (let i = 0; i < 32; i++) {
      const s = L.s[i % L.len], x = i * cw, lit = s[0], hot = now >= 0 && now % 32 === i;
      if (lanes.length > 1) { g.fillStyle = lit ? ink(.35 + .65 * s[1] / 127) : ink(hot ? .3 : .1); g.fillRect(x, l * lh + .5, cw - 1.5, lh - 2); }
      else {
        g.fillStyle = ink(hot ? .3 : .1); g.fillRect(x, 0, cw - 1.5, h);
        if (lit) { const n = k >= BASS && k !== CHORDS ? Math.min(cw * s[6], w - x) : cw, y = k >= BASS && k !== CHORDS ? h * (1 - (s[4] + 1) / 14) : h * (1 - s[1] / 127); g.fillStyle = hot ? INK : ink(on ? .95 : .75); g.fillRect(x, clamp(y, 0, h - 4), n - 1.5, k >= BASS && k !== CHORDS ? 4 : h - y); }
      }
    }
  });
  const lv = M ? clamp(M.level[k] * 1.4, 0, 1) : 0;
  if (lv > .01) { g.fillStyle = INK; g.fillRect(0, h - 1.5, w * lv, 1.5); }
}

const ROWS = { [KICK]: 8, [PERC]: 4, [BASS]: 9, [CHORDS]: 8, [LEAD]: 14, [ATMOS]: 8 };
const LEFT = 58;
// The home progression is 0, and 1 to 3 are the ones it moves to.
const chordsOf = t => t ? S.moves.to[t - 1] : S.chords, voicingOf = t => t ? S.moveVoicing[t - 1] : S.voicing, inTab = () => chordTab ? `in ${chordTab} ` : "";
const BARS = [1, 2, 4, 8, 12, 16, 24, 32, 48, 64];
// The chord that plays now, how far through it is, and its progression.
function chordNow() {
  let bar = M && M.run ? Math.floor(M.beat / 4) : 0, tab = 0; const m = S.moves, round = m.stay + m.away;
  if (m.on && m.to.length) { bar %= round * m.to.length; tab = Math.floor(bar / round) + 1; bar %= round; if (bar < m.stay) tab = 0; else bar -= m.stay; }
  const list = chordsOf(tab); bar %= list.reduce((a, c) => a + c[3], 0);
  for (let i = 0; i < list.length; i++) { if (bar < list[i][3]) return [i, (bar + (M && M.run ? M.beat / 4 % 1 : 0)) / list[i][3], tab]; bar -= list[i][3]; }
  return [0, 0, tab];
}
const chordAt = () => { const [i, , t] = chordNow(); return chordsOf(t)[i]; };
function degreeName(deg) {
  const m = D.modes[S.mode], semis = d => { while (!((m.active >> (d % 7)) & 1)) d--; return Math.floor(d / 7) * 12 + m.step[d % 7]; };
  return KEYS[(S.key + semis(chordAt()[0] + deg)) % 12];
}
function drawGrid() {
  const c = $("#grid"); if (!c) return;
  const [g, w, h] = pen(c), lanes = S.pat[part], rows = ROWS[part], n = Math.max(16, ...lanes.map(L => L.len));
  const foot = 14, cw = (w - LEFT) / n, rh = (h - foot) / rows, gap = cw > 9 ? 2 : 1, busy = shuffled("l0");
  g.textBaseline = "middle";
  const mel = part === BASS || part === LEAD || part === ATMOS;
  for (let r = 0; r < rows; r++) {
    const L = lanes[part === PERC ? r : 0], pos = lanePos(L), y = part === PERC ? r * rh : h - foot - (r + 1) * rh;
    let label = "";
    if (part === PERC) label = def(P("type" + (r ? r + 1 : ""))).choices.split("|")[choiceOf(P("type" + (r ? r + 1 : "")))];
    else if (mel) label = degreeName(r);
    else if (r === rows - 1) label = "Loud"; else if (r === 0) label = "Soft";
    g.fillStyle = part === PERC && r === sel.lane ? INK : ink(mel && ![0, 2, 4].includes(r % 7) ? .45 : .75);
    g.fillText(label, 0, y + rh / 2);
    for (let i = 0; i < n; i++) {
      const x = LEFT + i * cw, inside = i < L.len, s = L.s[i];
      let a = inside ? (i % 4 ? .1 : .19) : .035;
      if (inside && i === pos) a += .16;
      if (busy && inside && Math.random() < .3) a = Math.random();
      g.fillStyle = ink(a); g.fillRect(x, y, cw - gap, rh - 2);
      if (busy || !inside || !s[0]) continue;
      const v = s[1] / 127;
      if (part === PERC) { g.fillStyle = s[2] < 100 ? hatching(g) : ink(.3 + .7 * v); g.fillRect(x, y, cw - gap, rh - 2); }
      else if (!mel && r < Math.ceil(v * rows)) { g.fillStyle = s[2] < 100 ? hatching(g) : i === pos ? INK : ink(.55 + .4 * (r + 1) / rows); g.fillRect(x, y, cw - gap, rh - 2); }
    }
  }
  const row = i => part === PERC ? sel.lane * rh : h - foot - ((S.pat[part][0].s[i]?.[4] || 0) + 1) * rh;
  lanes.forEach((L, l) => L.s.forEach((s, i) => {
    if (!s[0] || busy) { if (!s[7] || busy) return; }
    const x = LEFT + i * cw, len = Math.min(s[6], L.len - i) * cw - gap;
    if (mel && s[0]) { g.fillStyle = s[2] < 100 ? hatching(g) : ink(.45 + .55 * s[1] / 127); if (s[4] < rows) g.fillRect(x, row(i), len, rh - 2); }
    if (part === CHORDS && s[0]) { g.fillStyle = ink(.5); g.fillRect(x, h - foot - 3, len, 2); }
    if (s[0] && s[3]) { g.fillStyle = BG; g.fillRect(x + (cw - gap) * (.5 + s[3] / 100) - 1, part === PERC ? l * rh + 3 : mel ? row(i) + 2 : 3, 2, part === PERC || mel ? rh - 8 : h - foot - 8); }
    if (s[7]) { g.fillStyle = ACCENT; const y = part === PERC ? l * rh + rh - 6 : h - foot + 2; g.fillRect(x, y, cw - gap, 4); }
  }));
  const s = lanes[sel.lane]?.s[sel.step];
  if (s) {
    const x = LEFT + sel.step * cw, y = part === PERC ? sel.lane * rh : mel ? row(sel.step) : 0;
    g.strokeStyle = INK; g.lineWidth = 1.5;
    g.strokeRect(x - 1, y - (y > 1 ? 1 : -.8), (mel && s[0] ? Math.min(s[6], lanes[0].len - sel.step) : 1) * cw - gap + 2, (part === PERC || mel ? rh : h - foot) - (y > 1 ? 0 : 2));
  }
  g.fillStyle = ink(.6);
  for (let i = 0; i < n; i += n > 32 ? 8 : 4) g.fillText(i + 1, LEFT + i * cw, h - 5);
}

// The atmosphere plays one of the recordings.
const recorded = () => part === ATMOS && choiceOf(P("type")) === 4;
// The recording's loudness from start to end, with a line where each ear is listening. Backwards it leans left.
function drawTape(c) {
  const [g, w, h] = pen(c), pic = D.recs[choiceOf(P("rec"))].pic, n = pic.length, busy = shuffled("l1"), at = M?.bed || [-1, -1], step = w / n;
  g.fillStyle = ink(.12); g.fillRect(0, h / 2 - .5, w, 1);
  for (let i = 0; i < n; i++) {
    const near = at.some(x => x >= 0 && Math.abs(x * n - i - .5) < 1.5), y = Math.max(1, (busy ? Math.random() : (+pic[i] / 9) ** 2) * (h - 8) / 2);
    g.fillStyle = ink(near ? 1 : .45); g.fillRect(i * step + 1, h / 2 - y, Math.max(1, step - 2), y * 2);
  }
  g.fillStyle = ink(1);
  at.forEach(x => { if (x >= 0) g.fillRect(x * w - .75, 0, 1.5, h); });
}
function drawWave() {
  const c = $("#wave"); if (!c) return;
  if (recorded() && S.recs) return drawTape(c);
  const [g, w, h] = pen(c), n = Math.floor(w / 4), type = choiceOf(P("type")), tone = S.v[P("tone")], shape = S.v[P("shape")], noise = S.v[P("noise")];
  const att = part === PERC || part === KICK ? .02 + S.v[P("attack")] * .1 : S.v[P("attack")] * .45, dec = .08 + S.v[P("decay")] * .75, busy = shuffled("l1");
  const live = M && M.run ? clamp(M.level[part] * 2, 0, 1) : 0;
  g.fillStyle = ink(.12); g.fillRect(0, h / 2 - .5, w, 1);
  for (let i = 0; i < n; i++) {
    const t = i / n, hold = part >= CHORDS ? .25 : 0;
    const env = t < att ? t / att : t < att + hold ? 1 : Math.exp(-(t - att - hold) * 3.2 / dec);
    const f = part === KICK ? 9 * (t + (1 - Math.exp(-t * 14)) * shape * .5) : 7 + type * 5;
    const ph = part === KICK ? f : t * f, wave = Math.sin(ph * 6.283) + tone * .7 * Math.sin(ph * 6.283 * (2 + type)) + noise * Math.sin(i * i * 12.9898) * .9;
    const a = busy ? Math.random() : clamp(env * (.25 + .75 * Math.abs(wave) / 1.5), 0, 1), y = Math.max(1, a * (h - 6) / 2);
    g.fillStyle = ink(.4 + .6 * env * (.6 + .4 * live)); g.fillRect(i * 4, h / 2 - y, 2, y * 2);
  }
}

function drawFx() {
  for (const c of document.querySelectorAll("[data-fx]")) {
    const [g, w, h] = pen(c), kind = c.dataset.fx, busy = shuffled("l2");
    g.fillStyle = ink(.1); for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1, h);
    const area = f => {
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) g.lineTo(x, h - 1 - clamp(f(x / w) * (busy ? .5 + Math.random() * .5 : 1), 0, 1) * (h - 4));
      g.lineTo(w, h); g.closePath(); g.fillStyle = ink(.28); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
    };
    if (kind === "filter") {
      const mod = M ? lfoAt(M.beat) * real(P("lcut")) * .025 : 0, fc = Math.min(18000, real(P("cutoff")) * 2 ** mod), k = 2 - 1.85 * S.v[P("reso")], type = choiceOf(P("ftype"));
      area(x => { const f = 40 * 450 ** x / fc, d = Math.hypot(1 - f * f, k * f), m = (type === 0 ? 1 : type === 1 ? k * f : f * f) / d; return .62 + Math.log2(Math.max(m, 1e-4)) * .13; });
    } else if (kind === "drive") {
      const d = S.v[P("drive")], fold = S.v[P("fold")], pre = 1 + d * d * 18;
      g.beginPath();
      for (let x = 0; x <= w; x += 2) { let v = x / w * 2 - 1; v += fold * (Math.sin(v * 6.283 * (.25 + fold)) - v); v = Math.tanh(v * pre) / (d > .02 ? 1 : 1.0); g.lineTo(x, h / 2 - v * (h / 2 - 3) * (busy ? Math.random() : 1)); }
      g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    } else if (kind === "delay") {
      const free = choiceOf(P("dtime")) === 8, beats = free ? real(P("dfree")) / 1000 * (M ? M.bpm : 120) / 60 : [.25, 1 / 3, .5, .75, 2 / 3, 1, 1.5, 2][choiceOf(P("dtime"))];
      const amt = S.v[P("dsend")], fb = choiceOf(P("dfreeze")) ? 1 : real(P("dfeed")) / 100, px = Math.max(5, beats * w / 8);
      g.fillStyle = INK; g.fillRect(0, 3, Math.min(px - 2, 9), h - 3);
      for (let i = 1, a = .25 + .75 * amt; i * px < w && a > .02; i++, a *= fb) { const y = (busy ? Math.random() : a) * (h - 3); g.fillStyle = i % 2 ? hatching(g) : ink(.75); if (amt > .005) g.fillRect(i * px, h - y, Math.min(px - 2, 9), y); }
    } else {
      const len = real(G("rdecay")), amt = S.v[P("rsend")];
      for (let i = 0; i < w / 3.5; i++) { const a = (busy ? Math.random() : 1) * (.15 + .85 * amt) * Math.exp(-(i * 3.5 / w) * 9 / len); if (amt > .005) { g.fillStyle = ink(.35 + .6 * a); g.fillRect(i * 3.5, h - a * (h - 3), 1.8, a * (h - 3)); } }
    }
  }
}
function lfoAt(beat, k = part) {
  const cyc = beat / [2, 4, 8, 16, 32, 64][choiceOf(P("lrate", k))] + k * .17, ph = wrap(cyc, 1);
  return lfoShape(choiceOf(P("lshape", k)), ph, cyc, k);
}
function lfoShape(s, ph, cyc, k) {
  if (s === 0) return Math.sin(ph * 6.2832);
  if (s === 1) return 1 - 4 * Math.abs(ph - .5);
  if (s === 2) return 2 * ph - 1;
  const r = i => { let h = (Math.imul(i, 2654435761) ^ (k * 97 + 11)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h & 0xffff) / 32768 - 1; };
  const x = cyc * 4, i = Math.floor(x); let f = x - i; f = f * f * (3 - 2 * f);
  return r(i) + (r(i + 1) - r(i)) * f;
}
function drawLfo() {
  const c = $("#lfo"); if (!c) return;
  const [g, w, h] = pen(c), beats = [2, 4, 8, 16, 32, 64][choiceOf(P("lrate"))], beat = M ? M.beat : 0, base = Math.floor(beat / beats + part * .17) - part * .17;
  const amt = Math.max(Math.abs(S.v[P("lcut")] * 2 - 1), Math.abs(S.v[P("lsend")] * 2 - 1), S.v[P("lpitch")]), sign = S.v[P("lcut")] < .5 ? -1 : 1, mid = h / 2;
  const y = x => mid - lfoShape(choiceOf(P("lshape")), wrap(x, 1), base + part * .17 + x, part) * sign * (.12 + .88 * amt) * (mid - 6) * (shuffled("l3") ? Math.random() : 1);
  g.beginPath(); g.moveTo(0, mid); for (let x = 0; x <= w; x += 2) g.lineTo(x, y(x / w * .999)); g.lineTo(w, mid); g.closePath(); g.fillStyle = ink(.24); g.fill();
  g.beginPath(); for (let x = 0; x <= w; x += 2) g.lineTo(x, y(x / w * .999)); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = ink(.3); g.fillRect(0, mid, w, 1);
  if (M) { const x = wrap(beat / beats + part * .17, 1); g.setLineDash([2, 3]); g.strokeStyle = ink(.6); g.lineWidth = 1; g.beginPath(); g.moveTo(x * w, 0); g.lineTo(x * w, h); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(x * w, y(x * .999), 3.5, 0, 7); g.fillStyle = BG; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke(); }
}
// Why nothing can be heard, when the reason is a setting here. Shown in the Output box and beside the timeline.
let quietFor = 0;
const whyQuiet = () => {
  const now = performance.now(); if (!M || M.peak > 2e-4) { quietFor = now; return ""; }
  if (!M.run) return Bridge.live ? "Press Play to hear it" : "";
  if (now - quietFor < 2500) return "";
  const t = S.time, bar = M.beat / 4 / t.bars, heard = k => choiceOf(P("mute", k)) === 0 && (S.solo >= 0 ? S.solo === k : !S.soloed || S.soloed >> k & 1);
  if (!PARTS.some((_, k) => heard(k))) return "Every part is muted";
  if (t.on && !t.loop && bar >= t.len) return "The timeline has ended";
  if (t.on && !PARTS.some((_, k) => heard(k) && t.cells[k][Math.floor(t.loop ? wrap(bar, t.len) : bar)] === "1")) return "The timeline rests here";
  return "";
};
function drawScope() {
  const [g, w, h] = pen($("#scope")); if (!M) return;
  const why = whyQuiet(); if (why) { g.fillStyle = ink(.75); g.textAlign = "center"; g.textBaseline = "middle"; g.font = '500 12px "Geist Mono", monospace'; return g.fillText(why, w / 2, h / 2); }
  const n = M.scope.length, bw = w / n;
  for (let i = 0; i < n; i++) { const a = Math.max(.6, Math.abs(M.scope[i]) * (h - 2) / 2); g.fillStyle = ink(.45 + Math.abs(M.scope[i]) * .55); g.fillRect(i * bw, h / 2 - a, Math.max(1, bw - .8), a * 2); }
  const db = 20 * Math.log10(M.peak + 1e-5);
  $("#peak").innerHTML = (db < -60 ? "\u2013\u221e" : db.toFixed(1)) + `<small>dB</small>`;
}
function drawShot(c, t) {
  const [g, w, h] = pen(c), rows = t.g.length, cw = w / 16, rh = h / rows;
  t.g.forEach((bits, r) => { for (let i = 0; i < 16; i++) { g.fillStyle = bits >> i & 1 ? INK : ink(.12); g.fillRect(i * cw, r * rh, cw - .8, rh - 1.2); } });
}

// ---- MIDI learn ------------------------------------------------------------------
// The name a control goes by when it is mapped. See Engine.h for the forms.
function targetOf(e) {
  const d = e.dataset;
  if (d.t) return d.t;
  if (d.p) return "p:" + def(+d.p).id;
  if (d.dial) return "set:" + ({ harm: "varyharm", space: "varyspace", limit: "limit" }[d.dial] || `vary:${part}:${d.dial[1]}`);
  if (d.dial2) return "set:blend";
  if (d.recall) return "do:recall:" + d.recall;
  if (d.act?.startsWith("mute")) return "p:" + PARTS[+d.act.split(" ")[1]] + ".mute";
  if (d.act?.startsWith("lock p ")) return "do:lock:p:" + def(+d.act.slice(7)).id;
  if (/^(rand|lock|keep|gohome|sethome|songbase|stylebase|solopart|dubsends)/.test(d.act || "")) return "do:" + d.act.replaceAll(" ", ":");
  return null;
}
const learnable = e => { for (let n = e.closest?.("[data-t], [data-p], [data-dial], [data-dial2], [data-recall], [data-act]"); n; n = n.parentElement?.closest("[data-p]")) if (targetOf(n)) return n; return null; };
const mapName = m => (m.note ? "N" : "CC") + m.n + (m.ch > 1 ? "/" + m.ch : "");
function markMidi() {
  const by = new Map(S.midi.map(m => [m.t, m])), knobs = new Map(S.knobs.map((t, i) => [t, i + 1]).filter(k => k[0]));
  document.body.classList.toggle("learning", !!S.learnOn);
  $("#learn").setAttribute("aria-pressed", !!S.learnOn); $("#learn").textContent = S.learnOn ? (S.armed ? "Move a knob" : "Click a control") : "Learn";
  document.querySelectorAll("[data-t], [data-p], [data-dial], [data-dial2], [data-recall], [data-act]").forEach(e => {
    const t = targetOf(e); if (!t) return;
    const m = by.get(t), k = knobs.get(t), text = [m && mapName(m), k && "K" + k].filter(Boolean).join(" ");
    if (text) e.dataset.map = text; else delete e.dataset.map;
    e.classList.toggle("learnable", !!S.learnOn); e.classList.toggle("armed", !!S.learnOn && S.armed === t);
  });
}

// ---- state to page ----------------------------------------------------------------
const NUM = ["I", "II", "III", "IV", "V", "VI", "VII"];
function chordLabel(c) {
  const st = D.modes[S.mode].step, at = d => Math.floor(d / 7) * 12 + st[d % 7], third = at(c[0] + 2) - at(c[0]) + c[4], fifth = at(c[0] + 4) - at(c[0]);
  let n = NUM[c[0]]; if (third === 3) n = n.toLowerCase(); if (fifth === 6) n += "\u00b0"; if (fifth === 8) n += "+";
  return n + (c[1] ? `<small> ${D.colors[c[1]]}</small>` : "");
}
const sTile = (key, label, val, a, held) => `<div class="tile${held ? " held" : ""}" data-s="${key}" tabindex="0" role="slider" aria-label="${label}"><span class="l">${label}</span><span class="v">${val}</span><span class="t"><i style="--x:${a * 100}%"></i></span></div>`;

function render() {
  if (!S || !D) return;
  if (S.solo >= 0 && S.solo !== part) { part = S.solo; sel = { lane: 0, step: 0 }; }
  if (built !== part) buildPart();
  // Controls
  document.querySelectorAll(".tile[data-p]").forEach(t => {
    const i = +t.dataset.p, d = def(i), n = nChoices(d);
    t.classList.toggle("held", !!S.held[i]);
    t.querySelector(".v").innerHTML = show(i);
    const lock = t.querySelector(".k"); if (lock) lock.classList.toggle("on", !!S.lock[i]);
    if (n) t.querySelectorAll(".t s").forEach((s, q) => s.classList.toggle("on", q === choiceOf(i)));
    else { const b = t.querySelector(".t"), [zlo, zhi] = zone(i, d), w = zhi - zlo; b.style.setProperty("--x", S.v[i] * 100 + "%"); b.style.setProperty("--w", w * 100 + "%"); b.style.setProperty("--a", (w < 1 ? zlo / (1 - w) * 100 : 0) + "%"); t.setAttribute("aria-valuenow", Math.round(S.v[i] * 100)); t.setAttribute("aria-valuetext", t.querySelector(".v").textContent); }
    if (d.id === "Atmosphere.tone" || d.id === "Atmosphere.shape") t.querySelector(".l").textContent = recorded() ? (d.id.endsWith("tone") ? "In key" : "Wander") : d.name;
    if (d.id.endsWith(".dfree")) t.classList.toggle("na", choiceOf(P("dtime")) !== 8);
  });
  const tape = $("#sound .rec"); if (tape) { tape.hidden = !recorded(); $("#sound").classList.toggle("tape", recorded()); }
  // Dials, locks, held counts
  const dials = { harm: S.varyHarm, space: S.varySpace, limit: S.limit }; for (let l = 0; l < 4; l++) dials["l" + l] = S.vary[part][l];
  document.querySelectorAll("[data-dial]").forEach(e => { const x = dials[e.dataset.dial]; e.querySelector("i").style.setProperty("--x", x * 100 + "%"); e.querySelector("b").textContent = Math.round(x * 100); e.style.setProperty("--cap", S.limit * 100 + "%"); e.classList.toggle("capped", e.dataset.dial !== "limit" && x > S.limit); e.setAttribute("aria-valuenow", Math.round(x * 100)); });
  const lockState = { "part": a => S.partLock[a[0]], "layer": a => S.layerLock[a[1]][a[0]], "block": a => S.blockLock[a[1]][a[0]], "harm": a => S.harmLock[a[0]], "space": () => S.spaceLock, "dub": () => S.dubLock };
  document.querySelectorAll('.ic[data-act^="lock "]').forEach(b => { const [, w, ...a] = b.dataset.act.split(" "); b.setAttribute("aria-pressed", !!lockState[w](a.map(Number))); });
  $("#harmony").classList.toggle("locked", !!S.harmLock[2]); $("#space").classList.toggle("locked", !!S.spaceLock); $("#dub").classList.toggle("locked", !!S.dubLock);
  const sent = PARTS.some((n, k) => S.v[P("dub", k)] > 0), sends = $("#dubSends"); sends.textContent = sent ? "Clear sends" : "Set sends"; sends.dataset.tip = sent ? "Take every part back out" : "Send the atmosphere, chords, lead and percussion in, as a place to start"; $("#dub").classList.toggle("idle", !sent || S.v[G("dubmix")] === 0);
  ["pattern", "sound", "effects", "movement"].forEach((id, l) => $("#" + id).classList.toggle("locked", !!(S.layerLock[part][l] || S.partLock[part])));
  document.querySelectorAll("[data-block]").forEach(b => b.classList.toggle("locked", !!S.blockLock[part][BLOCK[b.dataset.block]]));
  document.querySelectorAll("[data-held]").forEach(e => { const n = heldIn(e.dataset.held).count; e.hidden = !n; e.textContent = n + " held"; });
  // Top bar and parts
  const opt = i => esc(D.profiles[i].name), tip = i => { const p = D.profiles[i]; return esc(p.about ? `${p.name}. ${p.about}` : p.name); };
  $("#profile").innerHTML = `<button class="pick" data-menu="profA" data-tip="Randomize leans on this style: ${tip(S.profA)}"><span>${opt(S.profA)}</span></button>
    <div class="dial blend" data-dial2="blend" tabindex="0" role="slider" aria-label="Blend between the two styles" aria-valuenow="${Math.round(S.blend * 100)}" data-tip="Blend toward the second style"><div class="code" style="width:100%"><i style="--x:${S.blend * 100}%"></i></div></div>
    <button class="pick" data-menu="profB" data-tip="The style to blend toward: ${tip(S.profB)}"><span>${opt(S.profB)}</span></button>`;
  document.querySelectorAll("[data-solo]").forEach(b => b.setAttribute("aria-pressed", (S.solo >= 0) === (b.dataset.solo === "1")));
  document.querySelectorAll("#parts > div").forEach((e, k) => {
    const mute = choiceOf(P("mute", k)) === 1; e.classList.toggle("on", k === part); e.classList.toggle("off", mute || (S.solo >= 0 ? S.solo !== k : !!S.soloed && !(S.soloed >> k & 1))); e.querySelector('[data-act^="solopart"]').setAttribute("aria-pressed", !!(S.soloed >> k & 1)); e.querySelector('[data-act^="mute"]').setAttribute("aria-pressed", mute);
  });
  // Harmony
  const [kb, mb] = document.querySelectorAll("#harmony .big button"); kb.textContent = KEYS[S.key]; mb.textContent = D.modes[S.mode].name;
  const mode = D.modes[S.mode]; const inKey = new Set(mode.step.filter((_, d) => mode.active >> d & 1).map(x => (x + S.key) % 12));
  document.querySelectorAll("#keys button").forEach((b, i) => { b.className = i === S.key ? "root" : inKey.has(i) ? "in" : ""; });
  if (adding && S.moves.to.length === adding) { chordTab = adding; chordSel = adding = 0; }      // show what was just added
  chordTab = clamp(chordTab, 0, S.moves.to.length); const chords = chordsOf(chordTab), voicing = voicingOf(chordTab);
  chordSel = clamp(chordSel, 0, chords.length - 1);
  renderMoves();
  $("#prog").innerHTML = chords.map((c, i) => `<button data-chord="${i}" class="${c[5] ? "held " : ""}${i === chordSel ? "sel" : ""}" style="--b:${Math.sqrt(c[3])}"><b>${chordLabel(c)}</b><small>${voicing[i].slice(0, chords.length > 5 ? 0 : 4).map(n => KEYS[n % 12]).join(" ")}</small><small>${c[3]} ${c[3] === 1 ? "bar" : "bars"}</small><i></i></button>`).join("");
  const c = chords[chordSel];
  $("#chordEdit").innerHTML = sTile("c0", "Chord", chordLabel([c[0], 0, 0, 0, c[4]]), c[0] / 6, c[5]) + sTile("c1", "Color", D.colors[c[1]], c[1] / 5, c[5]) + sTile("c2", "Inversion", c[2] || "Root", c[2] / 3, c[5]) + sTile("c3", "Bars", c[3], Math.log2(c[3]) / 7, c[5]) + sTile("c4", "Raised 3rd", c[4] ? "Yes" : "No", c[4], c[5]);
  $("#link").textContent = S.linked ? "Linked" : "Unlinked"; $("#link").style.background = S.linked ? "var(--accent)" : "";
  // Pattern
  const lane = S.pat[part][sel.lane = clamp(sel.lane, 0, S.pat[part].length - 1)]; sel.step = clamp(sel.step, 0, lane.len - 1);
  $("#len span").textContent = lane.len + " steps"; $("#len").classList.toggle("held", !!lane.held);
  const s = lane.s[sel.step], mel = part >= BASS;
  $("#stepEdit").innerHTML = sTile("1", `Step ${sel.step + 1} velocity`, s[1], s[1] / 127, s[7]) + sTile("2", "Chance", s[2] + '<span class="unit">%</span>', s[2] / 100, s[7]) +
    sTile("3", "Timing", (s[3] > 0 ? "+" : "") + s[3] + '<span class="unit">%</span>', (s[3] + 45) / 90, s[7]) + (mel ? sTile("6", "Length", s[6], Math.min(1, s[6] / 16), s[7]) + sTile("5", "Shift", (s[5] > 0 ? "+" : "") + s[5] + '<span class="unit">st</span>', (s[5] + 12) / 24, s[7]) : "");
  // History
  $("#holdMode").textContent = S.autoHold ? "Hold edits on" : "Hold edits off"; $("#holdMode").style.background = S.autoHold ? "var(--accent)" : "";
  const held = S.held.filter(Boolean).length + [S.chords, ...S.moves.to].flat().filter(c => c[5]).length + S.pat.flat().reduce((a, L) => a + (L.held ? 1 : 0) + L.s.filter(s => s[7]).length, 0);
  $("#releaseAll").textContent = held ? `Release all ${held} held` : "None held"; $("#releaseAll").setAttribute("aria-disabled", !held);
  $("#back").setAttribute("aria-disabled", !S.undo); $("#fwd").setAttribute("aria-disabled", !S.redo);
  const row = $("#history .row");
  row.innerHTML = `<button class="shot home" data-act="gohome" aria-label="Go back to home" data-tip="Home: every Randomize is measured from here. Click to return to it."><canvas></canvas></button><button class="quiet" data-act="sethome" data-tip="Make what you hear now the new home. Keep does this too.">Set home</button><div class="gap"></div>` +
    S.recent.map((_, i) => `<button class="shot" data-backto="${S.recentAt[i]}" aria-label="Go back to an earlier result"><canvas></canvas></button>`).join("") + (S.keeps.length && S.recent.length ? '<div class="gap"></div>' : "") +
    S.keeps.map((_, i) => `<div class="shot kept" data-recall="${i}" tabindex="0" role="button" aria-label="Kept result ${i + 1}"><canvas></canvas><button class="x" data-drop="${i}" aria-label="Remove kept result ${i + 1}">\u00d7</button></div>`).join("");
  row.querySelectorAll("canvas").forEach((cv, i) => drawShot(cv, [S.home, ...S.recent, ...S.keeps][i]));
  $("#snap").textContent = S.snap ? "Keys snap" : "Keys free"; $("#snap").style.background = S.snap ? "var(--accent)" : "";
  markMidi();
}
// Home and the progressions it moves to: pick one to see and edit it below.
function renderMoves() {
  const m = S.moves, n = m.to.length, step = (id, name, bars, tip) => `<div class="steps" data-tip="${tip}"><button data-bars="${id}" data-dir="-1" aria-label="${name}: fewer bars">\u2212</button><span>${name} ${bars}</span><button data-bars="${id}" data-dir="1" aria-label="${name}: more bars">+</button></div>`;
  $("#moves").innerHTML = `<div class="tabs">${["Home", ...m.to.map((_, i) => i + 2)].map((t, i) => n ? `<button data-prog="${i}" aria-pressed="${i === chordTab}" aria-label="${i ? "Progression " + t : "Home progression"}" data-tip="${i ? "Where the chords go on turn " + i + ". Click to edit it" : "The progression everything returns to"}">${t}</button>` : "").join("")}${n < 3 ? `<button data-act="move add" class="${n ? "" : "wide"}" data-tip="Adds a progression in the same key. The chords go there after a set number of bars, then come home.">${n ? "+" : "+ Move to other chords"}</button>` : ""}</div>` +
    (n ? step("stay", "Home", m.stay, "Bars at home before the chords move") + step("away", "Away", m.away, "Bars away before they come home") + `<button class="quiet" data-act="move on ${m.on ? 0 : 1}" aria-pressed="${!!m.on}" data-tip="${m.on ? "The chords move between these progressions" : "The chords stay at home"}">${m.on ? "On" : "Off"}</button>` : "");
}
// Where Randomize could put this control with the dials as they are.
function zone(i, d) {
  if (d.flags & NEVER || S.lock[i] || S.held[i]) return [S.v[i], S.v[i]];
  const k = Math.floor(i / D.perPart), layer = { 0: 1, 1: 2, 2: 2, 3: 2, 4: 2, 5: 3, 6: 1, 8: 0 }[d.block];
  const v = Math.min(S.limit, i >= PARTS.length * D.perPart ? S.varySpace : S.vary[k][layer]), far = (v <= .25 ? .6 * v : v <= .75 ? .15 + .7 * (v - .25) : .5 + 2 * (v - .75)) * (d.shi - d.slo);
  return [clamp(S.homeV[i] - far, d.slo, d.shi), clamp(S.homeV[i] + far, d.slo, d.shi)];
}
function heldIn(id) {
  if (id === "harm") return { count: [S.chords, ...S.moves.to].flat().filter(c => c[5]).length, release: ["releasechords"] };
  if (id === "l0") { const n = S.pat[part].reduce((a, L) => a + L.held + L.s.filter(s => s[7]).length, 0), feel = [P("human"), G("swing")].filter(i => S.held[i]); return { count: n + feel.length, release: [...(n ? ["releasesteps " + part] : []), ...feel.map(i => "release " + i)] }; }
  const want = { space: b => b === 7, l1: b => b === 0 || b === 6, l2: b => b >= 1 && b <= 4, l3: b => b === 5 }[id], list = [];
  D.params.forEach((d, i) => { if (S.held[i] && want(d.block) && (id === "space" || Math.floor(i / D.perPart) === part)) list.push("release " + i); });
  return { count: list.length, release: list };
}

function frame() {
  requestAnimationFrame(frame);
  if (!S || !D || document.hidden) return;
  document.querySelectorAll("#parts canvas").forEach(drawPart);
  drawGrid(); drawWave(); drawFx(); drawLfo(); drawScope();
  const [ci, pr, ct] = chordNow();
  document.querySelectorAll("[data-prog]").forEach((b, i) => b.classList.toggle("now", !!(M && M.run && S.moves.on && i === ct)));
  document.querySelectorAll("#prog button").forEach((b, i) => b.style.setProperty("--p", M && M.run && i === ci && ct === chordTab ? pr * 100 + "%" : "0"));
  if (M) {
    const b = Math.max(0, Math.floor(M.beat)); $("#pos").textContent = `${Math.floor(b / 4) + 1}.${b % 4 + 1}`;
    $("#bpm").innerHTML = `${M.bpm.toFixed(M.bpm % 1 ? 1 : 0)}<small>BPM</small>`;
    const play = $("[data-play]"), on = !!(M.play || M.run); if (play.getAttribute("aria-pressed") !== String(on)) { play.setAttribute("aria-pressed", on); play.innerHTML = on ? ICON.stop : ICON.play; play.setAttribute("aria-label", on ? "Stop" : "Play"); }
  }
}

// ---- hands ------------------------------------------------------------------------
const editStep = (l, i, f) => { const s = [...S.pat[part][l].s[i]]; f(s); S.pat[part][l].s[i] = s; send(`step ${part} ${l} ${i} ${s.slice(0, 7).join(" ")}`); };
const setStep = (key, x) => editStep(sel.lane, sel.step, s => { const k = +key; s[k] = k === 1 ? clamp(Math.round(x), 1, 127) : k === 2 ? clamp(Math.round(x), 0, 100) : k === 3 ? clamp(Math.round(x), -45, 45) : k === 5 ? clamp(Math.round(x), -12, 12) : clamp(Math.round(x), 1, 64); });
const setChord = (q, x) => { const c = [...chordsOf(chordTab)[chordSel]]; c[q] = clamp(Math.round(x), q === 3 ? 1 : 0, [6, 5, 3, 128, 1][q]); send(`${inTab()}chord ${chordSel} ${c.slice(0, 5).join(" ")}`); };
const setDial = (id, x) => { x = clamp(x, 0, 1).toFixed(3); send(id === "harm" ? `varyharm ${x}` : id === "space" ? `varyspace ${x}` : id === "limit" ? `limit ${x}` : id === "blend" ? `prof ${S.profA} ${S.profB} ${x}` : `vary ${part} ${id[1]} ${x}`); };
// In Live this is the Set's own tempo, so it only changes when someone asks for exactly that.
const setTempo = x => { x = +clamp(x, 30, 240).toFixed(2); if (Bridge.live && M?.lead === 0) { drag = null; Bridge.needsTempo?.(); } else send(`tempo ${x}`); };
// One sound by itself, once or again and again while its controls are being turned.
let heard = "", repeating = 0;
const repeat = on => {
  clearInterval(repeating); repeating = 0;
  if (on) { if (+heard.split(" ")[0] !== part || !heard) heard = `${part} 0`; const from = part; send("hear " + heard); repeating = setInterval(() => { if (part !== from || M?.run) repeat(false); else send("hear " + heard); }, [700, 700, 1300, 2600, 1100, 5000][part]); }
  renderHears();
};
const renderHears = () => {
  document.querySelectorAll("[data-hear]").forEach((b, l) => { const t = part === PERC ? choiceName(P("type" + (l ? l + 1 : ""))) : `Hear ${PARTS[part].toLowerCase()}`; if (b.textContent !== t) b.textContent = t; b.classList.toggle("now", part === PERC && l === sel.lane); });
  document.querySelector("[data-repeat]")?.setAttribute("aria-pressed", !!repeating);
};
const flash = id => { if (!calm) shuffleUntil[id] = performance.now() + 260; };
const range = { 1: 127, 2: 100, 3: 90, 5: 24, 6: 16 };

let drag = null, moved = false;
addEventListener("pointerdown", e => {
  hideTip();
  if (!e.target.closest("#menu")) closeMenu();
  if (e.button || !S) return;
  if (S.learnOn && learnable(e.target)) { e.preventDefault(); return; }
  const t = e.target.closest(".tile, .dial, #grid, #bpm"); if (!t || e.target.closest(".k")) return;
  moved = false; const x0 = e.clientX, y0 = e.clientY, fine = () => 1;
  const along = ev => ((ev.clientX - x0) - (ev.clientY - y0)) / scale / (ev.shiftKey ? 5 : 1) / (t.classList.contains("fader") ? t.querySelector(".t").clientHeight : 180) * fine();
  if (t.id === "grid") drag = gridDrag(e, t);
  else if (t.id === "bpm") { const v = M.bpm; drag = ev => { const x = v + along(ev) * 60; setTempo(ev.shiftKey ? Math.round(x * 10) / 10 : Math.round(x)); }; }
  else if (t.dataset.dial || t.dataset.dial2) { const c = t.querySelector(".code"), id = t.dataset.dial || t.dataset.dial2, go = ev => { const r = document.querySelector(`[data-dial="${id}"] .code, [data-dial2="${id}"] .code`).getBoundingClientRect(); setDial(id, (ev.clientX - r.left) / r.width); }; if (c.contains(e.target) || c === e.target) go(e); drag = go; }
  else if (t.dataset.s) { const key = t.dataset.s, c = key[0] === "c", v = c ? chordsOf(chordTab)[chordSel][+key[1]] : S.pat[part][sel.lane].s[sel.step][+key]; let last = v; drag = ev => { const a = along(ev), n = c ? (key === "c3" ? 2 ** Math.round(Math.log2(v) + a * 7) : Math.round(v + a * [6, 5, 3, 0, 1.6][+key[1]])) : Math.round(v + a * range[key]); if (n !== last) { last = n; c ? setChord(+key[1], n) : setStep(key, n); } }; }
  else if (!t.classList.contains("choice")) { const i = +t.dataset.p, v = S.v[i]; drag = ev => { S.v[i] = clamp(v + along(ev), 0, 1); send(`p ${i} ${S.v[i].toFixed(5)}`); }; }
  if (drag) { e.preventDefault(); t.focus({ preventScroll: true }); try { document.body.setPointerCapture(e.pointerId); } catch {} }
}, true);
addEventListener("pointermove", e => { if (drag) { if (!moved && !drag.now && Math.abs(e.movementX) + Math.abs(e.movementY) === 0) return; moved = true; drag(e); } });
addEventListener("pointerup", e => { if (drag?.end) drag.end(e); drag = null; });
addEventListener("pointercancel", () => { drag = null; });

function gridDrag(e, c) {
  const r = c.getBoundingClientRect(), lanes = S.pat[part], rows = ROWS[part], n = Math.max(16, ...lanes.map(L => L.len));
  const cell = ev => { const x = (ev.clientX - r.left) / scale, y = (ev.clientY - r.top) / scale, h = c.clientHeight - 14; return [Math.floor((x - LEFT) / (c.clientWidth - LEFT) * n), clamp(1 - y / h, 0, .999)]; };
  let [i, up] = cell(e); const l = part === PERC ? clamp(Math.floor((1 - up) * 4), 0, 3) : 0, L = lanes[l], mel = part === BASS || part === LEAD || part === ATMOS;
  if (part === PERC) sel.lane = l;
  if (i < 0 || i >= L.len) { render(); return null; }
  const deg = Math.floor(up * rows), vel = Math.max(8, Math.ceil(up * rows) / rows * 127);
  // Clicking the tail of a long note picks that note.
  if (mel && !L.s[i][0]) for (let q = i - 1; q >= 0; q--) if (L.s[q][0]) { if (q + L.s[q][6] > i && L.s[q][4] === deg) i = q; break; }
  const s = L.s[i], was = !!s[0] && (!mel || s[4] === deg), again = was && sel.lane === l && sel.step === i;
  sel = { lane: l, step: i };
  if (!was) editStep(l, i, s => { s[0] = 1; if (mel) { s[4] = deg; if (!s[1]) s[1] = 100; } else if (part !== PERC) s[1] = Math.round(vel); else s[1] = 100; });
  render();
  const v0 = S.pat[part][l].s[i][1], y0 = e.clientY; let last = "";
  const f = ev => { const up = cell(ev)[1], x = mel ? Math.floor(up * rows) : part === PERC ? clamp(Math.round(v0 - (ev.clientY - y0) / scale * 1.2), 1, 127) : Math.max(8, Math.round(Math.ceil(up * rows) / rows * 127)); if (String(x) !== last && Math.abs(ev.clientY - y0) > 3) { last = String(x); f.did = true; editStep(l, i, s => { s[mel ? 4 : 1] = x; }); } };
  f.end = () => { if (again && !f.did) editStep(l, i, s => { s[0] = 0; }); };
  return f;
}

addEventListener("click", e => {
  if (!S) return;
  if (S.learnOn && !e.target.closest("#menu")) { const n = learnable(e.target); if (n) { e.stopPropagation(); e.preventDefault(); send("learn " + targetOf(n)); return; } }
  const b = e.target.closest("button, .tile.choice, [data-part], [data-recall]"); if (!b) return;
  const d = b.dataset;
  if (d.pick !== undefined) return;
  if (d.act) {
    e.stopPropagation(); const a = d.act;
    if (d.flash) flash(d.flash);
    if (a.startsWith("mute")) { const k = +a.split(" ")[1]; send(`p ${P("mute", k)} ${choiceOf(P("mute", k)) ? .25 : .75}`); }
    else if (a === "addchord") send(`${inTab()}chords ${chordsOf(chordTab).length + 1}`); else if (a === "cutchord") { const n = chordsOf(chordTab).length; if (n === 1 && chordTab) { send(`move drop ${chordTab - 1}`); chordTab--; } else send(`${inTab()}chords ${Math.max(1, n - 1)}`); }
    else if (a === "randharm" && chordTab) send(`move rand ${chordTab - 1}`); else if (a === "move add") { adding = S.moves.to.length + 1; send(a); }
    else { if (a.startsWith("randpart")) { if (+a.split(" ")[1] === part) ["l0", "l1", "l2", "l3"].forEach(flash); } send(a); }
  } else if (b.id === "randall") { ["l0", "l1", "l2", "l3"].forEach(flash); send("randall"); }
  else if (d.hear) { heard = d.hear; if (part === PERC) { sel.lane = +d.hear.split(" ")[1]; render(); renderHears(); } send("hear " + heard); if (repeating) repeat(true); }
  else if (d.repeat !== undefined) repeat(!repeating);
  else if (d.held) heldIn(d.held).release.forEach(send);
  else if (d.solo !== undefined) send(`solo ${d.solo === "1" ? part : -1}`);
  else if (d.play !== undefined) { const on = M && (M.play || M.run); if (on && Bridge.live && M.run && !M.play && M.lead === 0) Bridge.needsTempo?.(); else { if (!on) repeat(false); send(`play ${on ? 0 : 1}`); } }
  else if (d.len) send(`len ${part} ${sel.lane} ${clamp(S.pat[part][sel.lane].len + +d.len, 1, 64)}`);
  else if (d.key) send(`key ${d.key}`);
  else if (d.chord) { chordSel = +d.chord; render(); }
  else if (d.prog) { chordTab = +d.prog; chordSel = 0; render(); }
  else if (d.bars) { const now = S.moves[d.bars], up = d.dir === "1"; send(`move ${d.bars} ${(up ? BARS.find(b => b > now) : BARS.findLast(b => b < now)) || now}`); }
  else if (d.drop) { e.stopPropagation(); send(`drop ${d.drop}`); }
  else if (d.recall) { ["l0", "l1", "l2", "l3"].forEach(flash); send(`recall ${d.recall}`); }
  else if (d.backto) for (let i = 0; i < +d.backto; i++) send("back");
  else if (b.id === "back") send("back"); else if (b.id === "fwd") send("forward");
  else if (b.id === "learn") send(`learnmode ${S.learnOn ? 0 : 1}`); else if (b.id === "snap") send(`snap ${S.snap ? 0 : 1}`);
  else if (b.id === "link") send(`link ${S.linked ? 0 : 1}`); else if (b.id === "holdMode") send(`hold ${S.autoHold ? 0 : 1}`);
  else if (d.menu) openMenu(b, d.menu);
  else if (d.p) openMenu(b, "p", +d.p);
  else if (d.part) { part = +d.part; sel = { lane: 0, step: 0 }; send(`focus ${part}`); if (S.solo >= 0) send(`solo ${part}`); render(); renderHears(); if (typeof renderArrange === "function") renderArrange(); }
});
addEventListener("dblclick", e => { const t = e.target.closest(".tile[data-p]"); if (t && !t.classList.contains("choice") && !e.target.closest(".k")) send(`p ${t.dataset.p} ${def(+t.dataset.p).def}`); });
addEventListener("keydown", e => {
  if (e.key === "Escape") return closeMenu();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.target.matches?.("input")) { e.preventDefault(); e.stopPropagation(); send(e.shiftKey ? "forward" : "back"); return; }
  const t = document.activeElement, dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (t.closest?.("#menu")) { if (dir) { e.preventDefault(); const o = [...document.querySelectorAll("#menu button:not(:disabled)")]; o[wrap(o.indexOf(t) - dir * (e.key.endsWith("Up") || e.key.endsWith("Down") ? 1 : -1), o.length)]?.focus(); } return; }
  if (t.id === "grid" && S) {
    const L = S.pat[part][sel.lane];
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { sel.step = wrap(sel.step + dir, L.len); render(); e.preventDefault(); }
    else if (dir) { e.preventDefault(); if (part === PERC) { sel.lane = wrap(sel.lane - dir, 4); render(); } else editStep(0, sel.step, s => { if (part === KICK || part === CHORDS) s[1] = clamp(s[1] + dir * 8, 1, 127); else s[4] = clamp(s[4] + dir, 0, 20); }); }
    else if (e.key === "Enter" || e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); editStep(sel.lane, sel.step, s => { s[0] = e.key === "Enter" ? +!s[0] : 0; }); }
    return;
  }
  if ((e.key === "Enter" || e.key === " ") && (t.matches?.(".tile.choice") || t.dataset?.recall)) { e.preventDefault(); t.click(); return; }
  if (!dir || !t.matches?.(".tile, .dial, #bpm")) return;
  e.preventDefault(); const key = t.dataset.s, step = e.shiftKey ? .1 : .02;
  if (t.id === "bpm") setTempo(M.bpm + dir);
  else if (key) { key[0] === "c" ? setChord(+key[1], key === "c3" ? chordsOf(chordTab)[chordSel][3] * 2 ** dir : chordsOf(chordTab)[chordSel][+key[1]] + dir) : setStep(key, S.pat[part][sel.lane].s[sel.step][+key] + dir * (e.shiftKey ? 10 : 1)); document.querySelector(`[data-s="${key}"]`)?.focus(); }
  else if (t.dataset.dial || t.dataset.dial2) { const id = t.dataset.dial || t.dataset.dial2; setDial(id, (+t.getAttribute("aria-valuenow") + dir * (e.shiftKey ? 10 : 1)) / 100); document.querySelector(`[data-dial="${id}"], [data-dial2="${id}"]`)?.focus(); }
  else if (t.dataset.p) { const i = +t.dataset.p, n = nChoices(def(i)); send(`p ${i} ${n ? (clamp(choiceOf(i) + dir, 0, n - 1) + .5) / n : clamp(S.v[i] + dir * step, 0, 1).toFixed(5)}`); }
});

// ---- menus and hints --------------------------------------------------------------
addEventListener("contextmenu", e => {
  e.preventDefault(); if (!S || e.target.closest("#menu")) return;
  if (e.target.closest("#learn")) return showMenu(e.target.closest("#learn"), [["Save this MIDI layout", "savelayout"], ["Load the saved layout", "loadlayout"], ["Clear all mappings", "unlearnall"]]);
  const n = learnable(e.target), t = n && targetOf(n); if (!t) return;
  const m = S.midi.find(m => m.t === t), value = !t.startsWith("do:"), i = n.dataset.p !== undefined ? +n.dataset.p : -1, list = [];
  if (i >= 0 && S.held[i]) list.push(["Release hold", `release ${i}`]);
  if (i >= 0) list.push(["Reset", `p ${i} ${def(i).def}`]);
  if (m) {
    list.push([`Clear ${mapName(m)}`, `unlearn ${t}`]);
    if (value) { const now = i >= 0 ? S.v[i] : +n.getAttribute("aria-valuenow") / 100; list.push(["Range: start here", `midirange ${t} ${now} ${m.hi}`], ["Range: end here", `midirange ${t} ${m.lo} ${now}`], ["Range: full", `midirange ${t} 0 1`]); }
  } else list.push(["Learn MIDI", ["learnmode 1", `learn ${t}`]]);
  if (value) { const k = S.knobs.indexOf(t); if (k >= 0) list.push([`Unlink from Live knob ${k + 1}`, `knob ${k} -`]); else S.knobs.forEach((x, q) => { if (!x) list.push([`Link to Live knob ${q + 1}`, `knob ${q} ${t}`]); }); }
  showMenu(n, list);
});
function showMenu(at, list) {
  const m = $("#menu"); menuFrom = at;
  m.innerHTML = list.map(([l], q) => `<button role="option" data-pick="${q}">${esc(l)}</button>`).join("");
  placeMenu(at);
  m.onclick = e => { const o = e.target.closest("[data-pick]"); if (o) { [list[+o.dataset.pick][1]].flat().forEach(send); closeMenu(); } };
  m.querySelector("button")?.focus({ preventScroll: true });
}
function placeMenu(at) {
  const m = $("#menu"); m.hidden = false; const r = at.getBoundingClientRect(), b = m.getBoundingClientRect();
  m.style.left = clamp(r.left, 6, innerWidth - b.width - 6) + "px"; m.style.top = (r.bottom + b.height + 8 > innerHeight ? Math.max(6, r.top - b.height - 4) : r.bottom + 4) + "px";
}
let menuFrom = null;
function openMenu(at, kind, i) {
  let items, now, pick;
  if (kind === "key") { items = KEYS; now = S.key; pick = q => `key ${q}`; }
  else if (kind === "mode") { items = D.modes.map(m => m.name); now = S.mode; pick = q => `mode ${q}`; }
  else if (kind === "profA" || kind === "profB") return openStyles(at, kind);
  else { items = def(i).choices.split("|"); now = choiceOf(i); pick = q => `p ${i} ${(q + .5) / items.length}`; }
  const m = $("#menu"); menuFrom = at;
  m.innerHTML = items.map((t, q) => `<button role="option" data-pick="${q}" aria-selected="${q === now}"${t === "Sample" || (t === "Recording" && !S.recs) ? " disabled" : ""}>${esc(t)}${t === "Sample" ? " (needs a folder)" : t === "Recording" && !S.recs ? " (still loading)" : ""}</button>`).join("");
  if (kind !== "key" && kind !== "mode" && def(i)?.id === "Atmosphere.rec") ["Nature", "Industrial", "Human"].forEach((name, g) => {      // the list grows at its end, so the menu sorts it
    m.insertAdjacentHTML("beforeend", `<small>${name}</small>`); D.recs.forEach((r, q) => r.group === g && m.append(m.querySelector(`[data-pick="${q}"]`)));
  });
  placeMenu(at);
  m.onclick = e => { const o = e.target.closest("[data-pick]"); if (o && !o.disabled) { send(pick(+o.dataset.pick)); if (kind === "profA" && !Bridge.live && +o.dataset.pick < items.length - 1) { const p = D.profiles[+o.dataset.pick] || { lo: S.song.bpm, hi: S.song.bpm }; send(`tempo ${Math.round((p.lo + p.hi) / 2)}`); } closeMenu(); } };
  const on = m.querySelector("[aria-selected=true]"); on?.focus({ preventScroll: true }); if (on) m.scrollTop = on.offsetTop - m.clientHeight / 2;
}
// The styles, sorted by family. 
function openStyles(at, kind) {
  const m = $("#menu"), first = D.profiles.findIndex(p => p.family), song = first - 1, families = [...new Set(D.profiles.slice(first).map(p => p.family))], now = S[kind]; menuFrom = at;
  const item = (q, name, tempo, about) => `<button role="option" data-pick="${q}" aria-selected="${q === now}"><b>${esc(name)}</b><i>${tempo}</i><span>${esc(about)}</span></button>`;
  m.className = "styles"; m.style.setProperty("--n", families.length);
  m.innerHTML = `<p>${kind === "profA" ? "Randomize leans on this style" : "Blend toward this style, as far as the bar between them says"}</p>` + (S.song ? `<div class="wide">${item(song, "Your song", Math.round(S.song.bpm), S.song.name)}</div>` : "") +
    families.map(f => `<div><small>${esc(f)}</small>${D.profiles.map((p, q) => [p, q]).filter(([p]) => p.family === f).sort((x, y) => x[0].lo + x[0].hi - y[0].lo - y[0].hi).map(([p, q]) => item(q, p.name, `${p.lo}\u2013${p.hi}`, p.about)).join("")}</div>`).join("");
  placeMenu(at);
  m.onclick = e => {
    const o = e.target.closest("[data-pick]"); if (!o) return;
    const q = +o.dataset.pick, p = q === song ? { lo: S.song.bpm, hi: S.song.bpm } : D.profiles[q];
    send(kind === "profA" ? `prof ${q} ${S.profB} ${S.blend}` : `prof ${S.profA} ${q} ${S.blend}`);
    if (kind === "profA" && !Bridge.live) send(`tempo ${Math.round((p.lo + p.hi) / 2)}`);
    closeMenu();
  };
  const on = m.querySelector("[aria-selected=true]"); (on || m.querySelector("button")).focus({ preventScroll: true }); if (on) m.scrollTop = on.offsetTop - m.clientHeight / 2;
}
function closeMenu() { const m = $("#menu"); if (!m.hidden) { m.hidden = true; m.className = ""; menuFrom?.isConnected && menuFrom.focus({ preventScroll: true }); } }
let tipTimer = 0;
const hideTip = () => { clearTimeout(tipTimer); $("#tip").hidden = true; };
addEventListener("pointerover", e => {
  hideTip(); const t = e.target.closest("[data-tip]"); if (!t || drag) return;
  tipTimer = setTimeout(() => { const p = $("#tip"); p.textContent = t.dataset.tip; p.hidden = false; const r = t.getBoundingClientRect(), b = p.getBoundingClientRect(); p.style.left = clamp(r.left, 6, innerWidth - b.width - 6) + "px"; p.style.top = (r.bottom + b.height + 10 > innerHeight ? r.top - b.height - 6 : r.bottom + 6) + "px"; }, 550);
});

// The plugin window and wide browser windows scale the whole face; narrow ones stack it.
let scale = 1;
const TALL = 982;
function fit() {
  const wide = Bridge.plugin || innerWidth >= 1000, a = $("#app");
  scale = wide ? (Bridge.plugin ? Math.min(innerWidth / 1200, innerHeight / TALL) : Math.min(innerWidth / 1200, Math.max(innerHeight / TALL, innerWidth / 1200 * .8))) : 1;
  a.style.transform = wide ? `scale(${scale})` : ""; a.style.marginLeft = wide ? Math.max(0, (innerWidth - 1200 * scale) / 2) + "px" : "";
  document.body.style.height = wide ? TALL * scale + "px" : "";
}
addEventListener("resize", () => { fit(); render(); });

Bridge.defs = d => { D = d; d.params.forEach((p, i) => { idx[p.id] = i; }); buildStatic(); };
let first = true;
Bridge.state = s => { S = s; if (first) { first = false; part = s.focus; fit(); requestAnimationFrame(frame); } render(); renderHears(); if (typeof renderSong === "function") renderSong(); if (typeof renderArrange === "function") renderArrange(); };
Bridge.meter = m => { const bpm = M?.bpm; M = m; if (typeof renderSong === "function") renderSong(); if (bpm !== m.bpm && typeof renderArrange === "function") renderArrange(); };
Bridge.start();
