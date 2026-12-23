// Runs the plugin's engine away from the screen, so drawing and touch never interrupt the sound.
"use strict";
importScripts("engine.js");
let M, cmd, state, meter, save, rev, seen = -1, speaker = null, saving = 0;

const push = () => {
  const r = rev(); if (r === seen) return;
  seen = r; postMessage({ state: state() });
  clearTimeout(saving); saving = setTimeout(() => postMessage({ save: save() }), 400);
};
const feed = n => {
  while (n > 0) {
    const m = Math.min(512, n), p = M._st_process(m) >> 2, b = M.HEAPF32.slice(p, p + 2 * m);
    speaker.postMessage(b, [b.buffer]); n -= m;
  }
};
const on = {
  cmd(text) { cmd(text); push(); },
  // A new speaker each time the phone hands the sound back, for example after a call.
  speaker({ port, rate }) { speaker?.close(); speaker = port; M._st_prepare(rate); port.onmessage = e => { if (port === speaker) feed(e.data); }; },
  midi(part) { const p = M._st_midi(part), n = M._st_midi_size(); postMessage({ midi: M.HEAPU8.slice(p, p + n) }); },
  setup() { postMessage({ setup: M.ccall("st_setup", "string", [], []) }); },
  tick() { push(); postMessage({ meter: meter() }); },
};
let queue = [];
const run = d => { for (const k in d) on[k](d[k]); };
onmessage = e => { queue ? queue.push(e.data) : run(e.data); };

(async () => {
  const first = await new Promise(ok => { const wait = setInterval(() => { if (queue.length) { clearInterval(wait); ok(queue.shift()); } }, 5); });
  M = await StrataEngine();
  cmd = M.cwrap("st_cmd", null, ["string"]);
  const str = n => M.cwrap(n, "string", []);
  state = str("st_state"); meter = str("st_meter"); save = str("st_save"); rev = M.cwrap("st_rev", "number", []);
  M._st_prepare(48000);
  if (first.saved) M.ccall("st_load", "number", ["string"], [first.saved]);
  postMessage({ defs: str("st_defs")() });
  push();
  const waiting = queue; queue = null; waiting.forEach(run);
  // The recordings are large, so the app opens first and they follow. Without them everything else still plays.
  try {
    const r = await fetch("recordings.pack?b2ced0bd"); if (!r.ok) throw 0;
    const b = new Uint8Array(await r.arrayBuffer()), room = M._st_pack_room(b.length);
    M.HEAPU8.set(b, room); M._st_pack_open(); seen = -1; push();
  } catch { postMessage({ norecordings: true }); }
})().catch(e => postMessage({ failed: String(e) }));
