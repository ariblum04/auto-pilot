// Listens to one reference song and describes it in numbers: tempo, key, rhythm, energy and texture.
// It runs here, on this computer. The audio is dropped once it has been measured; what stays is about
// 8 KB of measurements, saved with the Live Set, so another part of the song can be picked later.
"use strict";
const Song = (() => {
const RATE = 22050, UNITS = 128, STEPS = 16;
// Same order as kModes in core/Theory.h.
const MODES = [[0, 2, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 9, 10], [0, 1, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 10], [0, 2, 4, 5, 7, 9, 11], [0, 2, 4, 6, 7, 9, 11], [0, 3, 5, 7, 10], [0, 1, 4, 5, 7, 8, 10], [0, 7]];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), unit = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] || 0;

// In-place radix-2 FFT with its tables made once per size.
function fft(n) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < n; i++) if (rev[i] > i) { let t = re[i]; re[i] = re[rev[i]]; re[rev[i]] = t; t = im[i]; im[i] = im[rev[i]]; im[rev[i]] = t; }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = i, k = 0; j < i + half; j++, k += step) {
        const l = j + half, a = re[l] * cos[k] + im[l] * sin[k], b = im[l] * cos[k] - re[l] * sin[k];
        re[l] = re[j] - a; im[l] = im[j] - b; re[j] += a; im[j] += b;
      }
    }
  };
}

// Tempo from how well the hits line up with an even grid, judged over the whole song.
function findBeat(onset, fps, want) {
  const n = onset.length, lagLo = Math.floor(fps * 60 / 190), lagHi = Math.ceil(fps * 60 / 55) * 4;
  const ac = new Float64Array(lagHi + 2);
  let zero = 1e-9; for (let i = 0; i < n; i++) zero += onset[i] * onset[i];
  for (let lag = lagLo; lag <= lagHi && lag < n; lag++) { let s = 0; for (let i = lag; i < n; i++) s += onset[i] * onset[i - lag]; ac[lag] = s / zero * n / (n - lag); }
  const read = x => { const i = Math.floor(x), f = x - i; return i + 1 < ac.length ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
  const near = x => Math.max(read(x - 1), read(x), read(x + 1));
  const cand = [];
  for (let b = 58; b <= 180; b += .25) {
    const beat = fps * 60 / b;
    // Beats, half beats and bars should all repeat. People mostly feel a pulse near 120.
    cand.push([(near(beat) + .6 * near(beat * 2) + .8 * near(beat * 4) + .3 * near(beat / 2)) * Math.exp(-.5 * (Math.log2(b / 118) / .75) ** 2) * (b > 150 ? .8 : 1), b]);
  }
  const tops = cand.filter(([v], i) => v >= (cand[i - 1]?.[0] ?? 0) && v >= (cand[i + 1]?.[0] ?? 0)).sort((x, y) => y[0] - x[0]).slice(0, 7);
  if (!tops.length) tops.push([1, 120]);
  if (want) tops.splice(0, tops.length, [1, want]);          // told to count at half or double
  // Then finely: the tempo whose grid collects the most hits from first bar to last. Only the hits
  // themselves are needed for this, which keeps it quick.
  const at_ = [], h_ = []; let sum = 1e-9;
  for (let i = 1; i < n - 1; i++) if (onset[i] > .15 && onset[i] >= onset[i - 1] && onset[i] > onset[i + 1]) { at_.push(i + .5 * (onset[i - 1] - onset[i + 1]) / (onset[i - 1] - 2 * onset[i] + onset[i + 1] - 1e-9)); h_.push(onset[i]); sum += onset[i]; }
  const pull = (b, div) => { const w = 2 * Math.PI * b / 60 * div / fps; let c = 0, s = 0; for (let i = 0; i < h_.length; i++) { c += h_[i] * Math.cos(w * at_[i]); s += h_[i] * Math.sin(w * at_[i]); } return [Math.hypot(c, s) / sum, Math.atan2(s, c)]; };
  const grip = b => pull(b, 4)[0] + pull(b, 2)[0] + .7 * pull(b, 1)[0];
  const step = clamp(4 / (n / fps), .005, .1);         // a longer song pins the tempo down more tightly
  let top = -1, fine = 120, best = -1;
  for (const [v, b0] of tops) {
    let g = -1, f = b0; for (let b = b0 - .9; b <= b0 + .9; b += step) { const x = grip(b); if (x > g) { g = x; f = b; } }
    const score = g * Math.sqrt(v / tops[0][0]); if (score > best) { best = score; top = g; fine = f; }
  }
  if (Math.abs(fine - Math.round(fine)) < step * 1.5) fine = Math.round(fine);
  // Steadiness: how much sharper the hits sit on this grid than on unrelated ones.
  let other = 0; for (const r of [1.137, .871, 1.231, .787]) other = Math.max(other, grip(fine * r));
  return { bpm: fine, steady: clamp((top - other) / .5, 0, 1), phase: pull(fine, 4)[1] };
}

async function analyze(mid, side, rate = RATE, tell = () => {}, want = 0) {
  const N = 1024, HOP = 256, fps = rate / HOP, frames = Math.max(1, Math.floor((mid.length - N) / HOP));
  if (mid.length < rate * 4) throw new Error("short");
  let peak = 0; for (let i = 0; i < mid.length; i++) peak = Math.max(peak, Math.abs(mid[i]));
  if (peak < 1e-4) throw new Error("silent");
  let slept = performance.now();
  const rest = async x => { if (performance.now() - slept > 12) { tell(x); await new Promise(r => setTimeout(r)); slept = performance.now(); } };

  // Short windows: hits per band, loudness, brightness, hiss.
  const run = fft(N), win = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
  const re = new Float64Array(N), im = new Float64Array(N), bin = hz => Math.round(hz * N / rate);
  const edges = [[bin(30) || 1, bin(140)], [bin(180), bin(2200)], [bin(3500), bin(10000)]];
  const hit = [0, 1, 2].map(() => new Float32Array(frames)), bright = new Float32Array(frames), hiss = new Float32Array(frames), power = new Float32Array(frames), low = new Float32Array(frames), sidePower = new Float32Array(frames);
  let was = new Float64Array(N / 2), now = new Float64Array(N / 2);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    let sq = 0, sd = 0;
    for (let i = 0; i < N; i++) { const x = mid[o + i]; re[i] = x * win[i]; im[i] = 0; sq += x * x; sd += side[o + i] * side[o + i]; }
    run(re, im);
    let num = 0, den = 1e-12, logs = 0, sum = 1e-12, cnt = 0, lowP = 0;
    for (let b = 1; b < N / 2; b++) {
      const p = (re[b] * re[b] + im[b] * im[b]) / (N * N), hz = b * rate / N, m = Math.sqrt(p);
      now[b] = Math.log1p(1000 * m / peak);
      num += m * hz; den += m;
      if (hz < 150) lowP += p; if (hz > 500 && hz < 8000) { logs += Math.log(p + 1e-12); sum += p; cnt++; }
    }
    let all = 1e-12; for (let b = 1; b < N / 2; b++) all += (re[b] * re[b] + im[b] * im[b]) / (N * N);
    edges.forEach(([a, z], e) => { let s = 0; for (let b = a; b < z; b++) s += Math.max(0, now[b] - was[b]); hit[e][f] = f ? s / (z - a) : 0; });
    bright[f] = num / den; hiss[f] = Math.exp(logs / cnt) / (sum / cnt) * unit(10 * Math.log10(sum / all), -45, -22); power[f] = sq / N; sidePower[f] = sd / N; low[f] = lowP / all;
    [was, now] = [now, was];
    if (!(f & 63)) await rest(.65 * f / frames);
  }
  // Keep only what rises above the local average, so a wash of sound doesn't count as hits.
  for (const h of hit) {
    const W = Math.round(fps * .25), src = h.slice(); let s = 0;
    for (let i = 0; i < Math.min(W, frames); i++) s += src[i];
    for (let i = 0; i < frames; i++) { if (i + W < frames) s += src[i + W]; if (i - W - 1 >= 0) s -= src[i - W - 1]; h[i] = Math.max(0, src[i] - 1.25 * s / (2 * W + 1)); }
  }
  const scaleOf = h => { const s = Array.from(h).filter(x => x > 0).sort((a, b) => a - b); return at(s, .97) || 1; };
  const loudHit = hit.map(scaleOf), onset = new Float32Array(frames);
  const floor = [.15, .03, .012];             // hits smaller than this are only ripples in a held sound
  hit.forEach((h, e) => { for (let i = 0; i < frames; i++) { h[i] = loudHit[e] > floor[e] ? Math.min(1.5, h[i] / loudHit[e]) : 0; onset[i] += h[i]; } });
  tell(.68);
  const beat = findBeat(onset, fps, want);
  await rest(.72);
  const sixteenth = fps * 15 / beat.bpm;       // frames per step

  // Long windows: which notes sound, and which are in the bass.
  const NN = 8192, HH = 4096, big = fft(NN), wr = new Float64Array(NN), wi = new Float64Array(NN), rows = Math.max(1, Math.floor((mid.length - NN) / HH));
  const bigWin = Float64Array.from({ length: NN }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / NN));
  const chroma = Array.from({ length: rows }, () => new Float32Array(24)), tune = [0, 0], peaks = [];
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < NN; i++) { wr[i] = mid[r * HH + i] * bigWin[i]; wi[i] = 0; }
    big(wr, wi);
    const mag = b => Math.hypot(wr[b], wi[b]);
    let c = mag(9), b0 = mag(8); const from = peaks.length;
    for (let b = 10; b < 1800 * NN / rate; b++) {
      const d = mag(b);
      if (c > b0 && c > d) {                   // spectral peaks only, placed between bins
        const x = b - 1 + .5 * (b0 - d) / (b0 - 2 * c + d + 1e-12), note = 69 + 12 * Math.log2(x * rate / NN / 440);
        peaks.push([r, note, Math.sqrt(c)]);
        const w = 2 * Math.PI * note; if (note > 45) { tune[0] += Math.sqrt(c) * Math.cos(w); tune[1] += Math.sqrt(c) * Math.sin(w); }
      }
      b0 = c; c = d;
    }
    // A held low note also rings at its overtones, and the fifth one sounds like a major third. Take those out.
    for (let i = peaks.length - 1; i > from; i--) for (let j = from; j < i; j++) {
      const ratio = 2 ** ((peaks[i][1] - peaks[j][1]) / 12), h = Math.round(ratio);
      if (h > 2 && h < 13 && h !== 4 && h !== 8 && Math.abs(12 * Math.log2(ratio / h)) < .3) peaks[i][2] = Math.max(0, peaks[i][2] - peaks[j][2] * 1.1 / Math.sqrt(h));
    }
    if (!(r & 7)) await rest(.72 + .2 * r / rows);
  }
  const off = Math.atan2(tune[1], tune[0]) / (2 * Math.PI);      // songs aren't always at A = 440
  for (const [r, n, w] of peaks) {
    const near = Math.round(n - off), miss = Math.abs(n - off - near), pc = ((near % 12) + 12) % 12, g = w * Math.max(0, 1 - miss * 2.5);
    chroma[r][pc] += g; if (near < 52) chroma[r][12 + pc] += g;
  }

  // Where the bar starts: the rotation of the steps whose first beat has the most low end.
  // The window's middle is where a hit is seen, so the grid is read from there.
  const first = ((beat.phase / (2 * Math.PI)) * sixteenth % sixteenth + sixteenth) % sixteenth;
  const total = Math.max(STEPS, Math.floor((frames - first) / sixteenth));
  const grid = hit.map(h => { const g = new Float32Array(total); for (let s = 0; s < total; s++) { const c = first + s * sixteenth, a = Math.max(0, Math.round(c - sixteenth * .3)), z = Math.min(frames - 1, Math.round(c + sixteenth * .4)); let m = 0; for (let i = a; i <= z; i++) m = Math.max(m, h[i]); g[s] = m; } return g; });
  const spin = Array.from({ length: STEPS }, () => [0, 0, 0]);
  for (let s = 0; s < total; s++) for (let e = 0; e < 3; e++) spin[s % STEPS][e] += grid[e][s];
  let start = 0, bestStart = -1;
  for (let r = 0; r < STEPS; r++) {
    const v = (s, e) => spin[(r + s) % STEPS][e];
    // Kick on the beat, clap on two and four, busy hats between.
    const s = 2 * v(0, 0) + v(4, 0) + v(8, 0) + v(12, 0) + .6 * (v(4, 1) + v(12, 1)) + .4 * (v(2, 2) + v(6, 2) + v(10, 2) + v(14, 2)) - .5 * (v(3, 0) + v(7, 0) + v(11, 0) + v(15, 0));
    if (s > bestStart + 1e-6) { bestStart = s; start = r; }
  }
  const zeroStep = start;

  // Swing: how late the second sixteenth of each pair usually lands, from the hits above the bass.
  const pair = sixteenth * 2, BINS = 60, where = new Float64Array(BINS), origin = first + (zeroStep % 2) * sixteenth;
  for (let i = 1; i < frames - 1; i++) { const q = j => hit[1][j] + hit[2][j], x = q(i); if (x > .4 && x >= q(i - 1) && x > q(i + 1)) where[((Math.round((i - origin) / pair * BINS) % BINS) + BINS) % BINS] += Math.min(1, x); }
  const smooth = i => { let v = 0; for (let j = -3; j <= 3; j++) v += where[(i + j + BINS) % BINS] * (4 - Math.abs(j)); return v; };
  const crest = (a, z) => { let m = -1, w = a; for (let i = a; i <= z; i++) if (smooth(i) > m) { m = smooth(i); w = i; } let n = 0, d = 1e-9; for (let j = -3; j <= 3; j++) { const v = where[(w + j + BINS) % BINS]; n += v * (w + j); d += v; } return [n / d, m]; };
  const [onAt, onTop] = crest(-8, 8), [offAt, offTop] = crest(25, 44);
  const swing = beat.steady > .25 && offTop > .12 * onTop && offTop > 20 ? clamp(100 * (offAt - onAt) / BINS, 50, 66) : 50;

  // One row per stretch of whole bars.
  const bars = Math.max(1, Math.floor((total - zeroStep) / STEPS)), per = Math.ceil(bars / UNITS), units = [];
  for (let u = 0; u * per < bars; u++) {
    const s0 = zeroStep + u * per * STEPS, s1 = Math.min(total, s0 + per * STEPS), f0 = Math.floor(first + s0 * sixteenth), f1 = Math.min(frames, Math.floor(first + s1 * sixteenth));
    const row = { steps: new Float32Array(48), notes: new Float32Array(24), v: [] };
    for (let s = s0; s < s1; s++) for (let e = 0; e < 3; e++) row.steps[e * STEPS + (s - s0) % STEPS] += grid[e][s] * STEPS / (s1 - s0);
    const slice = a => a.subarray(f0, Math.max(f0 + 1, f1)), p = slice(power), env = Array.from(p, Math.sqrt).sort((a, b) => a - b);
    const rms = Math.sqrt(mean(Array.from(p))), weightMean = a => { let n = 0, d = 1e-12; const x = slice(a); for (let i = 0; i < x.length; i++) { n += x[i] * p[i]; d += p[i]; } return n / d; };
    row.v = [
      unit(20 * Math.log10(rms + 1e-9), -42, -6),                                   // loudness
      unit(Math.log2(weightMean(bright) + 1), Math.log2(250), Math.log2(5500)),     // brightness
      unit(weightMean(hiss), .02, .5),                                              // hiss
      unit(Math.sqrt(mean(Array.from(slice(sidePower)))) / (rms + 1e-9), 0, .9),    // width
      unit(at(env, .15) / (at(env, .95) + 1e-9), .02, .7),                          // sustain: how full the gaps are
      weightMean(low),                                                              // share of low end
    ];
    const r0 = Math.floor(f0 * HOP / HH), r1 = Math.max(r0 + 1, Math.min(rows, Math.floor(f1 * HOP / HH)));
    for (let r = r0; r < r1 && r < rows; r++) for (let i = 0; i < 24; i++) row.notes[i] += chroma[r][i];
    for (const [a, z] of [[0, 12], [12, 24]]) { const m = Math.max(1e-9, ...row.notes.subarray(a, z)); for (let i = a; i < z; i++) row.notes[i] /= m; }
    units.push(row);
  }
  tell(1);
  return { bpm: beat.bpm, steady: beat.steady, swing, secs: mid.length / rate, per, units };
}

// ---- saved form: one byte per value, as text -----------------------------------------
function pack(d) {
  const row = 24 + 12 + 6, b = new Uint8Array(d.units.length * row);
  d.units.forEach((u, q) => {
    const nib = (a, i, top) => clamp(Math.round(a[i] / top * 15), 0, 15);
    for (let i = 0; i < 24; i++) b[q * row + i] = nib(u.steps, i * 2, 1.2) << 4 | nib(u.steps, i * 2 + 1, 1.2);
    for (let i = 0; i < 12; i++) b[q * row + 24 + i] = nib(u.notes, i * 2, 1) << 4 | nib(u.notes, i * 2 + 1, 1);
    for (let i = 0; i < 6; i++) b[q * row + 36 + i] = Math.round(clamp(u.v[i], 0, 1) * 255);
  });
  let s = ""; for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}
function unpack(song) {
  const row = 42, s = atob(song.data), units = [];
  for (let q = 0; (q + 1) * row <= s.length; q++) {
    const g = i => s.charCodeAt(q * row + i), steps = new Float32Array(48), notes = new Float32Array(24);
    for (let i = 0; i < 24; i++) { steps[i * 2] = (g(i) >> 4) / 15 * 1.2; steps[i * 2 + 1] = (g(i) & 15) / 15 * 1.2; }
    for (let i = 0; i < 12; i++) { notes[i * 2] = (g(24 + i) >> 4) / 15; notes[i * 2 + 1] = (g(24 + i) & 15) / 15; }
    units.push({ steps, notes, v: [0, 1, 2, 3, 4, 5].map(i => g(36 + i) / 255) });
  }
  return { bpm: song.bpm, steady: song.steady, swing: song.swing, secs: song.secs, per: song.per, units };
}

// ---- what Randomize works from, for the units a to b -----------------------------------
function findKey(notes, bass) {
  const total = mean(notes) * 12 + 1e-9, low = mean(bass) * 12 + 1e-9, scores = [];
  for (let key = 0; key < 12; key++) MODES.forEach((m, q) => {
    if (q === 6 || q === 8) return;
    const inside = m.reduce((s, x) => s + notes[(key + x) % 12], 0) / total, third = notes[(key + m[2]) % 12] / total;
    const root = notes[key] / total, fifth = notes[(key + 7) % 12] / total, bassRoot = bass[key] / low, bassFifth = bass[(key + 7) % 12] / low;
    // The scale that holds the notes, on the root the bass keeps returning to. Rare scales need better evidence.
    scores.push([1.6 * inside + .9 * root + .35 * fifth + .4 * third + .9 * bassRoot + .15 * bassFifth - [0, .03, .03, .04, .03, .07, 0, .05][q], key, q]);
  });
  scores.sort((a, b) => b[0] - a[0]);
  const [s0, key] = scores[0], modes = new Array(9).fill(0);
  for (const [s, k, q] of scores) if (k === key) modes[q] = Math.exp((s - s0) / .035);
  // Few different notes: the narrower scales fit too.
  const in5 = MODES[6].reduce((s, x) => s + notes[(key + x) % 12], 0) / total, in2 = (notes[key] + notes[(key + 7) % 12]) / total;
  if (in5 > .86) modes[6] = 1.2; if (in2 > .68) modes[8] = 1.5;
  const sum = modes.reduce((a, b) => a + b, 0);
  const next = scores.find(x => x[1] !== key);
  return { key, modes: modes.map(x => x < sum * .02 ? 0 : x / sum), sure: clamp((s0 - next[0]) / .25, 0, 1) };
}
function style(d, a = 0, b = d.units.length) {
  const us = d.units.slice(a, Math.max(a + 1, b)), steps = new Float32Array(48), notes = new Float32Array(24), v = [0, 0, 0, 0, 0, 0];
  for (const u of us) { u.steps.forEach((x, i) => { steps[i] += x / us.length; }); u.notes.forEach((x, i) => { notes[i] += x * (.2 + u.v[0]) / us.length; }); u.v.forEach((x, i) => { v[i] += x / us.length; }); }
  // What stands out from the constant layer in each band.
  for (let e = 0; e < 3; e++) { const x = steps.subarray(e * 16, e * 16 + 16), lo = Math.min(...x) * .8, hi = Math.max(...x); for (let i = 0; i < 16; i++) x[i] = hi > .12 ? (x[i] - lo) / (hi - lo) * Math.min(1, hi * 1.3) : 0; }
  const [loud, bright, hiss, width, sustain, low] = v, key = findKey(notes.subarray(0, 12), notes.subarray(12));
  // Chord movement: how different the notes of neighboring stretches are.
  const cos = (x, y) => { let n = 0, p = 1e-9, q = 1e-9; for (let i = 0; i < 24; i++) { n += x[i] * y[i]; p += x[i] * x[i]; q += y[i] * y[i]; } return n / Math.sqrt(p * q); };
  let moved = 0; for (let i = 1; i < us.length; i++) moved += cos(us[i].notes, us[i - 1].notes) < .82;
  const change = us.length > 1 ? moved / (us.length - 1) / d.per : 0;                // chord changes per bar
  const bandHits = e => { let n = 0; for (let i = 0; i < 16; i++) n += unit(steps[e * 16 + i], .12, .6); return n; };
  const hits = [bandHits(0), bandHits(1), bandHits(2)];
  const busy = unit(hits[0] * .8 + hits[1] + hits[2], 1, 24), beat = clamp(d.steady * (.4 + .6 * unit(Math.max(...steps), .15, .7)), 0, 1);
  const pace = unit(d.bpm, 70, 150);
  const energy = clamp(.34 * unit(loud, .35, .95) + .28 * busy + .2 * pace + .18 * beat, 0, 1);
  const r = x => Math.round(x * 1000) / 1000;
  return { a, b: Math.max(a + 1, b), key: key.key, modes: key.modes.map(r), sure: r(key.sure), change: r(change), beat: r(beat), energy: r(energy), busy: r(busy), loud: r(loud), bright: r(bright), hiss: r(hiss), width: r(width), sustain: r(sustain), low: r(low), hits: hits.map(r), steps: Array.from(steps, r) };
}

// A file from the drop section or the file picker, as sound at the rate the measurements use.
async function open(file, tell = () => {}) {
  const bytes = await file.arrayBuffer();
  const Make = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let ctx; try { ctx = new Make(1, 1, RATE); } catch { ctx = new Make(1, 1, RATE * 2); }      // some browsers refuse low rates
  let sound;
  try { sound = await new Promise((ok, no) => { const p = ctx.decodeAudioData(bytes, ok, no); p?.catch?.(no); }); } catch { throw new Error("unreadable"); }
  const half = sound.sampleRate > 30000 ? 2 : 1, rate = sound.sampleRate / half, n = Math.min(Math.floor(sound.length / half), Math.round(rate * 900)), L = sound.getChannelData(0), R = sound.numberOfChannels > 1 ? sound.getChannelData(1) : L;
  const mid = new Float32Array(n), side = new Float32Array(n);
  for (let i = 0; i < n; i++) { const j = i * half, l = (L[j] + L[j + half - 1]) * .5, r = (R[j] + R[j + half - 1]) * .5; mid[i] = (l + r) * .5; side[i] = (l - r) * .5; }
  return [await analyze(mid, side, rate, tell), [mid, side, rate]];
}
return { analyze, pack, unpack, style, open, RATE };
})();
if (typeof module !== "undefined") module.exports = Song;
