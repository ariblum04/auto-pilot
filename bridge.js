// Connects the window to the engine worker and the phone's speaker.
"use strict";
const Bridge = { plugin: false, state() {}, meter() {}, defs() {}, send() {}, sound: true };
const Phone = { note() {}, playing: false, midi: null, setup: null };

{
  const SAVE = "auto-pilot-v1", TEMPO = "auto-pilot-tempo", worker = new Worker("engine-worker.js");
  let ctx = null, node = null, awake = null, rest = 0, tempo = 0, up = null, hearing = false;      // up: settles once the engine feeds the speaker

  const stay = async () => { try { awake = Phone.playing && navigator.wakeLock ? await navigator.wakeLock.request("screen") : (await awake?.release(), null); } catch {} };
  const connect = async () => {
    // "playback" keeps the sound going with the ring switch on silent and with the screen locked.
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
    const c = ctx;
    c.resume();
    await c.audioWorklet.addModule("speaker.js");
    node = new AudioWorkletNode(c, "speaker", { numberOfInputs: 0, outputChannelCount: [2] });
    node.port.onmessage = e => { Phone.dry = e.data.dry; };
    const pipe = new MessageChannel();
    worker.postMessage({ speaker: { port: pipe.port1, rate: c.sampleRate } }, [pipe.port1]);
    node.port.postMessage({ port: pipe.port2, target: 4096 }, [pipe.port2]);
    node.connect(c.destination);
    c.onstatechange = () => { if (c === ctx && (Phone.playing || hearing) && c.state !== "running" && !document.hidden) c.resume().catch(() => {}); };
  };
  // Must be called from a touch. If iOS won't give the old audio back, a new one takes its place.
  const audio = () => {
    if (!ctx) { up = connect().catch(() => { ctx = null; Bridge.sound = false; Phone.note("The sound couldn't start. Close the app fully and open it again."); }); return; }
    if (ctx.state === "running") return;
    const old = ctx; old.resume().catch(() => {});
    setTimeout(() => { if (ctx === old && old.state !== "running" && (Phone.playing || hearing)) { old.close().catch(() => {}); ctx = null; audio(); } }, 700);
  };
  Phone.sound = () => ctx?.state;
  Phone.exportMidi = part => new Promise(ok => { Phone.midi = ok; worker.postMessage({ midi: part }); });

  Phone.exportSetup = () => new Promise(ok => { Phone.setup = ok; worker.postMessage({ setup: 1 }); });

  // Once the last tail has faded, save battery.
  const relax = () => { clearTimeout(rest); if (!Phone.playing) rest = setTimeout(() => { hearing = false; ctx?.suspend().catch(() => {}); }, 25000); };
  Bridge.send = text => {
    if (text.startsWith("play ")) { Phone.playing = text === "play 1"; if (Phone.playing) audio(); stay();
      relax(); }
    // One sound on its own, also while stopped. It waits for the speaker, whose start clears the engine.
    if (text.startsWith("hear ")) { hearing = true; audio(); relax(); up.then(() => worker.postMessage({ cmd: text })); return; }
    worker.postMessage({ cmd: text });
  };
  worker.onmessage = ({ data: d }) => {
    if (d.defs) Bridge.defs(JSON.parse(d.defs));
    if (d.state) Bridge.state(JSON.parse(d.state));
    if (d.meter) {
      const m = JSON.parse(d.meter); Bridge.meter(m);
      if (m.bpm !== tempo) { tempo = m.bpm; try { localStorage.setItem(TEMPO, tempo); } catch {} }
    }
    if (d.save) try { localStorage.setItem(SAVE, d.save); } catch {}
    if (d.midi) { Phone.midi?.(d.midi); Phone.midi = null; }
    if (d.setup) { Phone.setup?.(d.setup); Phone.setup = null; }
    if (d.norecordings) Phone.note("The recordings didn't load. Open the app once with a connection.");
    if (d.failed) Phone.note("The sound engine couldn't start on this phone. It needs iOS 16.4 or newer.");
  };
  worker.onerror = () => Phone.note("The sound engine couldn't load. Open the app once with a connection.");
  Bridge.start = () => {
    let saved = null; try { saved = localStorage.getItem(SAVE); } catch {}
    worker.postMessage({ saved });
    // The engine's own state leaves the tempo out, because in Live it belongs to the Set.
    try { tempo = +localStorage.getItem(TEMPO) || 0; } catch {}
    if (tempo) worker.postMessage({ cmd: `tempo ${tempo}` });
    setInterval(() => { if (!document.hidden) worker.postMessage({ tick: 1 }); }, 33);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { stay(); if (Phone.playing) ctx?.resume().catch(() => {}); } });
  addEventListener("pointerup", () => { if ((Phone.playing || hearing) && ctx && ctx.state !== "running") audio(); });
}

// Named setups, kept on this phone. The Wi-Fi page gives the same calls with the Mac's folder behind them;
// file() and add() are only here, where setups travel as files.
{
  const LONGEST = 60;
  const db = new Promise((ok, no) => {
    const r = indexedDB.open("auto-pilot", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("setups", { keyPath: "id" });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const run = async (mode, work) => {
    const d = await db;
    return new Promise((ok, no) => { const t = d.transaction("setups", mode), r = work(t.objectStore("setups")); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
  };
  const get = id => run("readonly", s => s.get(id)), put = async x => { await run("readwrite", s => s.put(x)); Phone.setups.changed?.(); return x.id; };
  // The name goes near the start of the file, where the plugin looks for it.
  const named = (text, name, at) => { const { app, name: _, saved: __, ...rest } = JSON.parse(text); return JSON.stringify({ app, name, saved: at, ...rest }); };
  // What the list shows: the key, the tempo and a small picture of the pattern.
  const looks = () => ({
    key: `${KEYS[S.key]} ${D.modes[S.mode].name}`, bpm: Math.round(M.bpm),
    g: S.pat.map(lanes => { let bits = 0; for (let i = 0; i < 16; i++) if (lanes.some(L => L.s[i % L.len][0])) bits |= 1 << i; return bits; }),
  });
  const fresh = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const store = async (id, name) => {
    const at = Date.now();
    return put({ id, name, at, text: named(await Phone.exportSetup(), name, at), ...looks() });
  };
  // The engine takes the tempo from the file itself, to the last digit, so an edit starts out unchanged.
  const load = text => {
    let j = null; try { j = JSON.parse(text); } catch {}
    if (!j?.state?.params) throw new Error("That isn't an auto-pilot setup, or it's damaged. Nothing changed.");
    songNote = ""; songSound = null; Bridge.send("open " + text);
  };

  Phone.setups = {
    changed: null,
    // Names must also work as file names, so they leave out what a file name can't hold.
    tidy: t => t.replace(/["\\/:\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, LONGEST).trim(),
    list: async () => (await run("readonly", s => s.getAll())).sort((a, b) => b.at - a.at).map(({ text, ...x }) => x),
    save: name => store(fresh(), name),
    replace: async id => store(id, (await get(id)).name),
    open: async id => { load((await get(id)).text); },
    rename: async (id, name) => { const x = await get(id); return put({ ...x, name, text: named(x.text, name, x.at) }); },
    remove: async id => { await run("readwrite", s => s.delete(id)); Phone.setups.changed?.(); },
    file: async id => { const { name, text, at } = await get(id); return { name, text: named(text, name, at) }; },
    // Opens a file from the plugin and adds it to the list. `free` turns its name into one that isn't taken.
    add: async (f, free) => {
      if (f.size > 8e6) throw new Error("That file is too big to be a setup. Nothing changed.");
      const text = await f.text(); let j = null; try { j = JSON.parse(text); } catch {}
      const { tidy } = Phone.setups, name = free(tidy(typeof j?.name === "string" ? j.name : "") || tidy(f.name.replace(/\.[a-z0-9]+$/i, "")) || "Setup");
      load(text);
      await new Promise(ok => setTimeout(ok, 300));      // until the opened setup is on show
      const at = j.saved > 0 ? j.saved : Date.now();
      return put({ id: fresh(), name, at, text: named(text, name, at), ...looks() });
    },
  };
}
